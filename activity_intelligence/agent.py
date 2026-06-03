from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage
from langgraph.errors import GraphRecursionError
from langgraph.prebuilt import create_react_agent

from activity_collector.config import LLMSettings

from .llm import AgentPlanningError, LLMConfigurationError, LLMRequestError, build_chat_model
from .models import AnalysisResult, DataProfile, TimeRange
from .prompts import SYSTEM_PROMPT, USER_PROMPT_TEMPLATE
from .time_parser import day_range
from .tools import ActivityTools, ToolContext


logger = logging.getLogger("activity_intelligence.agent")


@dataclass(frozen=True)
class ActivityIntelligenceAgent:
    db_path: Path
    capture_root: Path
    llm_settings: LLMSettings
    now: datetime | None = None

    def ask(self, question: str) -> AnalysisResult:
        logger.info(
            "activity intelligence ask start question_length=%s db_path=%s capture_root=%s max_tool_rounds=%s framework=langgraph",
            len(question),
            self.db_path,
            self.capture_root,
            self.llm_settings.max_tool_rounds,
        )
        try:
            from .langchain_tools import ToolTraceRecorder, build_langchain_tools, compact_tool_result
        except ImportError as exc:
            raise LLMConfigurationError("LangChain dependencies are not installed. Run pip install -r requirements.txt.") from exc

        context = ToolContext(db_path=self.db_path, capture_root=self.capture_root, now=self.now)
        activity_tools = ActivityTools(context)
        tool_trace = ToolTraceRecorder()
        pre_resolve = _pre_resolve_range(activity_tools, tool_trace, question)
        pre_context = compact_tool_result({"pre_resolved_range": pre_resolve})
        recursion_limit = _recursion_limit(self.llm_settings.max_tool_rounds)

        try:
            model = build_chat_model(self.llm_settings)
            langchain_tools = build_langchain_tools(activity_tools, tool_trace)
            messages = _invoke_langgraph_agent(
                model=model,
                tools=langchain_tools,
                question=question,
                pre_context=pre_context,
                recursion_limit=recursion_limit,
            )
        except LLMConfigurationError:
            raise
        except AgentPlanningError:
            raise
        except RuntimeError as exc:
            raise LLMConfigurationError(str(exc)) from exc
        except Exception as exc:
            logger.exception("langgraph agent failed")
            raise LLMRequestError(f"LangGraph agent failed: {exc}") from exc

        answer = _last_ai_content(messages)
        if not answer:
            logger.error("agent finished without final answer tool_calls=%s messages=%s", len(tool_trace.items), len(messages))
            raise AgentPlanningError("LLM returned no final answer.")

        logger.info("activity intelligence ask finished answer_length=%s tool_calls=%s", len(answer), len(tool_trace.items))
        time_range = _last_time_range(context) or day_range((self.now or datetime.now()).date(), "未解析时间")
        profile = _last_profile(context) or DataProfile(
            date_label=time_range.label,
            start=None,
            end=None,
            raw_events=0,
            interaction_events=0,
            frames=0,
            uia_runs=0,
            uia_nodes=0,
        )
        return AnalysisResult(
            question=question,
            intent="llm_agent",
            time_range=time_range,
            profile=profile,
            answer=answer,
            metadata={
                "agent_framework": "langgraph",
                "provider": self.llm_settings.provider,
                "model": self.llm_settings.model,
                "tool_calls": tool_trace.items,
                "recursion_limit": recursion_limit,
                "pre_resolved_range": "error" not in pre_resolve,
                "evidence_grounded": True,
            },
        )


def _pre_resolve_range(activity_tools: ActivityTools, tool_trace: ToolTraceRecorder, question: str) -> dict[str, Any]:
    arguments = {"question": question, "default_recent_days": 7}
    try:
        payload = activity_tools.call("resolve_time_range", arguments)
    except Exception as exc:
        logger.exception("pre-resolve time range failed")
        payload = {"error": str(exc), "tool": "resolve_time_range"}
    tool_trace.add("resolve_time_range", arguments, payload)
    return payload


def _invoke_langgraph_agent(*, model: Any, tools: list[Any], question: str, pre_context: str, recursion_limit: int) -> list[Any]:
    user_content = USER_PROMPT_TEMPLATE.format(question=question, pre_context=pre_context)
    graph = create_react_agent(model, tools)
    try:
        result = graph.invoke(
            {"messages": [SystemMessage(content=SYSTEM_PROMPT), HumanMessage(content=user_content)]},
            config={"recursion_limit": recursion_limit},
        )
    except GraphRecursionError as exc:
        raise AgentPlanningError(
            "Agent exceeded the configured tool-call limit. Narrow the time range or increase ACTIVITY_LLM_MAX_TOOL_ROUNDS."
        ) from exc
    messages = result.get("messages") if isinstance(result, dict) else None
    if not isinstance(messages, list):
        raise AgentPlanningError(f"Unexpected LangGraph response shape: {result}")
    return messages


def _last_ai_content(messages: list[Any]) -> str:
    for message in reversed(messages):
        message_type = getattr(message, "type", None) or getattr(message, "role", None)
        if message_type not in {"ai", "assistant"}:
            continue
        content = _string_content(getattr(message, "content", None))
        if content.strip():
            return content
    return ""


def _string_content(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict):
                text = item.get("text") or item.get("content")
                if text:
                    parts.append(str(text))
        return "\n".join(parts)
    if content is None:
        return ""
    return str(content)


def _recursion_limit(max_tool_rounds: int) -> int:
    return max(4, max(1, max_tool_rounds) * 2 + 4)


def _last_time_range(context: ToolContext) -> TimeRange | None:
    if not context.ranges:
        return None
    return next(reversed(context.ranges.values()))


def _last_profile(context: ToolContext) -> DataProfile | None:
    if not context.profiles:
        return None
    return next(reversed(context.profiles.values()))


__all__ = [
    "ActivityIntelligenceAgent",
    "LLMConfigurationError",
    "LLMRequestError",
    "AgentPlanningError",
]
