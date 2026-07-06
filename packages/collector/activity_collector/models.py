from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Optional


@dataclass(frozen=True)
class WindowInfo:
    hwnd: int
    pid: int
    process_name: str
    window_title: str
    rect: tuple[int, int, int, int]


@dataclass(frozen=True)
class RawEventInput:
    ts_start: datetime
    hwnd: int
    pid: int
    process_name: str
    window_title: str
    rect_l: int
    rect_t: int
    rect_r: int
    rect_b: int
    is_foreground: int = 1


@dataclass(frozen=True)
class FrameInput:
    ts: datetime
    event_id: int
    thumb_path: Path
    key_path: Optional[Path]
    phash: str
    diff_score: Optional[int]
    is_keyframe: int
    merged_count: int = 1
    merged_until: Optional[datetime] = None
    last_diff_score: Optional[int] = None
    note: Optional[str] = None


@dataclass(frozen=True)
class InteractionEventInput:
    ts: datetime
    event_type: str
    action: str
    event_id: Optional[int] = None
    hwnd: Optional[int] = None
    pid: Optional[int] = None
    process_name: Optional[str] = None
    window_title: Optional[str] = None
    rect_l: Optional[int] = None
    rect_t: Optional[int] = None
    rect_r: Optional[int] = None
    rect_b: Optional[int] = None
    x: Optional[int] = None
    y: Optional[int] = None
    dx: Optional[int] = None
    dy: Optional[int] = None
    button: Optional[str] = None
    key: Optional[str] = None
    key_code: Optional[int] = None
    text: Optional[str] = None
    modifiers: Optional[str] = None
    is_foreground: int = 1


@dataclass(frozen=True)
class UIARunInput:
    frame_id: int
    ts: datetime
    hwnd: int
    pid: int
    status: str
    error_code: Optional[str]
    error_message: Optional[str]
    detector_version: str
    node_count: int
    source: str


@dataclass(frozen=True)
class UIANodeInput:
    node_key: str
    parent_node_key: Optional[str]
    depth: int
    control_type: Optional[str]
    name: Optional[str]
    automation_id: Optional[str]
    class_name: Optional[str]
    framework_id: Optional[str]
    is_offscreen: Optional[int]
    rect_l: Optional[int]
    rect_t: Optional[int]
    rect_r: Optional[int]
    rect_b: Optional[int]


@dataclass(frozen=True)
class FrameRegionInput:
    frame_id: int
    region_type: str
    rect_l: int
    rect_t: int
    rect_r: int
    rect_b: int
    coord_space: str
    source: str
    confidence: Optional[float]
