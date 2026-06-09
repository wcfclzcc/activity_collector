from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from .models import FrameInput, FrameRegionInput, InteractionEventInput, RawEventInput, UIANodeInput, UIARunInput


def to_iso(ts: datetime) -> str:
    return ts.replace(microsecond=0).isoformat()


def to_iso_ms(ts: datetime) -> str:
    return ts.isoformat(timespec="milliseconds")


class Database:
    def __init__(self, db_path: Path):
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(self.db_path)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA foreign_keys = ON;")

    def close(self) -> None:
        self.conn.close()

    @contextmanager
    def transaction(self):
        try:
            yield
            self.conn.commit()
        except Exception:
            self.conn.rollback()
            raise

    def init_schema(self) -> None:
        with self.transaction():
            self.conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS raw_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts_start TEXT NOT NULL,
                    ts_end TEXT,
                    hwnd INTEGER NOT NULL,
                    pid INTEGER NOT NULL,
                    process_name TEXT NOT NULL,
                    window_title TEXT NOT NULL,
                    rect_l INTEGER NOT NULL,
                    rect_t INTEGER NOT NULL,
                    rect_r INTEGER NOT NULL,
                    rect_b INTEGER NOT NULL,
                    is_foreground INTEGER NOT NULL DEFAULT 1
                );

                CREATE TABLE IF NOT EXISTS frames (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts TEXT NOT NULL,
                    event_id INTEGER NOT NULL,
                    thumb_path TEXT NOT NULL,
                    key_path TEXT,
                    phash TEXT NOT NULL,
                    diff_score INTEGER,
                    is_keyframe INTEGER NOT NULL DEFAULT 0,
                    note TEXT,
                    FOREIGN KEY (event_id) REFERENCES raw_events(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS interaction_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts TEXT NOT NULL,
                    event_type TEXT NOT NULL,
                    action TEXT NOT NULL,
                    event_id INTEGER,
                    hwnd INTEGER,
                    pid INTEGER,
                    process_name TEXT,
                    window_title TEXT,
                    rect_l INTEGER,
                    rect_t INTEGER,
                    rect_r INTEGER,
                    rect_b INTEGER,
                    x INTEGER,
                    y INTEGER,
                    dx INTEGER,
                    dy INTEGER,
                    button TEXT,
                    key TEXT,
                    key_code INTEGER,
                    text TEXT,
                    modifiers TEXT,
                    is_foreground INTEGER NOT NULL DEFAULT 1,
                    FOREIGN KEY (event_id) REFERENCES raw_events(id) ON DELETE SET NULL
                );

                CREATE INDEX IF NOT EXISTS idx_interaction_events_ts
                    ON interaction_events(ts);
                CREATE INDEX IF NOT EXISTS idx_interaction_events_type_action
                    ON interaction_events(event_type, action);
                CREATE INDEX IF NOT EXISTS idx_interaction_events_event_id
                    ON interaction_events(event_id);

                CREATE TABLE IF NOT EXISTS frame_uia_runs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    frame_id INTEGER NOT NULL UNIQUE,
                    ts TEXT NOT NULL,
                    hwnd INTEGER NOT NULL,
                    pid INTEGER NOT NULL,
                    status TEXT NOT NULL,
                    error_code TEXT,
                    error_message TEXT,
                    detector_version TEXT NOT NULL,
                    node_count INTEGER NOT NULL,
                    source TEXT NOT NULL,
                    FOREIGN KEY (frame_id) REFERENCES frames(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS frame_uia_nodes (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    run_id INTEGER NOT NULL,
                    node_key TEXT NOT NULL,
                    parent_node_key TEXT,
                    depth INTEGER NOT NULL,
                    control_type TEXT,
                    name TEXT,
                    automation_id TEXT,
                    class_name TEXT,
                    framework_id TEXT,
                    is_offscreen INTEGER,
                    rect_l INTEGER,
                    rect_t INTEGER,
                    rect_r INTEGER,
                    rect_b INTEGER,
                    FOREIGN KEY (run_id) REFERENCES frame_uia_runs(id) ON DELETE CASCADE,
                    UNIQUE(run_id, node_key)
                );

                CREATE TABLE IF NOT EXISTS frame_regions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    frame_id INTEGER NOT NULL,
                    region_type TEXT NOT NULL,
                    rect_l INTEGER NOT NULL,
                    rect_t INTEGER NOT NULL,
                    rect_r INTEGER NOT NULL,
                    rect_b INTEGER NOT NULL,
                    coord_space TEXT NOT NULL,
                    source TEXT NOT NULL,
                    confidence REAL,
                    FOREIGN KEY (frame_id) REFERENCES frames(id) ON DELETE CASCADE,
                    UNIQUE(frame_id, region_type)
                );
                """
            )

    def insert_raw_event(self, event: RawEventInput) -> int:
        cur = self.conn.execute(
            """
            INSERT INTO raw_events (
                ts_start, ts_end, hwnd, pid, process_name, window_title,
                rect_l, rect_t, rect_r, rect_b, is_foreground
            ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                to_iso(event.ts_start),
                event.hwnd,
                event.pid,
                event.process_name,
                event.window_title,
                event.rect_l,
                event.rect_t,
                event.rect_r,
                event.rect_b,
                event.is_foreground,
            ),
        )
        self.conn.commit()
        return int(cur.lastrowid)

    def close_open_event(self, event_id: int, ts_end: datetime) -> None:
        self.conn.execute(
            "UPDATE raw_events SET ts_end = ? WHERE id = ? AND ts_end IS NULL",
            (to_iso(ts_end), event_id),
        )
        self.conn.commit()

    def insert_frame(self, frame: FrameInput) -> int:
        cur = self.conn.execute(
            """
            INSERT INTO frames (
                ts, event_id, thumb_path, key_path, phash, diff_score, is_keyframe, note
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                to_iso(frame.ts),
                frame.event_id,
                str(frame.thumb_path),
                str(frame.key_path) if frame.key_path else None,
                frame.phash,
                frame.diff_score,
                frame.is_keyframe,
                frame.note,
            ),
        )
        self.conn.commit()
        return int(cur.lastrowid)

    def insert_interaction_events(self, events: list[InteractionEventInput]) -> int:
        if not events:
            return 0
        rows = [
            (
                to_iso_ms(event.ts),
                event.event_type,
                event.action,
                event.event_id,
                event.hwnd,
                event.pid,
                event.process_name,
                event.window_title,
                event.rect_l,
                event.rect_t,
                event.rect_r,
                event.rect_b,
                event.x,
                event.y,
                event.dx,
                event.dy,
                event.button,
                event.key,
                event.key_code,
                event.text,
                event.modifiers,
                event.is_foreground,
            )
            for event in events
        ]
        self.conn.executemany(
            """
            INSERT INTO interaction_events (
                ts, event_type, action, event_id, hwnd, pid, process_name, window_title,
                rect_l, rect_t, rect_r, rect_b, x, y, dx, dy, button, key, key_code,
                text, modifiers, is_foreground
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            rows,
        )
        self.conn.commit()
        return len(rows)

    def insert_uia_run(self, run: UIARunInput, commit: bool = True) -> int:
        cur = self.conn.execute(
            """
            INSERT INTO frame_uia_runs (
                frame_id, ts, hwnd, pid, status, error_code, error_message,
                detector_version, node_count, source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                run.frame_id,
                to_iso(run.ts),
                run.hwnd,
                run.pid,
                run.status,
                run.error_code,
                run.error_message,
                run.detector_version,
                run.node_count,
                run.source,
            ),
        )
        if commit:
            self.conn.commit()
        return int(cur.lastrowid)

    def insert_uia_nodes(self, run_id: int, nodes: list[UIANodeInput], commit: bool = True) -> int:
        if not nodes:
            return 0
        rows = [
            (
                run_id,
                node.node_key,
                node.parent_node_key,
                node.depth,
                node.control_type,
                node.name,
                node.automation_id,
                node.class_name,
                node.framework_id,
                node.is_offscreen,
                node.rect_l,
                node.rect_t,
                node.rect_r,
                node.rect_b,
            )
            for node in nodes
        ]
        self.conn.executemany(
            """
            INSERT INTO frame_uia_nodes (
                run_id, node_key, parent_node_key, depth, control_type, name,
                automation_id, class_name, framework_id, is_offscreen,
                rect_l, rect_t, rect_r, rect_b
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            rows,
        )
        if commit:
            self.conn.commit()
        return len(rows)

    def upsert_frame_regions(self, frame_id: int, regions: list[FrameRegionInput], commit: bool = True) -> None:
        if not regions:
            return
        rows = [
            (
                frame_id,
                region.region_type,
                region.rect_l,
                region.rect_t,
                region.rect_r,
                region.rect_b,
                region.coord_space,
                region.source,
                region.confidence,
            )
            for region in regions
        ]
        self.conn.executemany(
            """
            INSERT INTO frame_regions (
                frame_id, region_type, rect_l, rect_t, rect_r, rect_b,
                coord_space, source, confidence
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(frame_id, region_type) DO UPDATE SET
                rect_l = excluded.rect_l,
                rect_t = excluded.rect_t,
                rect_r = excluded.rect_r,
                rect_b = excluded.rect_b,
                coord_space = excluded.coord_space,
                source = excluded.source,
                confidence = excluded.confidence
            """,
            rows,
        )
        if commit:
            self.conn.commit()

    def persist_uia_analysis(
        self,
        run: UIARunInput,
        nodes: list[UIANodeInput],
        regions: list[FrameRegionInput],
    ) -> int:
        with self.transaction():
            run_id = self.insert_uia_run(run, commit=False)
            self.insert_uia_nodes(run_id, nodes, commit=False)
            self.upsert_frame_regions(run.frame_id, regions, commit=False)
        return run_id
