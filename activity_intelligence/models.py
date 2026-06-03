from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class TimeRange:
    start: datetime
    end: datetime
    label: str


@dataclass(frozen=True)
class DataProfile:
    date_label: str
    start: datetime | None
    end: datetime | None
    raw_events: int
    interaction_events: int
    frames: int
    uia_runs: int
    uia_nodes: int


@dataclass(frozen=True)
class WindowActivity:
    process_name: str
    window_title: str
    first_seen: datetime
    last_seen: datetime
    duration_seconds: float
    event_count: int
    keyboard_events: int = 0
    mouse_events: int = 0
    scroll_events: int = 0
    click_events: int = 0
    focus_events: int = 0
    interaction_count: int = 0

    @property
    def label(self) -> str:
        title = self.window_title.strip() or "无标题窗口"
        process = self.process_name.strip() or "unknown"
        return f"{title}（{process}）"


@dataclass(frozen=True)
class TimelineSegment:
    start: datetime
    end: datetime
    duration_seconds: float
    process_name: str
    window_title: str
    event_ids: tuple[int, ...]
    activity_type: str
    topic_hints: tuple[str, ...] = ()
    keyboard_events: int = 0
    mouse_events: int = 0
    scroll_events: int = 0
    click_events: int = 0

    @property
    def label(self) -> str:
        title = self.window_title.strip() or "无标题窗口"
        process = self.process_name.strip() or "unknown"
        return f"{title}（{process}）"


@dataclass(frozen=True)
class EvidenceItem:
    ts: datetime
    source: str
    summary: str
    window_title: str
    process_name: str
    screenshot_path: Path | None = None
    visible_text: tuple[str, ...] = ()
    confidence: float = 0.0


@dataclass(frozen=True)
class TopicHit:
    topic: str
    segment: TimelineSegment
    evidence: tuple[EvidenceItem, ...] = ()
    score: float = 0.0


@dataclass(frozen=True)
class AnalysisResult:
    question: str
    intent: str
    time_range: TimeRange
    profile: DataProfile
    answer: str
    top_windows: tuple[WindowActivity, ...] = ()
    timeline: tuple[TimelineSegment, ...] = ()
    evidence: tuple[EvidenceItem, ...] = ()
    topic_hits: tuple[TopicHit, ...] = ()
    metadata: dict[str, object] = field(default_factory=dict)


# --- 新增模型 ---


@dataclass(frozen=True)
class CacheEntry:
    cache_key: str
    tool_name: str
    input_hash: str
    time_range_start: datetime | None
    time_range_end: datetime | None
    query_conditions: dict[str, Any]
    result: dict[str, Any]
    source_data_version: str | None
    created_at: datetime
    updated_at: datetime
    expires_at: datetime | None
    hit_count: int


@dataclass(frozen=True)
class ProjectConfig:
    name: str
    aliases: tuple[str, ...] = ()
    path_patterns: tuple[str, ...] = ()
    domain_patterns: tuple[str, ...] = ()
    app_patterns: tuple[str, ...] = ()


@dataclass(frozen=True)
class TaskDetection:
    keyword: str
    text: str
    context: str
    source: str
    timestamp: datetime
    is_done: bool = False
    confidence: float = 0.8


@dataclass(frozen=True)
class FocusBlock:
    start: datetime
    end: datetime
    duration_seconds: float
    topic: str
    project: str | None = None
    switch_count: int = 0
    is_distraction: bool = False


@dataclass(frozen=True)
class FocusAnalysis:
    total_active_minutes: float
    focus_blocks: tuple[FocusBlock, ...]
    context_switch_count: int
    top_apps: tuple[tuple[str, float], ...]
    distractions: tuple[FocusBlock, ...]


@dataclass(frozen=True)
class WorkSession:
    start: datetime
    end: datetime
    problem: str | None = None
    background: str | None = None
    timeline: tuple[dict[str, Any], ...] = ()
    key_findings: tuple[str, ...] = ()
    solution: str | None = None
    remaining_issues: tuple[str, ...] = ()


@dataclass(frozen=True)
class DailyReport:
    date: str
    summary: str
    main_activities: tuple[dict[str, Any], ...] = ()
    outputs: tuple[str, ...] = ()
    open_tasks: tuple[str, ...] = ()
    time_stats: dict[str, float] = field(default_factory=dict)


@dataclass(frozen=True)
class ProjectProgressReport:
    project: str
    time_range: str
    progress_summary: str
    completed_work: tuple[str, ...] = ()
    key_decisions: tuple[str, ...] = ()
    open_tasks: tuple[str, ...] = ()
    risks: tuple[str, ...] = ()


@dataclass(frozen=True)
class BlogDraft:
    title: str
    outline: tuple[str, ...] = ()
    draft: str = ""
    evidence_ids: tuple[str, ...] = ()


@dataclass(frozen=True)
class TaskReview:
    open_tasks: tuple[dict[str, Any], ...] = ()
    possibly_completed: tuple[str, ...] = ()
    uncertain: tuple[str, ...] = ()
