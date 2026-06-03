from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any

from .models import DataProfile, EvidenceItem, TimelineSegment, TimeRange, WindowActivity


def serialize_time_range(time_range: TimeRange) -> dict[str, Any]:
    return {
        "label": time_range.label,
        "start": time_range.start.isoformat(),
        "end": time_range.end.isoformat(),
    }


def serialize_profile(profile: DataProfile) -> dict[str, Any]:
    return {
        "date_label": profile.date_label,
        "start": _dt(profile.start),
        "end": _dt(profile.end),
        "raw_events": profile.raw_events,
        "interaction_events": profile.interaction_events,
        "frames": profile.frames,
        "uia_runs": profile.uia_runs,
        "uia_nodes": profile.uia_nodes,
    }


def serialize_window(window: WindowActivity) -> dict[str, Any]:
    return {
        "process_name": window.process_name,
        "window_title": window.window_title,
        "first_seen": window.first_seen.isoformat(),
        "last_seen": window.last_seen.isoformat(),
        "duration_seconds": round(window.duration_seconds, 1),
        "event_count": window.event_count,
        "interaction_count": window.interaction_count,
        "keyboard_events": window.keyboard_events,
        "mouse_events": window.mouse_events,
        "scroll_events": window.scroll_events,
        "click_events": window.click_events,
        "focus_events": window.focus_events,
    }


def serialize_segment(segment: TimelineSegment) -> dict[str, Any]:
    return {
        "start": segment.start.isoformat(),
        "end": segment.end.isoformat(),
        "duration_seconds": round(segment.duration_seconds, 1),
        "process_name": segment.process_name,
        "window_title": segment.window_title,
        "activity_type": segment.activity_type,
        "topic_hints": list(segment.topic_hints),
        "keyboard_events": segment.keyboard_events,
        "mouse_events": segment.mouse_events,
        "scroll_events": segment.scroll_events,
        "click_events": segment.click_events,
    }


def serialize_evidence(evidence: EvidenceItem) -> dict[str, Any]:
    return {
        "ts": evidence.ts.isoformat(),
        "source": evidence.source,
        "summary": evidence.summary,
        "window_title": evidence.window_title,
        "process_name": evidence.process_name,
        "screenshot_path": _path(evidence.screenshot_path),
        "visible_text": list(evidence.visible_text[:8]),
        "confidence": evidence.confidence,
    }


def _dt(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _path(value: Path | None) -> str | None:
    return str(value) if value else None
