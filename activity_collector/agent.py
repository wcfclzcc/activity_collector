from __future__ import annotations

import logging
import time
from datetime import datetime
from pathlib import Path
from typing import Optional

import imagehash

from .capture import InvalidRectError, compute_phash, grab_rect, save_jpeg
from .config import Settings
from .db import Database
from .interaction import InteractionCollector, InteractionCollectorConfig
from .models import FrameInput, RawEventInput, WindowInfo
from .uia_analyzer import UIAAnalyzer
from .window import get_foreground_window_info, set_dpi_awareness


class ActivityCollector:
    def __init__(self, db: Database, settings: Settings):
        self.db = db
        self.settings = settings
        self.logger = logging.getLogger("activity_collector")

        self.last_context_key: Optional[tuple] = None
        self.current_event_id: Optional[int] = None
        self.last_capture_attempt_ts: float = 0.0
        self.last_interaction_flush_ts: float = 0.0
        self.last_kept_hash: Optional[imagehash.ImageHash] = None
        self.interaction_collector = InteractionCollector(
            InteractionCollectorConfig(
                enabled=bool(settings.interaction_enabled),
                mouse_move_enabled=bool(settings.interaction_mouse_move_enabled),
                mouse_click_enabled=bool(settings.interaction_mouse_click_enabled),
                mouse_scroll_enabled=bool(settings.interaction_mouse_scroll_enabled),
                keyboard_enabled=bool(settings.interaction_keyboard_enabled),
                focus_enabled=bool(settings.interaction_focus_enabled),
                mouse_move_min_interval_ms=settings.interaction_mouse_move_min_interval_ms,
                keyboard_capture_text=bool(settings.interaction_keyboard_capture_text),
            ),
            logger=logging.getLogger("activity_collector.interaction"),
        )
        self.uia_analyzer = UIAAnalyzer(
            enabled=bool(settings.uia_enabled),
            timeout_ms=settings.uia_timeout_ms,
            max_nodes=settings.uia_max_nodes,
            min_content_area_ratio=settings.uia_min_content_area_ratio,
            detector_version=settings.uia_detector_version,
        )

        self._ensure_paths()

    def _ensure_paths(self) -> None:
        self.settings.capture_root.mkdir(parents=True, exist_ok=True)
        self.settings.log_path.parent.mkdir(parents=True, exist_ok=True)

    def run(self, once: bool = False) -> None:
        set_dpi_awareness()
        self.interaction_collector.start()
        self.logger.info("collector started")

        try:
            while True:
                loop_ts = time.time()
                now_dt = datetime.now()
                info = get_foreground_window_info()

                if info is not None:
                    if self._is_filtered(info):
                        self._handle_filtered_context(info, now_dt)
                    else:
                        context_changed = self._handle_event_transition(info, now_dt)
                        self.interaction_collector.set_context(info, self.current_event_id)
                        self.interaction_collector.enqueue_focus_if_changed(info, self.current_event_id)
                        due = (loop_ts - self.last_capture_attempt_ts) >= self.settings.capture_interval

                        if self.current_event_id and (context_changed or due):
                            self.last_capture_attempt_ts = loop_ts
                            self._capture_and_store(info, now_dt, is_keyframe=context_changed)

                self._flush_interactions(force=once)

                if once:
                    break

                time.sleep(self.settings.poll_interval)
        except KeyboardInterrupt:
            self.logger.info("collector interrupted")
        finally:
            self.interaction_collector.stop()
            self._flush_interactions(force=True)
            self._close_current_event(datetime.now())
            self.logger.info("collector stopped")

    def _handle_event_transition(self, info: WindowInfo, ts: datetime) -> bool:
        context_key = (
            info.hwnd,
            info.pid,
            info.process_name,
            info.window_title,
            info.rect,
        )
        if self.last_context_key == context_key:
            return False

        self._close_current_event(ts)
        self.current_event_id = self.db.insert_raw_event(
            RawEventInput(
                ts_start=ts,
                hwnd=info.hwnd,
                pid=info.pid,
                process_name=info.process_name,
                window_title=info.window_title,
                rect_l=info.rect[0],
                rect_t=info.rect[1],
                rect_r=info.rect[2],
                rect_b=info.rect[3],
            )
        )
        self.last_context_key = context_key
        self.interaction_collector.set_context(info, self.current_event_id)
        return True

    def _close_current_event(self, ts: datetime) -> None:
        if not self.current_event_id:
            return

        self.db.close_open_event(self.current_event_id, ts)
        self.current_event_id = None
        self.interaction_collector.set_context(None, None)

    def _flush_interactions(self, force: bool = False) -> None:
        if not self.settings.interaction_enabled:
            return
        now = time.time()
        if not force and now - self.last_interaction_flush_ts < self.settings.interaction_flush_interval_sec:
            return
        self.last_interaction_flush_ts = now

        events = self.interaction_collector.drain(self.settings.interaction_max_batch_size)
        if not events:
            return
        inserted = self.db.insert_interaction_events(events)
        self.logger.info("persisted interaction events count=%s", inserted)

    def _capture_and_store(self, info: WindowInfo, ts: datetime, is_keyframe: bool) -> None:
        try:
            img = grab_rect(info.rect)
        except InvalidRectError:
            self.logger.warning("skip capture due to invalid rect: %s", info.rect)
            return
        except Exception as exc:
            self.logger.exception("capture failed: %s", exc)
            return

        phash = compute_phash(img, self.settings.thumb_size)
        diff_score = int(phash - self.last_kept_hash) if self.last_kept_hash is not None else None

        keep = is_keyframe
        if not keep and diff_score is not None and diff_score >= self.settings.hash_threshold:
            keep = True

        if not keep:
            return

        out_path = self._build_capture_path(ts, info.pid)
        try:
            save_jpeg(
                img,
                out_path,
                self.settings.jpeg_quality,
                scale_ratio=self.settings.capture_scale_ratio,
            )
        except Exception as exc:
            self.logger.exception("failed to save frame: %s", exc)
            return

        frame_id = self.db.insert_frame(
            FrameInput(
                ts=ts,
                event_id=self.current_event_id,
                thumb_path=self._to_storage_path(out_path),
                key_path=None,
                phash=str(phash),
                diff_score=diff_score,
                is_keyframe=1 if is_keyframe else 0,
                note=None,
            )
        )
        self._analyze_and_persist_uia(frame_id=frame_id, info=info, ts=ts)

        self.last_kept_hash = phash

    def _build_capture_path(self, ts: datetime, pid: int) -> Path:
        date_dir = ts.strftime("%Y-%m-%d")
        ts_name = ts.strftime("%Y%m%d_%H%M%S_%f")[:-3]
        file_name = f"{ts_name}_pid{pid}.jpg"
        return self.settings.capture_root / date_dir / file_name

    def _to_storage_path(self, path: Path) -> Path:
        try:
            return path.relative_to(Path.cwd())
        except ValueError:
            return path

    def _analyze_and_persist_uia(self, frame_id: int, info: WindowInfo, ts: datetime) -> None:
        try:
            output = self.uia_analyzer.analyze_frame(
                frame_id=frame_id,
                ts=ts,
                hwnd=info.hwnd,
                pid=info.pid,
                window_rect=info.rect,
            )
            self.db.persist_uia_analysis(output.run, output.nodes, output.regions)
            self.logger.info(
                "uia analyzed frame_id=%s status=%s node_count=%s elapsed_ms=%s source=%s",
                frame_id,
                output.run.status,
                output.run.node_count,
                output.elapsed_ms,
                output.run.source,
            )
        except Exception as exc:  # pragma: no cover - defensive runtime path
            self.logger.exception("uia persist failed frame_id=%s err=%s", frame_id, exc)

    def _is_filtered(self, info: WindowInfo) -> bool:
        if info.pid in self.settings.ignore_pids:
            return True
        return info.process_name.lower() in self.settings.ignore_process_names

    def _handle_filtered_context(self, info: WindowInfo, ts: datetime) -> None:
        self._close_current_event(ts)
        marker = ("__filtered__", info.pid, info.process_name.lower(), info.hwnd)
        if self.last_context_key != marker:
            self.last_context_key = marker
            self.logger.info("skip filtered process pid=%s name=%s", info.pid, info.process_name)


def setup_logging(log_path: Path) -> None:
    log_path.parent.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s - %(message)s",
        handlers=[
            logging.FileHandler(log_path, encoding="utf-8"),
            logging.StreamHandler(),
        ],
    )
