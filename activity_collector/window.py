from __future__ import annotations

import ctypes
import ctypes.wintypes as wintypes
from pathlib import Path

from .models import WindowInfo

try:
    import win32api
    import win32con
    import win32gui
    import win32process
except ImportError as exc:  # pragma: no cover - Windows runtime dependency
    raise RuntimeError("pywin32 is required on Windows to run activity collector") from exc


def set_dpi_awareness() -> None:
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
        return
    except Exception:
        pass

    try:
        ctypes.windll.user32.SetProcessDPIAware()
    except Exception:
        pass


def _get_process_name(pid: int) -> str:
    name = _get_process_name_via_module_path(pid)
    if name:
        return name

    name = _get_process_name_via_query_full_path(pid)
    if name:
        return name

    return "unknown"


def _get_process_name_via_module_path(pid: int) -> str | None:
    process_handle = None
    try:
        process_handle = win32api.OpenProcess(
            win32con.PROCESS_QUERY_INFORMATION | win32con.PROCESS_VM_READ,
            False,
            pid,
        )
        exe_path = win32process.GetModuleFileNameEx(process_handle, 0)
        name = Path(exe_path).name.strip()
        return name or None
    except Exception:
        return None
    finally:
        if process_handle:
            try:
                win32api.CloseHandle(process_handle)
            except Exception:
                pass


def _get_process_name_via_query_full_path(pid: int) -> str | None:
    process_query_limited_information = 0x1000
    kernel32 = ctypes.windll.kernel32

    handle = kernel32.OpenProcess(process_query_limited_information, False, int(pid))
    if not handle:
        return None

    try:
        buf_size = wintypes.DWORD(32768)
        buffer = ctypes.create_unicode_buffer(buf_size.value)
        ok = kernel32.QueryFullProcessImageNameW(
            wintypes.HANDLE(handle),
            0,
            buffer,
            ctypes.byref(buf_size),
        )
        if not ok:
            return None
        name = Path(buffer.value).name.strip()
        return name or None
    finally:
        try:
            kernel32.CloseHandle(handle)
        except Exception:
            pass


def get_foreground_window_info() -> WindowInfo | None:
    hwnd = win32gui.GetForegroundWindow()
    if not hwnd:
        return None

    try:
        title = win32gui.GetWindowText(hwnd) or ""
        rect = win32gui.GetWindowRect(hwnd)
        _, pid = win32process.GetWindowThreadProcessId(hwnd)
    except Exception:
        # 窗口句柄在获取信息前已失效（窗口关闭或切换太快）
        return None

    return WindowInfo(
        hwnd=int(hwnd),
        pid=int(pid),
        process_name=_get_process_name(int(pid)),
        window_title=title,
        rect=(int(rect[0]), int(rect[1]), int(rect[2]), int(rect[3])),
    )
