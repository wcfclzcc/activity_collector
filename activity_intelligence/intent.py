from __future__ import annotations

from dataclasses import dataclass

from .time_parser import TimeParseResult
from .topic import TopicSpec, extract_topic


@dataclass(frozen=True)
class Intent:
    name: str
    topic: TopicSpec | None
    wants_evidence: bool
    wants_timeline: bool
    needs_topic: bool


_DAILY_WORDS = ("日报", "日总结", "今天做了什么", "昨天做了什么", "总结一下", "做了什么事情")
_PROGRESS_WORDS = ("进度", "推进", "到哪", "最近", "持续", "进展")
_HISTORY_WORDS = ("什么时候", "哪天", "上次", "第一次", "多久", "看过", "做过")
_EVIDENCE_WORDS = ("依据", "证据", "凭什么", "为什么判断", "怎么判断", "相关截图")
_TIMELINE_WORDS = ("时间线", "按时间", "过程", "顺序")
_TREND_WORDS = ("主要精力", "忙啥", "趋势", "占比", "最近几天我主要")


def detect_intent(question: str, time_parse: TimeParseResult) -> Intent:
    text = question.strip()
    topic = extract_topic(text)
    wants_evidence = any(word in text for word in _EVIDENCE_WORDS)
    wants_timeline = any(word in text for word in _TIMELINE_WORDS)

    if wants_evidence:
        return Intent("evidence_explain", topic, True, wants_timeline, topic is None)
    if wants_timeline:
        return Intent("timeline_lookup", topic, False, True, False)
    if any(word in text for word in _HISTORY_WORDS) and topic:
        return Intent("history_lookup", topic, False, False, True)
    if any(word in text for word in _PROGRESS_WORDS) and topic:
        return Intent("topic_progress", topic, False, False, True)
    if any(word in text for word in _TREND_WORDS):
        return Intent("trend_analysis", topic, False, False, False)
    if any(word in text for word in _DAILY_WORDS) or time_parse.explicit:
        return Intent("daily_summary", topic, False, wants_timeline, False)
    if topic:
        return Intent("topic_progress", topic, False, False, True)
    return Intent("trend_analysis", None, False, False, False)
