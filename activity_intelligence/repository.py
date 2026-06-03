from __future__ import annotations

import sqlite3
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Iterable

from .models import DataProfile, EvidenceItem, TimeRange, TimelineSegment, WindowActivity
from .topic import classify_activity, infer_topic_hints


class ActivityRepository:
    def __init__(self, db_path: Path, *, capture_root: Path | None = None):
        self.db_path = Path(db_path)
        self.capture_root = Path(capture_root) if capture_root else None

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(f"file:{self.db_path}?mode=ro", uri=True)
        conn.row_factory = sqlite3.Row
        return conn

    def profile(self, time_range: TimeRange) -> DataProfile:
        with self._connect() as conn:
            raw_count, raw_start, raw_end = self._count_range(conn, "raw_events", "ts_start", time_range)
            interaction_count, interaction_start, interaction_end = self._count_range(
                conn, "interaction_events", "ts", time_range
            )
            frame_count, frame_start, frame_end = self._count_range(conn, "frames", "ts", time_range)
            uia_run_count, _, _ = self._count_range(conn, "frame_uia_runs", "ts", time_range)
            uia_node_count = conn.execute(
                """
                SELECT COUNT(*)
                FROM frame_uia_nodes n
                JOIN frame_uia_runs r ON n.run_id = r.id
                WHERE r.ts >= ? AND r.ts <= ?
                """,
                (time_range.start.isoformat(), time_range.end.isoformat()),
            ).fetchone()[0]

        starts = [value for value in (raw_start, interaction_start, frame_start) if value]
        ends = [value for value in (raw_end, interaction_end, frame_end) if value]
        return DataProfile(
            date_label=time_range.label,
            start=min(starts) if starts else None,
            end=max(ends) if ends else None,
            raw_events=raw_count,
            interaction_events=interaction_count,
            frames=frame_count,
            uia_runs=uia_run_count,
            uia_nodes=uia_node_count,
        )

    def aggregate_windows(self, time_range: TimeRange, *, limit: int = 50) -> list[WindowActivity]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT process_name, window_title, COUNT(*) AS event_count,
                       MIN(MAX(ts_start, ?)) AS first_seen,
                       MAX(MIN(COALESCE(ts_end, ts_start), ?)) AS last_seen,
                       SUM(MAX(0, (julianday(MIN(COALESCE(ts_end, ts_start), ?)) - julianday(MAX(ts_start, ?))) * 86400.0)) AS duration_seconds
                FROM raw_events
                WHERE ts_start <= ? AND COALESCE(ts_end, ts_start) >= ?
                GROUP BY process_name, window_title
                ORDER BY duration_seconds DESC, event_count DESC
                LIMIT ?
                """,
                (
                    time_range.start.isoformat(),
                    time_range.end.isoformat(),
                    time_range.end.isoformat(),
                    time_range.start.isoformat(),
                    time_range.end.isoformat(),
                    time_range.start.isoformat(),
                    limit,
                ),
            ).fetchall()
            interactions = self._interaction_by_window(conn, time_range)

        activities: list[WindowActivity] = []
        for row in rows:
            key = (row["process_name"] or "", row["window_title"] or "")
            stats = interactions.get(key, {})
            activities.append(
                WindowActivity(
                    process_name=key[0],
                    window_title=key[1],
                    first_seen=_parse_dt(row["first_seen"]),
                    last_seen=_parse_dt(row["last_seen"]),
                    duration_seconds=float(row["duration_seconds"] or 0),
                    event_count=int(row["event_count"] or 0),
                    keyboard_events=int(stats.get("keyboard_events", 0)),
                    mouse_events=int(stats.get("mouse_events", 0)),
                    scroll_events=int(stats.get("scroll_events", 0)),
                    click_events=int(stats.get("click_events", 0)),
                    focus_events=int(stats.get("focus_events", 0)),
                    interaction_count=int(stats.get("interaction_count", 0)),
                )
            )
        return activities

    def build_timeline(
        self,
        time_range: TimeRange,
        *,
        min_duration_seconds: int = 10,
        merge_gap_seconds: int = 3,
        topic_keywords: tuple[str, ...] = (),
        limit: int = 300,
    ) -> list[TimelineSegment]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, MAX(ts_start, ?) AS ts_start, MIN(COALESCE(ts_end, ts_start), ?) AS ts_end, process_name, window_title
                FROM raw_events
                WHERE ts_start <= ? AND COALESCE(ts_end, ts_start) >= ?
                ORDER BY ts_start
                """,
                (
                    time_range.start.isoformat(),
                    time_range.end.isoformat(),
                    time_range.end.isoformat(),
                    time_range.start.isoformat(),
                ),
            ).fetchall()
            interactions_by_event = self._interaction_by_event(conn, time_range)

        merged: list[dict[str, object]] = []
        lowered_keywords = tuple(keyword.lower() for keyword in topic_keywords)
        for row in rows:
            process = row["process_name"] or ""
            title = row["window_title"] or ""
            if lowered_keywords and not any(keyword in f"{process} {title}".lower() for keyword in lowered_keywords):
                continue
            start = _parse_dt(row["ts_start"])
            end = _parse_dt(row["ts_end"])
            key = (process, title)
            if (
                merged
                and merged[-1]["key"] == key
                and (start - merged[-1]["end"]).total_seconds() <= merge_gap_seconds
            ):
                merged[-1]["end"] = max(merged[-1]["end"], end)
                merged[-1]["event_ids"].append(int(row["id"]))
            else:
                merged.append({"key": key, "start": start, "end": end, "event_ids": [int(row["id"])]})

        segments: list[TimelineSegment] = []
        for item in merged:
            start = item["start"]
            end = item["end"]
            duration = max(0.0, (end - start).total_seconds())
            if duration < min_duration_seconds:
                continue
            event_ids = tuple(item["event_ids"])
            process, title = item["key"]
            stats = _merge_event_stats(interactions_by_event, event_ids)
            segments.append(
                TimelineSegment(
                    start=start,
                    end=end,
                    duration_seconds=duration,
                    process_name=process,
                    window_title=title,
                    event_ids=event_ids,
                    activity_type=classify_activity(process, title),
                    topic_hints=infer_topic_hints(process, title),
                    keyboard_events=stats["keyboard_events"],
                    mouse_events=stats["mouse_events"],
                    scroll_events=stats["scroll_events"],
                    click_events=stats["click_events"],
                )
            )
        return segments[:limit]

    def sample_evidence_for_segments(
        self,
        segments: Iterable[TimelineSegment],
        *,
        per_segment: int = 1,
        max_items: int = 20,
    ) -> list[EvidenceItem]:
        segment_list = list(segments)
        if not segment_list:
            return []
        items: list[EvidenceItem] = []
        with self._connect() as conn:
            for segment in segment_list:
                if len(items) >= max_items:
                    break
                event_ids = tuple(segment.event_ids)
                placeholders = ",".join("?" for _ in event_ids)
                if not placeholders:
                    continue
                rows = conn.execute(
                    f"""
                    SELECT f.id, f.ts, f.thumb_path, f.key_path, f.diff_score, f.is_keyframe,
                           r.process_name, r.window_title
                    FROM frames f
                    JOIN raw_events r ON f.event_id = r.id
                    WHERE f.event_id IN ({placeholders})
                    ORDER BY f.is_keyframe DESC, COALESCE(f.diff_score, 0) DESC, f.ts
                    LIMIT ?
                    """,
                    (*event_ids, per_segment),
                ).fetchall()
                for row in rows:
                    texts = self._top_uia_texts(conn, int(row["id"]))
                    path = self._resolve_capture_path(row["key_path"] or row["thumb_path"])
                    summary_parts = [row["window_title"] or segment.window_title]
                    if texts:
                        summary_parts.append("；".join(texts[:5]))
                    items.append(
                        EvidenceItem(
                            ts=_parse_dt(row["ts"]),
                            source="frame",
                            summary=" | ".join(part for part in summary_parts if part),
                            window_title=row["window_title"] or segment.window_title,
                            process_name=row["process_name"] or segment.process_name,
                            screenshot_path=path,
                            visible_text=tuple(texts),
                            confidence=0.6 + min(0.3, len(texts) * 0.03),
                        )
                    )
                    if len(items) >= max_items:
                        break
        return items

    def _count_range(self, conn: sqlite3.Connection, table: str, column: str, time_range: TimeRange):
        row = conn.execute(
            f"SELECT COUNT(*) AS cnt, MIN({column}) AS first_seen, MAX({column}) AS last_seen FROM {table} WHERE {column} >= ? AND {column} <= ?",
            (time_range.start.isoformat(), time_range.end.isoformat()),
        ).fetchone()
        return int(row["cnt"] or 0), _parse_dt_or_none(row["first_seen"]), _parse_dt_or_none(row["last_seen"])

    def _interaction_by_window(self, conn: sqlite3.Connection, time_range: TimeRange) -> dict[tuple[str, str], dict[str, int]]:
        rows = conn.execute(
            """
            SELECT COALESCE(process_name, '') AS process_name, COALESCE(window_title, '') AS window_title,
                   COUNT(*) AS interaction_count,
                   SUM(CASE WHEN event_type = 'keyboard' THEN 1 ELSE 0 END) AS keyboard_events,
                   SUM(CASE WHEN event_type = 'mouse' THEN 1 ELSE 0 END) AS mouse_events,
                   SUM(CASE WHEN action = 'scroll' THEN 1 ELSE 0 END) AS scroll_events,
                   SUM(CASE WHEN action = 'click' THEN 1 ELSE 0 END) AS click_events,
                   SUM(CASE WHEN event_type = 'focus' THEN 1 ELSE 0 END) AS focus_events
            FROM interaction_events
            WHERE ts >= ? AND ts <= ?
            GROUP BY COALESCE(process_name, ''), COALESCE(window_title, '')
            """,
            (time_range.start.isoformat(), time_range.end.isoformat()),
        ).fetchall()
        return {
            (row["process_name"], row["window_title"]): {
                "interaction_count": int(row["interaction_count"] or 0),
                "keyboard_events": int(row["keyboard_events"] or 0),
                "mouse_events": int(row["mouse_events"] or 0),
                "scroll_events": int(row["scroll_events"] or 0),
                "click_events": int(row["click_events"] or 0),
                "focus_events": int(row["focus_events"] or 0),
            }
            for row in rows
        }

    def _interaction_by_event(self, conn: sqlite3.Connection, time_range: TimeRange) -> dict[int, dict[str, int]]:
        rows = conn.execute(
            """
            SELECT event_id,
                   COUNT(*) AS interaction_count,
                   SUM(CASE WHEN event_type = 'keyboard' THEN 1 ELSE 0 END) AS keyboard_events,
                   SUM(CASE WHEN event_type = 'mouse' THEN 1 ELSE 0 END) AS mouse_events,
                   SUM(CASE WHEN action = 'scroll' THEN 1 ELSE 0 END) AS scroll_events,
                   SUM(CASE WHEN action = 'click' THEN 1 ELSE 0 END) AS click_events
            FROM interaction_events
            WHERE event_id IS NOT NULL AND ts >= ? AND ts <= ?
            GROUP BY event_id
            """,
            (time_range.start.isoformat(), time_range.end.isoformat()),
        ).fetchall()
        return {
            int(row["event_id"]): {
                "interaction_count": int(row["interaction_count"] or 0),
                "keyboard_events": int(row["keyboard_events"] or 0),
                "mouse_events": int(row["mouse_events"] or 0),
                "scroll_events": int(row["scroll_events"] or 0),
                "click_events": int(row["click_events"] or 0),
            }
            for row in rows
        }

    def _top_uia_texts(self, conn: sqlite3.Connection, frame_id: int, *, limit: int = 12) -> list[str]:
        rows = conn.execute(
            """
            SELECT DISTINCT TRIM(n.name) AS name
            FROM frame_uia_runs r
            JOIN frame_uia_nodes n ON n.run_id = r.id
            WHERE r.frame_id = ? AND n.name IS NOT NULL AND TRIM(n.name) <> '' AND COALESCE(n.is_offscreen, 0) = 0
            ORDER BY n.depth ASC, LENGTH(TRIM(n.name)) DESC
            LIMIT ?
            """,
            (frame_id, limit),
        ).fetchall()
        result: list[str] = []
        seen: set[str] = set()
        for row in rows:
            text = " ".join(str(row["name"]).split())
            key = text.lower()
            if len(text) < 2 or key in seen:
                continue
            seen.add(key)
            result.append(text[:160])
        return result

    def _resolve_capture_path(self, raw_path: str | None) -> Path | None:
        if not raw_path:
            return None
        path = Path(raw_path)
        if path.is_absolute():
            return path
        return Path.cwd() / path


def _parse_dt(value: str) -> datetime:
    return datetime.fromisoformat(value)


def _parse_dt_or_none(value: str | None) -> datetime | None:
    if not value:
        return None
    return _parse_dt(value)


def _merge_event_stats(stats_by_event: dict[int, dict[str, int]], event_ids: tuple[int, ...]) -> dict[str, int]:
    merged = defaultdict(int)
    for event_id in event_ids:
        for key, value in stats_by_event.get(event_id, {}).items():
            merged[key] += value
    return {
        "keyboard_events": int(merged["keyboard_events"]),
        "mouse_events": int(merged["mouse_events"]),
        "scroll_events": int(merged["scroll_events"]),
        "click_events": int(merged["click_events"]),
    }
