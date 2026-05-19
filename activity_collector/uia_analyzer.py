from __future__ import annotations

import time
from collections import deque
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from .models import FrameRegionInput, UIANodeInput, UIARunInput
from .uia_mapper import MappedRegion, map_regions

try:  # pragma: no cover - runtime dependency on Windows
    import uiautomation as auto
except Exception:  # pragma: no cover
    auto = None

Rect = tuple[int, int, int, int]


@dataclass(frozen=True)
class UIAAnalysisOutput:
    run: UIARunInput
    nodes: list[UIANodeInput]
    regions: list[FrameRegionInput]
    elapsed_ms: int


class UIAAnalyzer:
    def __init__(
        self,
        *,
        enabled: bool,
        timeout_ms: int,
        max_nodes: int,
        min_content_area_ratio: float,
        detector_version: str,
    ):
        self.enabled = enabled
        self.timeout_ms = timeout_ms
        self.max_nodes = max_nodes
        self.min_content_area_ratio = min_content_area_ratio
        self.detector_version = detector_version

    def analyze_frame(
        self,
        *,
        frame_id: int,
        ts: datetime,
        hwnd: int,
        pid: int,
        window_rect: Rect,
    ) -> UIAAnalysisOutput:
        start = time.monotonic()
        error_code: str | None = None
        error_message: str | None = None
        nodes: list[UIANodeInput] = []
        mapped_regions: list[MappedRegion] = []
        status = "fallback"
        source = "fallback_window_rect"

        if not self.enabled:
            error_code = "uia_disabled"
            mapped_regions = self._fallback_regions(window_rect)
        elif auto is None:
            error_code = "uia_module_missing"
            mapped_regions = self._fallback_regions(window_rect)
            status = "error"
        else:
            try:
                nodes, truncated = self._collect_nodes(hwnd=hwnd, window_rect=window_rect)
                mapped_regions, status, source = map_regions(
                    window_rect=window_rect,
                    nodes=nodes,
                    min_content_area_ratio=self.min_content_area_ratio,
                )
                if truncated:
                    error_message = "node_truncated"
                if status == "fallback":
                    error_code = "no_content_candidate"
            except TimeoutError:
                status = "error"
                source = "fallback_window_rect"
                error_code = "uia_timeout"
                mapped_regions = self._fallback_regions(window_rect)
            except Exception as exc:  # pragma: no cover - runtime defensive path
                status = "error"
                source = "fallback_window_rect"
                error_code = "uia_exception"
                error_message = str(exc)
                mapped_regions = self._fallback_regions(window_rect)

        elapsed_ms = int((time.monotonic() - start) * 1000)

        regions = [
            FrameRegionInput(
                frame_id=frame_id,
                region_type=region.region_type,
                rect_l=region.rect[0],
                rect_t=region.rect[1],
                rect_r=region.rect[2],
                rect_b=region.rect[3],
                coord_space="screen",
                source=region.source,
                confidence=region.confidence,
            )
            for region in mapped_regions
        ]

        run = UIARunInput(
            frame_id=frame_id,
            ts=ts,
            hwnd=hwnd,
            pid=pid,
            status=status,
            error_code=error_code,
            error_message=error_message,
            detector_version=self.detector_version,
            node_count=len(nodes),
            source=source,
        )

        return UIAAnalysisOutput(run=run, nodes=nodes, regions=regions, elapsed_ms=elapsed_ms)

    def _fallback_regions(self, window_rect: Rect) -> list[MappedRegion]:
        return [
            MappedRegion(
                region_type="content_area",
                rect=window_rect,
                source="fallback",
                confidence=0.0,
            )
        ]

    def _collect_nodes(self, *, hwnd: int, window_rect: Rect) -> tuple[list[UIANodeInput], bool]:
        if auto is None:  # pragma: no cover
            return [], False

        root = auto.ControlFromHandle(hwnd)
        if root is None:
            raise RuntimeError("window_not_found")

        deadline = time.monotonic() + (self.timeout_ms / 1000.0)
        queue = deque([(root, None, 0)])
        nodes: list[UIANodeInput] = []
        truncated = False
        next_id = 0

        while queue:
            if time.monotonic() >= deadline:
                raise TimeoutError("uia traversal timeout")

            control, parent_key, depth = queue.popleft()
            node_key = f"n{next_id}"
            next_id += 1

            rect = _extract_rect(getattr(control, "BoundingRectangle", None))
            child_parent_key = parent_key
            if rect is not None:
                clipped = _intersect(rect, window_rect)
                if clipped is not None:
                    nodes.append(
                        UIANodeInput(
                            node_key=node_key,
                            parent_node_key=parent_key,
                            depth=int(depth),
                            control_type=_safe_str(getattr(control, "ControlTypeName", None)),
                            name=_safe_str(getattr(control, "Name", None)),
                            automation_id=_safe_str(getattr(control, "AutomationId", None)),
                            class_name=_safe_str(getattr(control, "ClassName", None)),
                            framework_id=_safe_str(getattr(control, "FrameworkId", None)),
                            is_offscreen=_safe_int_bool(getattr(control, "IsOffscreen", None)),
                            rect_l=clipped[0],
                            rect_t=clipped[1],
                            rect_r=clipped[2],
                            rect_b=clipped[3],
                        )
                    )
                    child_parent_key = node_key
                    if len(nodes) >= self.max_nodes:
                        truncated = True
                        break

            children = _get_children(control)
            for child in children:
                queue.append((child, child_parent_key, depth + 1))

        return nodes, truncated


def _get_children(control: Any) -> list[Any]:
    try:
        children = control.GetChildren()
        return list(children or [])
    except Exception:
        return []


def _safe_str(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text if text else None


def _safe_int_bool(value: Any) -> int | None:
    if value is None:
        return None
    try:
        return 1 if bool(value) else 0
    except Exception:
        return None


def _extract_rect(raw: Any) -> Rect | None:
    value = raw() if callable(raw) else raw
    if value is None:
        return None

    if isinstance(value, (list, tuple)) and len(value) >= 4:
        left, top, right, bottom = value[0], value[1], value[2], value[3]
        return _rect_from_values(left, top, right, bottom)

    for keys in (("left", "top", "right", "bottom"), ("Left", "Top", "Right", "Bottom")):
        if all(hasattr(value, key) for key in keys):
            return _rect_from_values(
                getattr(value, keys[0]),
                getattr(value, keys[1]),
                getattr(value, keys[2]),
                getattr(value, keys[3]),
            )

    return None


def _rect_from_values(left: Any, top: Any, right: Any, bottom: Any) -> Rect | None:
    try:
        rect = (int(left), int(top), int(right), int(bottom))
    except Exception:
        return None
    if rect[2] <= rect[0] or rect[3] <= rect[1]:
        return None
    return rect


def _intersect(a: Rect, b: Rect) -> Rect | None:
    left = max(a[0], b[0])
    top = max(a[1], b[1])
    right = min(a[2], b[2])
    bottom = min(a[3], b[3])
    if right <= left or bottom <= top:
        return None
    return (left, top, right, bottom)
