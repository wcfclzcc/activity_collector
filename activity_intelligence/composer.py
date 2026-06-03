from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime

from .models import DataProfile, EvidenceItem, TimelineSegment, TimeRange, TopicHit, WindowActivity


def compose_daily_summary(
    time_range: TimeRange,
    profile: DataProfile,
    top_windows: list[WindowActivity],
    timeline: list[TimelineSegment],
    evidence: list[EvidenceItem],
) -> str:
    lines: list[str] = []
    lines.append(f"# {time_range.label} 活动总结")
    lines.append("")
    lines.extend(_coverage_lines(profile))
    lines.append("")
    lines.append("## 主要结论")
    main_topics = _infer_main_topics(top_windows, timeline)
    if main_topics:
        for topic, count in main_topics[:5]:
            lines.append(f"- {topic}：出现 {count} 个相关活动片段。")
    else:
        lines.append("- 该时间段内没有足够集中的主题，建议扩大时间范围或检查采集数据。")
    lines.append("")
    lines.append("## 高权重窗口")
    for item in top_windows[:10]:
        lines.append(
            f"- {item.label}：{_fmt_duration(item.duration_seconds)}，交互 {item.interaction_count} 次，"
            f"键盘 {item.keyboard_events}，滚动 {item.scroll_events}。"
        )
    lines.append("")
    lines.append("## 时间线")
    lines.extend(_timeline_lines(timeline[:20]))
    lines.append("")
    lines.append("## 证据样本")
    lines.extend(_evidence_lines(evidence[:10]))
    return "\n".join(lines).strip()


def compose_topic_progress(
    topic: str,
    time_range: TimeRange,
    profile: DataProfile,
    hits: list[TopicHit],
    evidence: list[EvidenceItem],
) -> str:
    lines: list[str] = []
    lines.append(f"# {topic} 进度分析")
    lines.append("")
    lines.extend(_coverage_lines(profile))
    lines.append("")
    if not hits:
        lines.append(f"在 {time_range.label} 内没有找到和“{topic}”明显相关的活动。")
        return "\n".join(lines).strip()

    by_day: dict[str, list[TopicHit]] = defaultdict(list)
    for hit in hits:
        by_day[hit.segment.start.date().isoformat()].append(hit)

    lines.append("## 按日期进展")
    for day in sorted(by_day):
        day_hits = by_day[day]
        duration = sum(hit.segment.duration_seconds for hit in day_hits)
        labels = _compact_labels([hit.segment.label for hit in day_hits], limit=4)
        lines.append(f"- {day}：相关活动约 {_fmt_duration(duration)}，主要集中在 {labels}。")
    lines.append("")
    lines.append("## 关键活动片段")
    for hit in sorted(hits, key=lambda h: h.score, reverse=True)[:12]:
        s = hit.segment
        lines.append(
            f"- {s.start:%m-%d %H:%M}–{s.end:%H:%M} {s.label}：{_fmt_duration(s.duration_seconds)}，"
            f"类型 {s.activity_type}，得分 {hit.score:.2f}。"
        )
    lines.append("")
    lines.append("## 证据样本")
    lines.extend(_evidence_lines(evidence[:12]))
    lines.append("")
    lines.append("## 结论")
    top_types = Counter(hit.segment.activity_type for hit in hits).most_common(3)
    type_text = "、".join(f"{name} {count} 段" for name, count in top_types)
    lines.append(f"“{topic}”在该时间范围内是可追踪主题，活动主要分布在 {type_text}。")
    return "\n".join(lines).strip()


def compose_timeline(time_range: TimeRange, profile: DataProfile, timeline: list[TimelineSegment]) -> str:
    lines = [f"# {time_range.label} 时间线", ""]
    lines.extend(_coverage_lines(profile))
    lines.append("")
    lines.extend(_timeline_lines(timeline[:80]))
    return "\n".join(lines).strip()


def compose_evidence(topic: str, time_range: TimeRange, evidence: list[EvidenceItem], hits: list[TopicHit]) -> str:
    lines = [f"# “{topic}”相关依据", ""]
    if hits:
        lines.append("## 相关活动片段")
        for hit in sorted(hits, key=lambda h: h.score, reverse=True)[:10]:
            s = hit.segment
            lines.append(f"- {s.start:%m-%d %H:%M}–{s.end:%H:%M} {s.label}，{_fmt_duration(s.duration_seconds)}。")
        lines.append("")
    lines.append("## 截图/UIA 证据")
    lines.extend(_evidence_lines(evidence[:15]))
    if not evidence and not hits:
        lines.append(f"- 在 {time_range.label} 内没有找到明确证据。")
    return "\n".join(lines).strip()


def compose_trend(time_range: TimeRange, profile: DataProfile, top_windows: list[WindowActivity], timeline: list[TimelineSegment]) -> str:
    lines = [f"# {time_range.label} 活动趋势", ""]
    lines.extend(_coverage_lines(profile))
    lines.append("")
    type_durations: Counter[str] = Counter()
    for segment in timeline:
        type_durations[segment.activity_type] += int(segment.duration_seconds)
    lines.append("## 活动类型分布")
    for activity_type, seconds in type_durations.most_common(8):
        lines.append(f"- {activity_type}：约 {_fmt_duration(seconds)}")
    lines.append("")
    lines.append("## 高频窗口")
    for item in top_windows[:12]:
        lines.append(f"- {item.label}：{_fmt_duration(item.duration_seconds)}")
    lines.append("")
    lines.append("## 判断")
    if type_durations:
        primary = type_durations.most_common(1)[0][0]
        lines.append(f"该时间范围内最集中的活动类型是 {primary}。")
    else:
        lines.append("该时间范围内没有足够数据形成趋势判断。")
    return "\n".join(lines).strip()


def _coverage_lines(profile: DataProfile) -> list[str]:
    if profile.start and profile.end:
        duration = (profile.end - profile.start).total_seconds()
        return [
            f"有效采集时间：{profile.start:%Y-%m-%d %H:%M:%S}–{profile.end:%H:%M:%S}，约 {_fmt_duration(duration)}。",
            f"数据量：窗口事件 {profile.raw_events} 条，交互事件 {profile.interaction_events} 条，截图帧 {profile.frames} 张，UIA 节点 {profile.uia_nodes} 条。",
        ]
    return ["该时间范围内没有采集到有效活动数据。"]


def _timeline_lines(timeline: list[TimelineSegment]) -> list[str]:
    if not timeline:
        return ["- 没有可展示的有效时间线片段。"]
    lines: list[str] = []
    for segment in timeline:
        hints = f"；主题线索：{', '.join(segment.topic_hints)}" if segment.topic_hints else ""
        lines.append(
            f"- {segment.start:%H:%M:%S}–{segment.end:%H:%M:%S} {segment.label}："
            f"{_fmt_duration(segment.duration_seconds)}，{segment.activity_type}{hints}。"
        )
    return lines


def _evidence_lines(evidence: list[EvidenceItem]) -> list[str]:
    if not evidence:
        return ["- 暂无关键截图/UIA 证据样本。"]
    lines: list[str] = []
    for item in evidence:
        path = f"，截图：{item.screenshot_path}" if item.screenshot_path else ""
        text = f"，可见文本：{' / '.join(item.visible_text[:4])}" if item.visible_text else ""
        lines.append(f"- {item.ts:%m-%d %H:%M:%S} {item.window_title}（{item.process_name}）{path}{text}")
    return lines


def _infer_main_topics(top_windows: list[WindowActivity], timeline: list[TimelineSegment]) -> list[tuple[str, int]]:
    counter: Counter[str] = Counter()
    for segment in timeline:
        for hint in segment.topic_hints:
            counter[hint] += 1
    if counter:
        return counter.most_common(8)
    for window in top_windows:
        title = window.window_title.strip()
        if title:
            counter[title] += 1
    return counter.most_common(5)


def _compact_labels(labels: list[str], *, limit: int) -> str:
    compact: list[str] = []
    seen: set[str] = set()
    for label in labels:
        if label in seen:
            continue
        seen.add(label)
        compact.append(label)
        if len(compact) >= limit:
            break
    return "、".join(compact)


def _fmt_duration(seconds: float) -> str:
    seconds = max(0, int(round(seconds)))
    minutes, sec = divmod(seconds, 60)
    hours, minutes = divmod(minutes, 60)
    if hours:
        return f"{hours}小时{minutes}分钟"
    if minutes:
        return f"{minutes}分钟{sec}秒" if sec and minutes < 10 else f"{minutes}分钟"
    return f"{sec}秒"
