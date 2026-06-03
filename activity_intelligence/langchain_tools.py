"""LangChain 工具适配层。"""

from __future__ import annotations

import json
import logging
import time
from typing import Any, Callable

from pydantic import BaseModel, Field

from .tools import ActivityTools, tool_result_content


logger = logging.getLogger("activity_intelligence.langchain_tools")

MAX_TOOL_RESULT_CHARS = 8_000
COMPACT_STRING_CHARS = 360


# ============================================================
# 参数 Schema 定义
# ============================================================

class ResolveTimeRangeArgs(BaseModel):
    question: str = Field(description="用户原始问题")
    default_recent_days: int = Field(default=7, description="未明确日期时默认最近几天")


class RangeIdArgs(BaseModel):
    range_id: str = Field(description="resolve_time_range 返回的 range_id")


class TopWindowsArgs(BaseModel):
    range_id: str
    limit: int = 20


class TimelineArgs(BaseModel):
    range_id: str
    limit: int = 80
    min_duration_seconds: int = 10
    keywords: list[str] = Field(default_factory=list)


class SearchTopicArgs(BaseModel):
    range_id: str
    topic: str
    limit: int = 80


class EvidenceArgs(BaseModel):
    timeline_id: str
    max_items: int = 12


class BrowserContextArgs(BaseModel):
    range_id: str
    query: str = ""
    limit: int = 50


class DevContextArgs(BaseModel):
    range_id: str
    query: str = ""
    apps: list[str] = Field(default_factory=list)
    limit: int = 50


class OcrScreenshotsArgs(BaseModel):
    screenshot_ids: list[str]
    max_count: int = 30
    force_refresh: bool = False


class DeduplicateScreenshotsArgs(BaseModel):
    range_id: str
    similarity_threshold: int = 6


class ClusterTimelineArgs(BaseModel):
    range_id: str
    purpose: str
    query: str = ""
    min_segment_minutes: int | None = None
    max_segment_minutes: int | None = None


class ExtractTextContextArgs(BaseModel):
    range_id: str
    sources: list[str]
    query: str = ""
    limit: int = 100


class IdentifyProjectArgs(BaseModel):
    segment_ids: list[str] = Field(default_factory=list)
    range_id: str = ""
    hints: list[str] = Field(default_factory=list)


class DetectOpenTasksArgs(BaseModel):
    range_id: str
    project: str = ""
    sources: list[str] = Field(default_factory=list)


class AnalyzeFocusTimeArgs(BaseModel):
    range_id: str
    group_by: str = "app"


class ReconstructWorkSessionArgs(BaseModel):
    range_id: str
    query: str = ""
    include_browser: bool = True
    include_code: bool = True


class GenerateDailyReportArgs(BaseModel):
    range_id: str
    style: str = "detailed"
    include_evidence: bool = True
    include_open_tasks: bool = True
    include_time_stats: bool = True


class GenerateProjectProgressArgs(BaseModel):
    project: str
    range_id: str
    include_evidence: bool = True
    include_open_tasks: bool = True


class GenerateBlogDraftArgs(BaseModel):
    range_id: str
    topic: str = ""
    style: str = "technical"


class GenerateTaskReviewArgs(BaseModel):
    range_id: str
    project: str = ""


class ToolTraceRecorder:
    def __init__(self) -> None:
        self.items: list[dict[str, Any]] = []

    def add(self, name: str, arguments: dict[str, Any], payload: dict[str, Any]) -> None:
        self.items.append({"name": name, "arguments": arguments, "result_preview": _preview(payload)})


def build_langchain_tools(activity_tools: ActivityTools, recorder: ToolTraceRecorder) -> list[Any]:
    try:
        from langchain_core.tools import StructuredTool
    except ImportError as exc:
        raise RuntimeError("LangChain dependencies are not installed. Run pip install -r requirements.txt.") from exc

    tool_defs: list[tuple[str, str, type[BaseModel]]] = [
        # 现有工具
        ("resolve_time_range", "解析用户问题中的时间范围。已有预解析 range_id 时通常不需要重复调用。", ResolveTimeRangeArgs),
        ("get_activity_profile", "获取时间范围内的数据覆盖和数量概览。", RangeIdArgs),
        ("get_top_windows", "按停留时间和交互强度获取高权重窗口。", TopWindowsArgs),
        ("get_timeline", "合并窗口事件为活动时间线，可按关键词过滤。", TimelineArgs),
        ("search_topic", "在活动时间线中搜索某个主题/事件的相关片段。", SearchTopicArgs),
        ("get_evidence", "为已检索到的时间线片段抽样截图路径和 UIA 可见文本证据。", EvidenceArgs),
        # 新增检索类工具
        ("getBrowserContext", "获取浏览器访问上下文，从窗口标题提取 URL 和页面标题。", BrowserContextArgs),
        ("getDevContext", "获取开发上下文（文件路径、仓库信息），筛选开发工具进程。", DevContextArgs),
        # 新增处理类工具
        ("ocrScreenshots", "对指定截图做 OCR 提取文字，结果自动缓存。", OcrScreenshotsArgs),
        ("deduplicateScreenshots", "基于 pHash 对截图去重，减少重复画面。", DeduplicateScreenshotsArgs),
        ("clusterTimeline", "按上下文把时间线聚合成活动片段，支持不同目的的切片策略。", ClusterTimelineArgs),
        ("extractTextContext", "从多种来源提取文本上下文。", ExtractTextContextArgs),
        # 新增分析类工具
        ("identifyProject", "判断活动属于哪个项目，按优先级匹配。", IdentifyProjectArgs),
        ("detectOpenTasks", "从窗口标题和键盘文本中检测待办事项。", DetectOpenTasksArgs),
        ("analyzeFocusTime", "分析专注时间块、上下文切换次数和可能的分心时段。", AnalyzeFocusTimeArgs),
        ("reconstructWorkSession", "还原一段连续工作过程，适合生成技术博客或排查记录。", ReconstructWorkSessionArgs),
        # 新增生成类工具
        ("generateDailyReport", "生成包含主要工作、时间分布、关键产出、未完成事项的日报。", GenerateDailyReportArgs),
        ("generateProjectProgress", "生成项目进度报告。", GenerateProjectProgressArgs),
        ("generateBlogDraft", "基于工作过程生成技术博客草稿。", GenerateBlogDraftArgs),
        ("generateTaskReview", "生成遗忘事项和待办回顾。", GenerateTaskReviewArgs),
    ]

    tools: list[Any] = []
    for name, description, args_schema in tool_defs:
        tools.append(
            StructuredTool.from_function(
                func=_tool_func(activity_tools, recorder, name),
                name=name,
                description=description,
                args_schema=args_schema,
            )
        )
    return tools


def compact_tool_result(payload: dict[str, Any]) -> str:
    content = tool_result_content(_compact_payload(payload))
    if len(content) <= MAX_TOOL_RESULT_CHARS:
        return content
    content = tool_result_content(_compact_payload(payload, aggressive=True))
    if len(content) <= MAX_TOOL_RESULT_CHARS:
        return content
    return tool_result_content(
        {
            "truncated": True,
            "reason": "tool result exceeded context budget",
            "preview": content[:MAX_TOOL_RESULT_CHARS],
        }
    )


def _tool_func(activity_tools: ActivityTools, recorder: ToolTraceRecorder, name: str) -> Callable[..., str]:
    def call(**kwargs: Any) -> str:
        arguments = {key: value for key, value in kwargs.items() if value is not None}
        logger.info("langchain tool call start name=%s arguments=%s", name, _preview(arguments))
        started = time.monotonic()
        try:
            payload = activity_tools.call(name, arguments)
        except Exception as exc:
            logger.exception("langchain tool call failed name=%s elapsed_sec=%.2f", name, time.monotonic() - started)
            payload = {"error": str(exc), "tool": name}
        else:
            logger.info(
                "langchain tool call finished name=%s elapsed_sec=%.2f result_preview=%s",
                name,
                time.monotonic() - started,
                _preview(payload),
            )
        recorder.add(name, arguments, payload)
        return compact_tool_result(payload)

    return call


def _compact_payload(value: Any, *, aggressive: bool = False) -> Any:
    if isinstance(value, dict):
        return {str(key): _compact_payload(item, aggressive=aggressive) for key, item in value.items()}
    if isinstance(value, list):
        limit = 8 if aggressive else 20
        items = [_compact_payload(item, aggressive=aggressive) for item in value[:limit]]
        if len(value) > limit:
            items.append({"truncated_items": len(value) - limit})
        return items
    if isinstance(value, str):
        limit = 160 if aggressive else COMPACT_STRING_CHARS
        return value if len(value) <= limit else value[:limit] + "..."
    return value


def _preview(payload: dict[str, Any]) -> str:
    text = json.dumps(payload, ensure_ascii=False, default=str)
    return text[:800]


__all__ = ["ToolTraceRecorder", "build_langchain_tools", "compact_tool_result"]
