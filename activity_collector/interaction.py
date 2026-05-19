from __future__ import annotations

import ctypes
import ctypes.wintypes as wintypes
import logging
import queue
import threading
import time
from dataclasses import dataclass
from datetime import datetime
from typing import Optional

from .models import InteractionEventInput, WindowInfo

WH_KEYBOARD_LL = 13
WH_MOUSE_LL = 14
WM_KEYDOWN = 0x0100
WM_KEYUP = 0x0101
WM_SYSKEYDOWN = 0x0104
WM_SYSKEYUP = 0x0105
WM_MOUSEMOVE = 0x0200
WM_LBUTTONDOWN = 0x0201
WM_LBUTTONUP = 0x0202
WM_RBUTTONDOWN = 0x0204
WM_RBUTTONUP = 0x0205
WM_MBUTTONDOWN = 0x0207
WM_MBUTTONUP = 0x0208
WM_MOUSEWHEEL = 0x020A
WM_XBUTTONDOWN = 0x020B
WM_XBUTTONUP = 0x020C
WM_MOUSEHWHEEL = 0x020E
WM_QUIT = 0x0012

LLKHF_UP = 0x80
LLKHF_INJECTED = 0x10
LLMHF_INJECTED = 0x01

XBUTTON1 = 0x0001
XBUTTON2 = 0x0002

user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32


class POINT(ctypes.Structure):
    _fields_ = [("x", wintypes.LONG), ("y", wintypes.LONG)]


class MSLLHOOKSTRUCT(ctypes.Structure):
    _fields_ = [
        ("pt", POINT),
        ("mouseData", wintypes.DWORD),
        ("flags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_void_p),
    ]


class KBDLLHOOKSTRUCT(ctypes.Structure):
    _fields_ = [
        ("vkCode", wintypes.DWORD),
        ("scanCode", wintypes.DWORD),
        ("flags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_void_p),
    ]


HHOOK = wintypes.HANDLE
HINSTANCE = getattr(wintypes, "HINSTANCE", wintypes.HANDLE)
HMODULE = getattr(wintypes, "HMODULE", wintypes.HANDLE)
HOOKPROC = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM)

user32.SetWindowsHookExW.argtypes = [ctypes.c_int, HOOKPROC, HINSTANCE, wintypes.DWORD]
user32.SetWindowsHookExW.restype = HHOOK
user32.CallNextHookEx.argtypes = [HHOOK, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM]
user32.CallNextHookEx.restype = ctypes.c_long
user32.UnhookWindowsHookEx.argtypes = [HHOOK]
user32.UnhookWindowsHookEx.restype = wintypes.BOOL
user32.GetMessageW.argtypes = [ctypes.POINTER(wintypes.MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT]
user32.GetMessageW.restype = wintypes.BOOL
user32.TranslateMessage.argtypes = [ctypes.POINTER(wintypes.MSG)]
user32.DispatchMessageW.argtypes = [ctypes.POINTER(wintypes.MSG)]
user32.PostThreadMessageW.argtypes = [wintypes.DWORD, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
user32.PostThreadMessageW.restype = wintypes.BOOL
user32.GetKeyboardState.argtypes = [ctypes.POINTER(ctypes.c_ubyte)]
user32.GetKeyboardState.restype = wintypes.BOOL
user32.ToUnicode.argtypes = [
    wintypes.UINT,
    wintypes.UINT,
    ctypes.POINTER(ctypes.c_ubyte),
    wintypes.LPWSTR,
    ctypes.c_int,
    wintypes.UINT,
]
user32.ToUnicode.restype = ctypes.c_int
kernel32.GetModuleHandleW.argtypes = [wintypes.LPCWSTR]
kernel32.GetModuleHandleW.restype = HMODULE
kernel32.GetCurrentThreadId.restype = wintypes.DWORD


@dataclass(frozen=True)
class InteractionCollectorConfig:
    enabled: bool
    mouse_move_enabled: bool
    mouse_click_enabled: bool
    mouse_scroll_enabled: bool
    keyboard_enabled: bool
    focus_enabled: bool
    mouse_move_min_interval_ms: int
    keyboard_capture_text: bool
    max_queue_size: int = 10000


class InteractionCollector:
    def __init__(
        self,
        config: InteractionCollectorConfig,
        logger: Optional[logging.Logger] = None,
    ):
        self.config = config
        self.logger = logger or logging.getLogger("activity_collector.interaction")
        self._queue: queue.Queue[InteractionEventInput] = queue.Queue(maxsize=config.max_queue_size)
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._thread_id: int | None = None
        self._keyboard_hook: HHOOK | None = None
        self._mouse_hook: HHOOK | None = None
        self._keyboard_proc = HOOKPROC(self._handle_keyboard)
        self._mouse_proc = HOOKPROC(self._handle_mouse)
        self._last_move_ts = 0.0
        self._last_focus_hwnd: int | None = None
        self._context_lock = threading.Lock()
        self._context_info: WindowInfo | None = None
        self._context_event_id: int | None = None
        self._modifiers: set[str] = set()

    def start(self) -> None:
        if not self.config.enabled or self._thread is not None:
            return
        self._thread = threading.Thread(target=self._run, name="interaction-listener", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread_id is not None:
            user32.PostThreadMessageW(self._thread_id, WM_QUIT, 0, 0)
        if self._thread is not None:
            self._thread.join(timeout=2.0)
            self._thread = None

    def drain(self, max_items: int) -> list[InteractionEventInput]:
        events: list[InteractionEventInput] = []
        for _ in range(max_items):
            try:
                events.append(self._queue.get_nowait())
            except queue.Empty:
                break
        return events

    def set_context(self, info: WindowInfo | None, event_id: Optional[int]) -> None:
        with self._context_lock:
            self._context_info = info
            self._context_event_id = event_id

    def enqueue_focus_if_changed(self, info: WindowInfo, event_id: Optional[int]) -> None:
        if not self.config.enabled or not self.config.focus_enabled:
            return
        if self._last_focus_hwnd == info.hwnd:
            return
        self._last_focus_hwnd = info.hwnd
        self._put(self._build_event(datetime.now(), "focus", "foreground", info=info, event_id=event_id))

    def _current_context(self) -> tuple[WindowInfo | None, int | None]:
        with self._context_lock:
            return self._context_info, self._context_event_id

    def _run(self) -> None:
        self._thread_id = int(kernel32.GetCurrentThreadId())
        module_handle = kernel32.GetModuleHandleW(None)
        try:
            if self.config.keyboard_enabled:
                self._keyboard_hook = user32.SetWindowsHookExW(WH_KEYBOARD_LL, self._keyboard_proc, module_handle, 0)
                if not self._keyboard_hook:
                    self.logger.warning("keyboard hook registration failed")
            if self.config.mouse_move_enabled or self.config.mouse_click_enabled or self.config.mouse_scroll_enabled:
                self._mouse_hook = user32.SetWindowsHookExW(WH_MOUSE_LL, self._mouse_proc, module_handle, 0)
                if not self._mouse_hook:
                    self.logger.warning("mouse hook registration failed")

            msg = wintypes.MSG()
            while not self._stop_event.is_set() and user32.GetMessageW(ctypes.byref(msg), None, 0, 0) != 0:
                user32.TranslateMessage(ctypes.byref(msg))
                user32.DispatchMessageW(ctypes.byref(msg))
        except Exception as exc:
            self.logger.exception("interaction listener stopped unexpectedly: %s", exc)
        finally:
            if self._keyboard_hook:
                user32.UnhookWindowsHookEx(self._keyboard_hook)
                self._keyboard_hook = None
            if self._mouse_hook:
                user32.UnhookWindowsHookEx(self._mouse_hook)
                self._mouse_hook = None
            self._thread_id = None

    def _handle_mouse(self, n_code: int, w_param: wintypes.WPARAM, l_param: wintypes.LPARAM) -> int:
        if n_code >= 0:
            try:
                msg = int(w_param)
                data = ctypes.cast(l_param, ctypes.POINTER(MSLLHOOKSTRUCT)).contents
                if not data.flags & LLMHF_INJECTED:
                    self._enqueue_mouse(msg, data)
            except Exception as exc:
                self.logger.debug("mouse hook callback failed: %s", exc)
        return user32.CallNextHookEx(self._mouse_hook, n_code, w_param, l_param)

    def _handle_keyboard(self, n_code: int, w_param: wintypes.WPARAM, l_param: wintypes.LPARAM) -> int:
        if n_code >= 0:
            try:
                data = ctypes.cast(l_param, ctypes.POINTER(KBDLLHOOKSTRUCT)).contents
                if not data.flags & LLKHF_INJECTED:
                    self._enqueue_keyboard(int(w_param), data)
            except Exception as exc:
                self.logger.debug("keyboard hook callback failed: %s", exc)
        return user32.CallNextHookEx(self._keyboard_hook, n_code, w_param, l_param)

    def _enqueue_mouse(self, msg: int, data: MSLLHOOKSTRUCT) -> None:
        ts = datetime.now()
        x = int(data.pt.x)
        y = int(data.pt.y)
        if msg == WM_MOUSEMOVE:
            if not self.config.mouse_move_enabled:
                return
            now = time.monotonic()
            min_interval = self.config.mouse_move_min_interval_ms / 1000.0
            if now - self._last_move_ts < min_interval:
                return
            self._last_move_ts = now
            self._put(self._build_event(ts, "mouse", "move", x=x, y=y))
            return

        if msg in {WM_MOUSEWHEEL, WM_MOUSEHWHEEL}:
            if not self.config.mouse_scroll_enabled:
                return
            delta = _signed_high_word(int(data.mouseData))
            dx = delta if msg == WM_MOUSEHWHEEL else 0
            dy = delta if msg == WM_MOUSEWHEEL else 0
            self._put(self._build_event(ts, "mouse", "scroll", x=x, y=y, dx=dx, dy=dy))
            return

        if not self.config.mouse_click_enabled:
            return
        button = _mouse_button(msg, int(data.mouseData))
        action = _mouse_action(msg)
        if button and action:
            self._put(self._build_event(ts, "mouse", action, x=x, y=y, button=button))

    def _enqueue_keyboard(self, msg: int, data: KBDLLHOOKSTRUCT) -> None:
        if not self.config.keyboard_enabled:
            return
        vk_code = int(data.vkCode)
        action = _keyboard_action(msg, int(data.flags))
        if action is None:
            return
        key_name = _key_name(vk_code)
        self._update_modifiers(key_name, action)
        text = _key_text(vk_code, int(data.scanCode)) if action == "down" and self.config.keyboard_capture_text else None
        self._put(
            self._build_event(
                datetime.now(),
                "keyboard",
                action,
                key=key_name,
                key_code=vk_code,
                text=text,
                modifiers="+".join(sorted(self._modifiers)) or None,
            )
        )

    def _update_modifiers(self, key_name: str, action: str) -> None:
        modifier = _modifier_name(key_name)
        if modifier is None:
            return
        if action == "down":
            self._modifiers.add(modifier)
        elif action == "up":
            self._modifiers.discard(modifier)

    def _build_event(
        self,
        ts: datetime,
        event_type: str,
        action: str,
        *,
        info: WindowInfo | None = None,
        event_id: Optional[int] = None,
        x: Optional[int] = None,
        y: Optional[int] = None,
        dx: Optional[int] = None,
        dy: Optional[int] = None,
        button: Optional[str] = None,
        key: Optional[str] = None,
        key_code: Optional[int] = None,
        text: Optional[str] = None,
        modifiers: Optional[str] = None,
    ) -> InteractionEventInput:
        if info is None:
            info, context_event_id = self._current_context()
            if event_id is None:
                event_id = context_event_id
        return InteractionEventInput(
            ts=ts,
            event_type=event_type,
            action=action,
            event_id=event_id,
            hwnd=info.hwnd if info else None,
            pid=info.pid if info else None,
            process_name=info.process_name if info else None,
            window_title=info.window_title if info else None,
            rect_l=info.rect[0] if info else None,
            rect_t=info.rect[1] if info else None,
            rect_r=info.rect[2] if info else None,
            rect_b=info.rect[3] if info else None,
            x=x,
            y=y,
            dx=dx,
            dy=dy,
            button=button,
            key=key,
            key_code=key_code,
            text=text,
            modifiers=modifiers,
        )

    def _put(self, event: InteractionEventInput) -> None:
        try:
            self._queue.put_nowait(event)
        except queue.Full:
            self.logger.warning("interaction event queue full; dropping event")


def _signed_high_word(value: int) -> int:
    high = (value >> 16) & 0xFFFF
    return high - 0x10000 if high & 0x8000 else high


def _mouse_button(msg: int, mouse_data: int) -> Optional[str]:
    if msg in {WM_LBUTTONDOWN, WM_LBUTTONUP}:
        return "left"
    if msg in {WM_RBUTTONDOWN, WM_RBUTTONUP}:
        return "right"
    if msg in {WM_MBUTTONDOWN, WM_MBUTTONUP}:
        return "middle"
    if msg in {WM_XBUTTONDOWN, WM_XBUTTONUP}:
        xbutton = (mouse_data >> 16) & 0xFFFF
        if xbutton == XBUTTON1:
            return "x1"
        if xbutton == XBUTTON2:
            return "x2"
    return None


def _mouse_action(msg: int) -> Optional[str]:
    if msg in {WM_LBUTTONDOWN, WM_RBUTTONDOWN, WM_MBUTTONDOWN, WM_XBUTTONDOWN}:
        return "down"
    if msg in {WM_LBUTTONUP, WM_RBUTTONUP, WM_MBUTTONUP, WM_XBUTTONUP}:
        return "up"
    return None


def _keyboard_action(msg: int, flags: int) -> Optional[str]:
    if msg in {WM_KEYDOWN, WM_SYSKEYDOWN}:
        return "down"
    if msg in {WM_KEYUP, WM_SYSKEYUP} or flags & LLKHF_UP:
        return "up"
    return None


def _key_name(vk_code: int) -> str:
    named = {
        0x08: "backspace",
        0x09: "tab",
        0x0D: "enter",
        0x10: "shift",
        0x11: "ctrl",
        0x12: "alt",
        0x13: "pause",
        0x14: "caps_lock",
        0x1B: "escape",
        0x20: "space",
        0x21: "page_up",
        0x22: "page_down",
        0x23: "end",
        0x24: "home",
        0x25: "left",
        0x26: "up",
        0x27: "right",
        0x28: "down",
        0x2C: "print_screen",
        0x2D: "insert",
        0x2E: "delete",
        0x5B: "win",
        0x5C: "win",
        0x5D: "apps",
        0x90: "num_lock",
        0x91: "scroll_lock",
    }
    if vk_code in named:
        return named[vk_code]
    if 0x30 <= vk_code <= 0x39 or 0x41 <= vk_code <= 0x5A:
        return chr(vk_code).lower()
    if 0x60 <= vk_code <= 0x69:
        return f"numpad_{vk_code - 0x60}"
    if 0x70 <= vk_code <= 0x87:
        return f"f{vk_code - 0x6F}"
    return f"vk_{vk_code}"


def _modifier_name(key_name: str) -> Optional[str]:
    if key_name in {"shift", "ctrl", "alt", "win"}:
        return key_name
    return None


def _key_text(vk_code: int, scan_code: int) -> Optional[str]:
    keyboard_state = (ctypes.c_ubyte * 256)()
    if not user32.GetKeyboardState(keyboard_state):
        return None
    buffer = ctypes.create_unicode_buffer(8)
    result = user32.ToUnicode(vk_code, scan_code, keyboard_state, buffer, len(buffer), 0)
    if result <= 0:
        return None
    text = buffer.value[:result]
    return text if text and text.isprintable() else None
