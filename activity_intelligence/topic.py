from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class TopicSpec:
    raw: str
    keywords: tuple[str, ...]


_STOP_WORDS = {
    "帮我",
    "看一下",
    "看看",
    "最近",
    "几天",
    "一下",
    "这个",
    "事情",
    "进度",
    "推进",
    "到哪了",
    "日报",
    "总结",
    "今天",
    "昨天",
    "前天",
    "给我",
    "有没有",
    "什么时候",
    "做了什么",
}


def classify_activity(process_name: str, window_title: str) -> str:
    text = f"{process_name} {window_title}".lower()
    if any(keyword in text for keyword in ("code.exe", "visual studio code", "cursor.exe", "pycharm", "idea64.exe")):
        return "development"
    if any(keyword in text for keyword in ("windowsterminal", "cmd.exe", "powershell", "terminal")):
        return "terminal"
    if any(keyword in text for keyword in ("weixin", "微信", "feishu", "飞书", "wxwork", "企业微信", "dingtalk", "钉钉", "slack", "teams")):
        return "communication"
    if any(keyword in text for keyword in ("wps", ".pdf", "word", "excel", "powerpoint", "office", "notepad")):
        return "document"
    if any(keyword in text for keyword in ("chrome", "msedge", "firefox", "browser")):
        return "browser"
    if any(keyword in text for keyword in ("explorer", "taskmgr", "任务管理器", "系统托盘", "settings")):
        return "system"
    return "unknown"


def infer_topic_hints(process_name: str, window_title: str) -> tuple[str, ...]:
    hints: list[str] = []
    if " - " in window_title:
        parts = [part.strip() for part in window_title.split(" - ") if part.strip()]
        for part in parts[:2]:
            if len(part) >= 3 and part not in hints:
                hints.append(part)
    return tuple(hints[:6])


def extract_topic(text: str) -> TopicSpec | None:
    normalized = text.strip()
    cleaned = normalized
    cleaned = re.sub(r"\d{1,4}[-/.月]\d{1,2}(?:[-/.月]\d{1,2})?日?", " ", cleaned)
    for word in _STOP_WORDS:
        cleaned = cleaned.replace(word, " ")
    tokens = [token.strip(" ，。！？?：:、") for token in re.split(r"\s+", cleaned) if token.strip(" ，。！？?：:、")]
    meaningful = [token for token in tokens if len(token) >= 2]
    if not meaningful:
        return None
    raw = " ".join(meaningful[:4])
    return TopicSpec(raw=raw, keywords=dedupe(tuple(meaningful[:8])))


def dedupe(values: tuple[str, ...]) -> tuple[str, ...]:
    seen: set[str] = set()
    result: list[str] = []
    for value in values:
        key = value.lower().strip()
        if not key or key in seen:
            continue
        seen.add(key)
        result.append(value.strip())
    return tuple(result)


def matches_topic(text: str, topic: TopicSpec) -> bool:
    lowered = text.lower()
    return any(keyword.lower() in lowered for keyword in topic.keywords)
