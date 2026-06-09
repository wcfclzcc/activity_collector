from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

from .models import UIANodeInput

Rect = tuple[int, int, int, int]

CONTENT_CONTROL_TYPES = {"document", "edit", "pane", "custom"}


@dataclass(frozen=True)
class MappedRegion:
    region_type: str
    rect: Rect
    source: str
    confidence: float | None


def _area(rect: Rect) -> int:
    return max(0, rect[2] - rect[0]) * max(0, rect[3] - rect[1])


def _intersect(a: Rect, b: Rect) -> Rect | None:
    left = max(a[0], b[0])
    top = max(a[1], b[1])
    right = min(a[2], b[2])
    bottom = min(a[3], b[3])
    if right <= left or bottom <= top:
        return None
    return (left, top, right, bottom)


def _normalize_control_type(control_type: str | None) -> str:
    if not control_type:
        return ""
    lowered = control_type.strip().lower()
    if lowered.endswith("control"):
        lowered = lowered[: -len("control")]
    return lowered


def _valid_rect_from_node(node: UIANodeInput, window_rect: Rect) -> Rect | None:
    if None in (node.rect_l, node.rect_t, node.rect_r, node.rect_b):
        return None

    rect = (int(node.rect_l), int(node.rect_t), int(node.rect_r), int(node.rect_b))
    clipped = _intersect(rect, window_rect)
    if clipped is None:
        return None
    if _area(clipped) <= 0:
        return None
    return clipped


def _pick_content_candidate(
    nodes: Iterable[UIANodeInput],
    window_rect: Rect,
    min_content_area_ratio: float,
) -> tuple[Rect | None, float | None]:
    window_area = _area(window_rect)
    if window_area <= 0:
        return None, None

    min_area = int(window_area * min_content_area_ratio)
    window_h = window_rect[3] - window_rect[1]
    top_toolbar_limit = window_rect[1] + int(window_h * 0.15)

    best_rect: Rect | None = None
    best_area = -1

    for node in nodes:
        rect = _valid_rect_from_node(node, window_rect)
        if rect is None:
            continue

        normalized_type = _normalize_control_type(node.control_type)
        if normalized_type not in CONTENT_CONTROL_TYPES:
            continue

        node_area = _area(rect)
        if node_area < min_area:
            continue

        center_y = (rect[1] + rect[3]) // 2
        if center_y <= top_toolbar_limit:
            continue

        if node_area > best_area:
            best_area = node_area
            best_rect = rect

    if best_rect is None:
        return None, None

    confidence = min(1.0, best_area / float(window_area))
    return best_rect, confidence


def map_regions(
    window_rect: Rect,
    nodes: list[UIANodeInput],
    min_content_area_ratio: float,
) -> tuple[list[MappedRegion], str, str]:
    content_rect, confidence = _pick_content_candidate(nodes, window_rect, min_content_area_ratio)

    if content_rect is None:
        return (
            [
                MappedRegion(
                    region_type="content_area",
                    rect=window_rect,
                    source="fallback",
                    confidence=0.0,
                )
            ],
            "fallback",
            "fallback_window_rect",
        )

    regions: list[MappedRegion] = [
        MappedRegion(
            region_type="content_area",
            rect=content_rect,
            source="uia",
            confidence=confidence,
        )
    ]

    if content_rect[1] > window_rect[1]:
        chrome_rect = (window_rect[0], window_rect[1], window_rect[2], content_rect[1])
        if _area(chrome_rect) > 0:
            regions.append(
                MappedRegion(
                    region_type="chrome_area",
                    rect=chrome_rect,
                    source="uia",
                    confidence=None,
                )
            )

    return regions, "ok", "uia"
