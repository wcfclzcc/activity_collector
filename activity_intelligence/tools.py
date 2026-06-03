"""Activity Intelligence 工具层。"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Callable

from .cache import CacheManager
from .focus_analyzer import FocusAnalyzer
from .models import DataProfile, TimeRange, TimelineSegment
from .ocr import OCREngine
from .project import ProjectManager
from .repository import ActivityRepository
from .serializers import (
    serialize_evidence,
    serialize_profile,
    serialize_segment,
    serialize_time_range,
    serialize_window,
)
from .session_reconstructor import SessionReconstructor
from .task_detector import TaskDetector
from .time_parser import parse_time_range
from .topic import extract_topic


@dataclass
class ToolContext:
    db_path: Path
    capture_root: Path
    now: datetime | None = None
    ranges: dict[str, TimeRange] = field(default_factory=dict)
    profiles: dict[str, DataProfile] = field(default_factory=dict)
    timelines: dict[str, list[TimelineSegment]] = field(default_factory=dict)

    @property
    def repository(self) -> ActivityRepository:
        return ActivityRepository(self.db_path, capture_root=self.capture_root)


class ActivityTools:
    def __init__(self, context: ToolContext):
        self.context = context
        self._cache = CacheManager(context.db_path)
        self._cache.create_cache_table()
        self._ocr = OCREngine()
        self._task_detector = TaskDetector()
        self._focus_analyzer = FocusAnalyzer()
        self._session_reconstructor = SessionReconstructor()
        self._project_manager = ProjectManager()
        self._handlers: dict[str, Callable[[dict[str, Any]], dict[str, Any]]] = {
            # 现有工具
            "resolve_time_range": self.resolve_time_range,
            "get_activity_profile": self.get_activity_profile,
            "get_top_windows": self.get_top_windows,
            "get_timeline": self.get_timeline,
            "search_topic": self.search_topic,
            "get_evidence": self.get_evidence,
            # 新增检索类工具
            "getBrowserContext": self.get_browser_context,
            "getDevContext": self.get_dev_context,
            # 新增处理类工具
            "ocrScreenshots": self.ocr_screenshots,
            "deduplicateScreenshots": self.deduplicate_screenshots,
            "clusterTimeline": self.cluster_timeline,
            "extractTextContext": self.extract_text_context,
            # 新增分析类工具
            "identifyProject": self.identify_project,
            "detectOpenTasks": self.detect_open_tasks,
            "analyzeFocusTime": self.analyze_focus_time,
            "reconstructWorkSession": self.reconstruct_work_session,
            # 新增生成类工具
            "generateDailyReport": self.generate_daily_report,
            "generateProjectProgress": self.generate_project_progress,
            "generateBlogDraft": self.generate_blog_draft,
            "generateTaskReview": self.generate_task_review,
        }

    @property
    def schemas(self) -> list[dict[str, Any]]:
        return [
            # 现有工具 schema
            _tool_schema(
                "resolve_time_range",
                "解析用户问题中的时间范围，例如今天、昨天、5-18、最近几天。必须先调用。",
                {
                    "question": {"type": "string", "description": "用户原始问题"},
                    "default_recent_days": {"type": "integer", "description": "未明确日期时默认最近几天", "default": 7},
                },
                ["question"],
            ),
            _tool_schema(
                "get_activity_profile",
                "获取时间范围内的数据覆盖和数量概览。",
                {"range_id": {"type": "string", "description": "resolve_time_range 返回的 range_id"}},
                ["range_id"],
            ),
            _tool_schema(
                "get_top_windows",
                "按停留时间和交互强度获取高权重窗口。",
                {
                    "range_id": {"type": "string"},
                    "limit": {"type": "integer", "default": 20},
                },
                ["range_id"],
            ),
            _tool_schema(
                "get_timeline",
                "合并窗口事件为活动时间线，可按关键词过滤。",
                {
                    "range_id": {"type": "string"},
                    "limit": {"type": "integer", "default": 80},
                    "min_duration_seconds": {"type": "integer", "default": 10},
                    "keywords": {"type": "array", "items": {"type": "string"}, "default": []},
                },
                ["range_id"],
            ),
            _tool_schema(
                "search_topic",
                "在活动时间线中搜索某个主题/事件的相关片段。",
                {
                    "range_id": {"type": "string"},
                    "topic": {"type": "string"},
                    "limit": {"type": "integer", "default": 80},
                },
                ["range_id", "topic"],
            ),
            _tool_schema(
                "get_evidence",
                "为已检索到的时间线片段抽样截图路径和 UIA 可见文本证据。",
                {
                    "timeline_id": {"type": "string"},
                    "max_items": {"type": "integer", "default": 12},
                },
                ["timeline_id"],
            ),
            # 新增检索类工具 schema
            _tool_schema(
                "getBrowserContext",
                "获取浏览器访问上下文，从窗口标题提取 URL 和页面标题。",
                {
                    "range_id": {"type": "string"},
                    "query": {"type": "string", "description": "关键词过滤"},
                    "limit": {"type": "integer", "default": 50},
                },
                ["range_id"],
            ),
            _tool_schema(
                "getDevContext",
                "获取开发上下文（文件路径、仓库信息），筛选开发工具进程。",
                {
                    "range_id": {"type": "string"},
                    "query": {"type": "string", "description": "关键词过滤"},
                    "apps": {"type": "array", "items": {"type": "string"}, "description": "应用过滤"},
                    "limit": {"type": "integer", "default": 50},
                },
                ["range_id"],
            ),
            # 新增处理类工具 schema
            _tool_schema(
                "ocrScreenshots",
                "对指定截图做 OCR 提取文字，结果自动缓存。",
                {
                    "screenshot_ids": {"type": "array", "items": {"type": "string"}},
                    "max_count": {"type": "integer", "default": 30},
                    "force_refresh": {"type": "boolean", "default": False},
                },
                ["screenshot_ids"],
            ),
            _tool_schema(
                "deduplicateScreenshots",
                "基于 pHash 对截图去重，减少重复画面。",
                {
                    "range_id": {"type": "string"},
                    "similarity_threshold": {"type": "integer", "default": 6},
                },
                ["range_id"],
            ),
            _tool_schema(
                "clusterTimeline",
                "按上下文把时间线聚合成活动片段，支持不同目的的切片策略。",
                {
                    "range_id": {"type": "string"},
                    "purpose": {"type": "string", "enum": ["daily_report", "project_progress", "blog_material", "task_detection", "time_review"]},
                    "query": {"type": "string"},
                    "min_segment_minutes": {"type": "integer"},
                    "max_segment_minutes": {"type": "integer"},
                },
                ["range_id", "purpose"],
            ),
            _tool_schema(
                "extractTextContext",
                "从多种来源提取文本上下文。",
                {
                    "range_id": {"type": "string"},
                    "sources": {"type": "array", "items": {"type": "string"}},
                    "query": {"type": "string"},
                    "limit": {"type": "integer", "default": 100},
                },
                ["range_id", "sources"],
            ),
            # 新增分析类工具 schema
            _tool_schema(
                "identifyProject",
                "判断活动属于哪个项目，按优先级匹配：用户别名 > 文件路径 > 窗口标题/URL > 应用名。",
                {
                    "segment_ids": {"type": "array", "items": {"type": "string"}},
                    "range_id": {"type": "string"},
                    "hints": {"type": "array", "items": {"type": "string"}, "description": "用户提示"},
                },
                [],
            ),
            _tool_schema(
                "detectOpenTasks",
                "从窗口标题和键盘文本中检测待办事项，识别'明天处理''TODO'等表达。",
                {
                    "range_id": {"type": "string"},
                    "project": {"type": "string"},
                    "sources": {"type": "array", "items": {"type": "string"}},
                },
                ["range_id"],
            ),
            _tool_schema(
                "analyzeFocusTime",
                "分析专注时间块、上下文切换次数和可能的分心时段。",
                {
                    "range_id": {"type": "string"},
                    "group_by": {"type": "string", "enum": ["app", "project", "domain", "activity_type"]},
                },
                ["range_id"],
            ),
            _tool_schema(
                "reconstructWorkSession",
                "还原一段连续工作过程，适合生成技术博客或排查记录。",
                {
                    "range_id": {"type": "string"},
                    "query": {"type": "string", "description": "主题关键词"},
                    "include_browser": {"type": "boolean", "default": True},
                    "include_code": {"type": "boolean", "default": True},
                },
                ["range_id"],
            ),
            # 新增生成类工具 schema
            _tool_schema(
                "generateDailyReport",
                "生成包含主要工作、时间分布、关键产出、未完成事项的日报。",
                {
                    "range_id": {"type": "string"},
                    "style": {"type": "string", "enum": ["brief", "detailed", "work_report", "personal_review"], "default": "detailed"},
                    "include_evidence": {"type": "boolean", "default": True},
                    "include_open_tasks": {"type": "boolean", "default": True},
                    "include_time_stats": {"type": "boolean", "default": True},
                },
                ["range_id"],
            ),
            _tool_schema(
                "generateProjectProgress",
                "生成项目进度报告，包含已完成内容、关键决策、当前风险、遗留事项。",
                {
                    "project": {"type": "string"},
                    "range_id": {"type": "string"},
                    "include_evidence": {"type": "boolean", "default": True},
                    "include_open_tasks": {"type": "boolean", "default": True},
                },
                ["project", "range_id"],
            ),
            _tool_schema(
                "generateBlogDraft",
                "基于工作过程生成技术博客草稿。",
                {
                    "range_id": {"type": "string"},
                    "topic": {"type": "string"},
                    "style": {"type": "string", "enum": ["technical", "tutorial", "debugging_note", "experience_summary"], "default": "technical"},
                },
                ["range_id"],
            ),
            _tool_schema(
                "generateTaskReview",
                "生成遗忘事项和待办回顾。",
                {
                    "range_id": {"type": "string"},
                    "project": {"type": "string"},
                },
                ["range_id"],
            ),
        ]

    def call(self, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        handler = self._handlers.get(name)
        if handler is None:
            return {"error": f"unknown tool: {name}"}
        return handler(arguments)

    # ============================================================
    # 现有工具（不变）
    # ============================================================

    def resolve_time_range(self, arguments: dict[str, Any]) -> dict[str, Any]:
        question = str(arguments.get("question", ""))
        default_recent_days = int(arguments.get("default_recent_days") or 7)
        parsed = parse_time_range(question, now=self.context.now, default_recent_days=default_recent_days)
        repository = self.context.repository
        initial_profile = repository.profile(parsed.time_range)
        effective = _effective_time_range(parsed.time_range, initial_profile)
        profile = repository.profile(effective)
        range_id = f"range_{len(self.context.ranges) + 1}"
        self.context.ranges[range_id] = effective
        self.context.profiles[range_id] = profile
        return {
            "range_id": range_id,
            "explicit": parsed.explicit,
            "requested_range": serialize_time_range(parsed.time_range),
            "effective_range": serialize_time_range(effective),
            "profile": serialize_profile(profile),
        }

    def get_activity_profile(self, arguments: dict[str, Any]) -> dict[str, Any]:
        range_id = _required_str(arguments, "range_id")
        profile = self._profile(range_id)
        return {"range_id": range_id, "profile": serialize_profile(profile)}

    def get_top_windows(self, arguments: dict[str, Any]) -> dict[str, Any]:
        range_id = _required_str(arguments, "range_id")
        limit = _limit(arguments.get("limit"), default=20, maximum=60)
        windows = self.context.repository.aggregate_windows(self._range(range_id), limit=limit)
        return {"range_id": range_id, "windows": [serialize_window(window) for window in windows]}

    def get_timeline(self, arguments: dict[str, Any]) -> dict[str, Any]:
        range_id = _required_str(arguments, "range_id")
        limit = _limit(arguments.get("limit"), default=80, maximum=200)
        min_duration = _limit(arguments.get("min_duration_seconds"), default=10, maximum=3600)
        keywords = tuple(str(item) for item in arguments.get("keywords") or [] if str(item).strip())
        timeline = self.context.repository.build_timeline(
            self._range(range_id),
            min_duration_seconds=min_duration,
            topic_keywords=keywords,
            limit=limit,
        )
        timeline_id = f"timeline_{len(self.context.timelines) + 1}"
        self.context.timelines[timeline_id] = timeline
        return {
            "range_id": range_id,
            "timeline_id": timeline_id,
            "segments": [serialize_segment(segment) for segment in timeline],
        }

    def search_topic(self, arguments: dict[str, Any]) -> dict[str, Any]:
        range_id = _required_str(arguments, "range_id")
        topic_text = _required_str(arguments, "topic")
        limit = _limit(arguments.get("limit"), default=80, maximum=200)
        topic = extract_topic(topic_text)
        keywords = topic.keywords if topic else (topic_text,)
        timeline = self.context.repository.build_timeline(
            self._range(range_id),
            min_duration_seconds=5,
            topic_keywords=keywords,
            limit=limit,
        )
        timeline_id = f"timeline_{len(self.context.timelines) + 1}"
        self.context.timelines[timeline_id] = timeline
        return {
            "range_id": range_id,
            "timeline_id": timeline_id,
            "topic": topic_text,
            "keywords": list(keywords),
            "segments": [serialize_segment(segment) for segment in timeline],
        }

    def get_evidence(self, arguments: dict[str, Any]) -> dict[str, Any]:
        timeline_id = _required_str(arguments, "timeline_id")
        max_items = _limit(arguments.get("max_items"), default=12, maximum=30)
        timeline = self.context.timelines.get(timeline_id)
        if timeline is None:
            return {"error": f"unknown timeline_id: {timeline_id}"}
        evidence = self.context.repository.sample_evidence_for_segments(timeline, per_segment=1, max_items=max_items)
        return {"timeline_id": timeline_id, "evidence": [serialize_evidence(item) for item in evidence]}

    # ============================================================
    # 新增检索类工具
    # ============================================================

    def get_browser_context(self, arguments: dict[str, Any]) -> dict[str, Any]:
        """获取浏览器访问上下文。"""
        range_id = _required_str(arguments, "range_id")
        query = arguments.get("query", "")
        limit = _limit(arguments.get("limit"), default=50, maximum=100)
        time_range = self._range(range_id)

        browser_processes = {"chrome", "edge", "firefox", "msedge", "brave", "opera"}
        windows = self.context.repository.aggregate_windows(time_range, limit=200)

        results: list[dict[str, Any]] = []
        for w in windows:
            if not any(bp in w.process_name.lower() for bp in browser_processes):
                continue
            if query and query.lower() not in w.window_title.lower():
                continue
            results.append({
                "timestamp": w.first_seen.isoformat(),
                "window_title": w.window_title,
                "url": "",
                "domain": "",
                "process_name": w.process_name,
                "duration_seconds": w.duration_seconds,
            })
            if len(results) >= limit:
                break

        return {"range_id": range_id, "browser_context": results}

    def get_dev_context(self, arguments: dict[str, Any]) -> dict[str, Any]:
        """获取开发上下文。"""
        range_id = _required_str(arguments, "range_id")
        query = arguments.get("query", "")
        apps = arguments.get("apps") or []
        limit = _limit(arguments.get("limit"), default=50, maximum=100)
        time_range = self._range(range_id)

        dev_apps = {"code", "cursor", "pycharm", "idea", "terminal", "cmd", "powershell", "windowsterminal", "git"}
        if apps:
            dev_apps = {a.lower() for a in apps}

        windows = self.context.repository.aggregate_windows(time_range, limit=200)

        results: list[dict[str, Any]] = []
        for w in windows:
            if not any(da in w.process_name.lower() for da in dev_apps):
                continue
            if query and query.lower() not in f"{w.window_title} {w.process_name}".lower():
                continue
            results.append({
                "timestamp": w.first_seen.isoformat(),
                "process_name": w.process_name,
                "window_title": w.window_title,
                "file_path": "",
                "repo": "",
                "duration_seconds": w.duration_seconds,
                "interaction_summary": {
                    "keyboard_events": w.keyboard_events,
                    "mouse_events": w.mouse_events,
                },
            })
            if len(results) >= limit:
                break

        return {"range_id": range_id, "dev_context": results}

    # ============================================================
    # 新增处理类工具
    # ============================================================

    def ocr_screenshots(self, arguments: dict[str, Any]) -> dict[str, Any]:
        """对截图做 OCR。"""
        screenshot_ids = arguments.get("screenshot_ids") or []
        max_count = _limit(arguments.get("max_count"), default=30, maximum=100)
        force_refresh = bool(arguments.get("force_refresh", False))

        results: list[dict[str, Any]] = []
        for sid in screenshot_ids[:max_count]:
            cache_key = CacheManager.generate_cache_key("ocrScreenshots", {"screenshot_id": sid})
            if not force_refresh:
                cached = self._cache.fetch(cache_key)
                if cached:
                    cached["cached"] = True
                    results.append(cached)
                    continue

            # 尝试从数据库获取截图路径
            try:
                with self.context.repository._connect() as conn:
                    row = conn.execute(
                        "SELECT thumb_path, key_path FROM frames WHERE id = ?",
                        (int(sid),),
                    ).fetchone()
                    if row:
                        path = row["key_path"] or row["thumb_path"]
                        ocr_results = self._ocr.ocr_file(path)
                        text = " ".join(r.get("text", "") for r in ocr_results if r.get("text"))
                        confidence = sum(r.get("confidence", 0) for r in ocr_results) / max(len(ocr_results), 1)
                        result = {
                            "screenshot_id": sid,
                            "text": text,
                            "confidence": confidence,
                            "cached": False,
                        }
                        self._cache.upsert(cache_key, "ocrScreenshots", result)
                        results.append(result)
                    else:
                        results.append({"screenshot_id": sid, "text": "", "confidence": 0, "error": "not found"})
            except Exception as exc:
                results.append({"screenshot_id": sid, "text": "", "confidence": 0, "error": str(exc)})

        return {"results": results}

    def deduplicate_screenshots(self, arguments: dict[str, Any]) -> dict[str, Any]:
        """基于 pHash 去重截图。"""
        range_id = _required_str(arguments, "range_id")
        threshold = _limit(arguments.get("similarity_threshold"), default=6, maximum=20)
        time_range = self._range(range_id)

        try:
            import imagehash
            with self.context.repository._connect() as conn:
                rows = conn.execute(
                    "SELECT id, phash FROM frames WHERE ts >= ? AND ts <= ? ORDER BY ts",
                    (time_range.start.isoformat(), time_range.end.isoformat()),
                ).fetchall()

            kept: list[str] = []
            removed: list[str] = []
            seen_hashes: list[imagehash.ImageHash] = []

            for row in rows:
                frame_id = str(row["id"])
                phash_str = row["phash"]
                if not phash_str:
                    kept.append(frame_id)
                    continue
                try:
                    current_hash = imagehash.hex_to_hash(phash_str)
                except Exception:
                    kept.append(frame_id)
                    continue

                is_dup = False
                for seen in seen_hashes:
                    if current_hash - seen <= threshold:
                        is_dup = True
                        break

                if is_dup:
                    removed.append(frame_id)
                else:
                    kept.append(frame_id)
                    seen_hashes.append(current_hash)

            return {
                "kept_ids": kept,
                "removed_ids": removed,
                "total_before": len(rows),
                "total_after": len(kept),
            }
        except Exception as exc:
            return {"error": str(exc)}

    def cluster_timeline(self, arguments: dict[str, Any]) -> dict[str, Any]:
        """按上下文聚合时间线。"""
        range_id = _required_str(arguments, "range_id")
        purpose = _required_str(arguments, "purpose")
        query = arguments.get("query", "")
        time_range = self._range(range_id)

        keywords = tuple(query.split()) if query else ()
        segments = self.context.repository.build_timeline(
            time_range,
            min_duration_seconds=10,
            topic_keywords=keywords,
            limit=200,
        )

        # 按 purpose 聚合
        clustered: list[dict[str, Any]] = []
        for seg in segments:
            clustered.append({
                "id": f"seg_{len(clustered)}",
                "start": seg.start.isoformat(),
                "end": seg.end.isoformat(),
                "duration_minutes": seg.duration_seconds / 60,
                "app_names": [seg.process_name],
                "window_titles": [seg.window_title],
                "inferred_topic": ", ".join(seg.topic_hints) if seg.topic_hints else "",
                "inferred_project": None,
                "activity_type": seg.activity_type,
                "confidence": 0.7,
                "evidence_ids": [],
            })

        return {"range_id": range_id, "purpose": purpose, "segments": clustered}

    def extract_text_context(self, arguments: dict[str, Any]) -> dict[str, Any]:
        """从多种来源提取文本上下文。"""
        range_id = _required_str(arguments, "range_id")
        sources = arguments.get("sources") or ["window_title"]
        query = arguments.get("query", "")
        limit = _limit(arguments.get("limit"), default=100, maximum=500)
        time_range = self._range(range_id)

        results: list[dict[str, Any]] = []

        if "window_title" in sources:
            windows = self.context.repository.aggregate_windows(time_range, limit=limit)
            for w in windows:
                if query and query.lower() not in w.window_title.lower():
                    continue
                results.append({
                    "source": "window_title",
                    "timestamp": w.first_seen.isoformat(),
                    "text": w.window_title,
                    "related_event_id": None,
                    "related_screenshot_id": None,
                })

        return {"range_id": range_id, "text_context": results[:limit]}

    # ============================================================
    # 新增分析类工具
    # ============================================================

    def identify_project(self, arguments: dict[str, Any]) -> dict[str, Any]:
        """判断活动属于哪个项目。"""
        range_id = arguments.get("range_id")
        hints = arguments.get("hints") or []
        segment_ids = arguments.get("segment_ids") or []

        if range_id:
            time_range = self._range(range_id)
            segments = self.context.repository.build_timeline(time_range, limit=50)
        else:
            segments = []

        results: list[dict[str, Any]] = []
        for seg in segments:
            project_name = self._project_manager.identify_project(
                window_title=seg.window_title,
                process_name=seg.process_name,
                hints=hints,
            )
            results.append({
                "segment_id": f"{seg.start.isoformat()}_{seg.process_name}",
                "project_name": project_name,
                "confidence": 0.8 if project_name else 0.0,
                "reasons": [f"窗口标题: {seg.window_title[:50]}"] if project_name else [],
            })

        return {"projects": results}

    def detect_open_tasks(self, arguments: dict[str, Any]) -> dict[str, Any]:
        """检测待办事项。"""
        range_id = _required_str(arguments, "range_id")
        time_range = self._range(range_id)

        windows = self.context.repository.aggregate_windows(time_range, limit=100)
        window_titles = [(w.window_title, w.first_seen) for w in windows]

        detections = self._task_detector.scan_window_titles(window_titles)

        results: list[dict[str, Any]] = []
        for det in detections:
            results.append({
                "task": det.keyword,
                "project": None,
                "source": det.source,
                "timestamp": det.timestamp.isoformat(),
                "is_done": det.is_done,
                "confidence": det.confidence,
                "context": det.context[:100],
            })

        return {"range_id": range_id, "tasks": results}

    def analyze_focus_time(self, arguments: dict[str, Any]) -> dict[str, Any]:
        """分析专注时间。"""
        range_id = _required_str(arguments, "range_id")
        time_range = self._range(range_id)

        segments = self.context.repository.build_timeline(time_range, limit=200)
        analysis = self._focus_analyzer.analyze(segments)

        return {
            "range_id": range_id,
            "total_active_minutes": analysis.total_active_minutes,
            "focus_blocks": [
                {
                    "start": b.start.isoformat(),
                    "end": b.end.isoformat(),
                    "duration_minutes": b.duration_seconds / 60,
                    "topic": b.topic,
                    "switch_count": b.switch_count,
                    "is_distraction": b.is_distraction,
                }
                for b in analysis.focus_blocks
            ],
            "context_switch_count": analysis.context_switch_count,
            "top_apps": [{"app_name": a[0], "minutes": a[1] / 60} for a in analysis.top_apps],
            "distractions": [
                {"start": d.start.isoformat(), "end": d.end.isoformat(), "reason": d.topic}
                for d in analysis.distractions
            ],
        }

    def reconstruct_work_session(self, arguments: dict[str, Any]) -> dict[str, Any]:
        """还原工作会话。"""
        range_id = _required_str(arguments, "range_id")
        query = arguments.get("query", "")
        time_range = self._range(range_id)

        segments = self.context.repository.build_timeline(
            time_range,
            min_duration_seconds=5,
            topic_keywords=tuple(query.split()) if query else (),
            limit=200,
        )

        sessions = self._session_reconstructor.reconstruct(segments, query)

        results: list[dict[str, Any]] = []
        for session in sessions:
            results.append({
                "start": session.start.isoformat(),
                "end": session.end.isoformat(),
                "problem": session.problem,
                "background": session.background,
                "timeline": list(session.timeline),
                "key_findings": list(session.key_findings),
                "solution": session.solution,
                "remaining_issues": list(session.remaining_issues),
            })

        return {"range_id": range_id, "sessions": results}

    # ============================================================
    # 新增生成类工具
    # ============================================================

    def generate_daily_report(self, arguments: dict[str, Any]) -> dict[str, Any]:
        """生成日报。"""
        from .report_generator import ReportGenerator

        range_id = _required_str(arguments, "range_id")
        time_range = self._range(range_id)

        segments = self.context.repository.build_timeline(time_range, limit=200)
        focus = self._focus_analyzer.analyze(segments)

        # 检测待办
        windows = self.context.repository.aggregate_windows(time_range, limit=100)
        window_titles = [(w.window_title, w.first_seen) for w in windows]
        tasks = self._task_detector.scan_window_titles(window_titles)

        generator = ReportGenerator()
        report = generator.generate_daily_report(
            date=time_range.label,
            segments=segments,
            focus_analysis=focus,
            open_tasks=tasks,
        )

        return {
            "range_id": range_id,
            "report": {
                "date": report.date,
                "summary": report.summary,
                "main_activities": list(report.main_activities),
                "outputs": list(report.outputs),
                "open_tasks": list(report.open_tasks),
                "time_stats": report.time_stats,
            },
        }

    def generate_project_progress(self, arguments: dict[str, Any]) -> dict[str, Any]:
        """生成项目进度报告。"""
        from .report_generator import ReportGenerator

        project = _required_str(arguments, "project")
        range_id = _required_str(arguments, "range_id")
        time_range = self._range(range_id)

        segments = self.context.repository.build_timeline(
            time_range,
            topic_keywords=tuple(project.split()),
            limit=200,
        )

        generator = ReportGenerator()
        report = generator.generate_project_progress(
            project=project,
            time_range=time_range.label,
            segments=segments,
        )

        return {
            "range_id": range_id,
            "report": {
                "project": report.project,
                "time_range": report.time_range,
                "progress_summary": report.progress_summary,
                "completed_work": list(report.completed_work),
                "key_decisions": list(report.key_decisions),
                "open_tasks": list(report.open_tasks),
                "risks": list(report.risks),
            },
        }

    def generate_blog_draft(self, arguments: dict[str, Any]) -> dict[str, Any]:
        """生成技术博客草稿。"""
        from .report_generator import ReportGenerator

        range_id = _required_str(arguments, "range_id")
        query = arguments.get("query", arguments.get("topic", ""))
        time_range = self._range(range_id)

        segments = self.context.repository.build_timeline(
            time_range,
            min_duration_seconds=5,
            topic_keywords=tuple(query.split()) if query else (),
            limit=200,
        )

        sessions = self._session_reconstructor.reconstruct(segments, query)
        if not sessions:
            return {"range_id": range_id, "error": "没有找到可重建的工作会话"}

        generator = ReportGenerator()
        draft = generator.generate_blog_draft(sessions[0])

        return {
            "range_id": range_id,
            "draft": {
                "title": draft.title,
                "outline": list(draft.outline),
                "draft": draft.draft,
                "evidence_ids": list(draft.evidence_ids),
            },
        }

    def generate_task_review(self, arguments: dict[str, Any]) -> dict[str, Any]:
        """生成待办回顾。"""
        from .report_generator import ReportGenerator

        range_id = _required_str(arguments, "range_id")
        time_range = self._range(range_id)

        windows = self.context.repository.aggregate_windows(time_range, limit=200)
        window_titles = [(w.window_title, w.first_seen) for w in windows]
        detections = self._task_detector.scan_window_titles(window_titles)

        generator = ReportGenerator()
        review = generator.generate_task_review(detections)

        return {
            "range_id": range_id,
            "review": {
                "open_tasks": list(review.open_tasks),
                "possibly_completed": list(review.possibly_completed),
                "uncertain": list(review.uncertain),
            },
        }

    # ============================================================
    # 辅助方法
    # ============================================================

    def _range(self, range_id: str) -> TimeRange:
        value = self.context.ranges.get(range_id)
        if value is None:
            raise ValueError(f"unknown range_id: {range_id}")
        return value

    def _profile(self, range_id: str) -> DataProfile:
        value = self.context.profiles.get(range_id)
        if value is None:
            raise ValueError(f"unknown range_id: {range_id}")
        return value


# ============================================================
# 模块级辅助函数
# ============================================================

def _effective_time_range(requested: TimeRange, profile: DataProfile) -> TimeRange:
    start = max(requested.start, profile.start) if profile.start else requested.start
    end = min(requested.end, profile.end) if profile.end else requested.end
    if end < start:
        return requested
    return TimeRange(start=start, end=end, label=requested.label)


def _tool_schema(name: str, description: str, properties: dict[str, Any], required: list[str]) -> dict[str, Any]:
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {
                "type": "object",
                "properties": properties,
                "required": required,
                "additionalProperties": False,
            },
        },
    }


def _required_str(arguments: dict[str, Any], key: str) -> str:
    value = arguments.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"missing required string argument: {key}")
    return value.strip()


def _limit(value: object, *, default: int, maximum: int) -> int:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        parsed = default
    return max(1, min(parsed, maximum))


def tool_result_content(payload: dict[str, Any]) -> str:
    return json.dumps(payload, ensure_ascii=False, default=str)
