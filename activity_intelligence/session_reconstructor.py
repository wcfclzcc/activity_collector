"""工作会话重建。"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from .models import TimelineSegment, WorkSession


# 连续工作段的最大中断时间（分钟）
MAX_GAP_MINUTES = 30


class SessionReconstructor:
    """工作会话重建器。"""

    def reconstruct(
        self,
        segments: list[TimelineSegment],
        query: str | None = None,
    ) -> list[WorkSession]:
        """从时间线片段重建工作会话。"""
        if not segments:
            return []

        sorted_segments = sorted(segments, key=lambda s: s.start)
        sessions = self._find_work_sessions(sorted_segments)

        result: list[WorkSession] = []
        for session_segments in sessions:
            session = self._build_session(session_segments, query)
            result.append(session)

        return result

    def _find_work_sessions(
        self,
        segments: list[TimelineSegment],
    ) -> list[list[TimelineSegment]]:
        """识别连续工作段（跳过中断）。"""
        if not segments:
            return []

        sessions: list[list[TimelineSegment]] = []
        current_session: list[TimelineSegment] = [segments[0]]

        for i in range(1, len(segments)):
            prev_end = segments[i - 1].end
            curr_start = segments[i].start
            gap = (curr_start - prev_end).total_seconds() / 60

            if gap <= MAX_GAP_MINUTES:
                current_session.append(segments[i])
            else:
                if current_session:
                    sessions.append(current_session)
                current_session = [segments[i]]

        if current_session:
            sessions.append(current_session)

        return sessions

    def _build_session(
        self,
        segments: list[TimelineSegment],
        query: str | None = None,
    ) -> WorkSession:
        """从片段列表构建单个工作会话。"""
        if not segments:
            return WorkSession(start=datetime.now(), end=datetime.now())

        start = segments[0].start
        end = segments[-1].end

        # 构建时间线
        timeline: list[dict[str, Any]] = []
        for seg in segments:
            timeline.append({
                "time": seg.start.isoformat(),
                "action": f"{seg.process_name}: {seg.window_title}",
                "duration_seconds": seg.duration_seconds,
                "activity_type": seg.activity_type,
            })

        # 推断关键发现
        key_findings = self._extract_key_findings(segments)

        return WorkSession(
            start=start,
            end=end,
            timeline=tuple(timeline),
            key_findings=tuple(key_findings),
        )

    def _extract_key_findings(self, segments: list[TimelineSegment]) -> list[str]:
        """从片段中提取关键发现。"""
        findings: list[str] = []
        # 按活动类型统计
        type_counts: dict[str, int] = {}
        for seg in segments:
            type_counts[seg.activity_type] = type_counts.get(seg.activity_type, 0) + 1
        for activity_type, count in sorted(type_counts.items(), key=lambda x: x[1], reverse=True)[:3]:
            findings.append(f"主要活动类型：{activity_type}（{count} 个片段）")
        return findings


__all__ = ["SessionReconstructor"]
