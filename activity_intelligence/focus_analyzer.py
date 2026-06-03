"""专注时间分析。"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from .models import FocusAnalysis, FocusBlock, TimelineSegment


# 分心应用关键词
DISTRACTION_APPS: frozenset[str] = frozenset({
    "微信", "WeChat", "QQ", "微博", "weibo", "抖音", "douyin",
    "bilibili", "B站", "微博", "小红书", "淘宝", "京东",
    "Twitter", "Facebook", "Instagram", "Reddit", "YouTube",
    "TikTok", "Steam",
})

# 分心判定阈值
RAPID_SWITCH_THRESHOLD = 3  # 快速切换次数
RAPID_SWITCH_WINDOW_SECONDS = 300  # 快速切换时间窗口（5分钟）
DISTRACTION_DURATION_SECONDS = 1800  # 分心应用停留时长阈值（30分钟）


class FocusAnalyzer:
    """专注时间分析器。"""

    def analyze(self, segments: list[TimelineSegment]) -> FocusAnalysis:
        """基于时间线片段分析专注时间。"""
        if not segments:
            return FocusAnalysis(
                total_active_minutes=0,
                focus_blocks=(),
                context_switch_count=0,
                top_apps=(),
                distractions=(),
            )

        # 按时间排序
        sorted_segments = sorted(segments, key=lambda s: s.start)

        # 构建专注块
        focus_blocks = self._build_focus_blocks(sorted_segments)

        # 统计应用时间
        app_durations: dict[str, float] = {}
        for seg in sorted_segments:
            app_durations[seg.process_name] = app_durations.get(seg.process_name, 0) + seg.duration_seconds

        top_apps = tuple(
            sorted(app_durations.items(), key=lambda x: x[1], reverse=True)[:10]
        )

        # 计算上下文切换次数
        switch_count = 0
        for i in range(1, len(sorted_segments)):
            if sorted_segments[i].process_name != sorted_segments[i - 1].process_name:
                switch_count += 1

        # 检测分心
        distractions = self._detect_distractions(sorted_segments, focus_blocks)

        total_active = sum(seg.duration_seconds for seg in sorted_segments) / 60

        return FocusAnalysis(
            total_active_minutes=total_active,
            focus_blocks=tuple(focus_blocks),
            context_switch_count=switch_count,
            top_apps=top_apps,
            distractions=tuple(distractions),
        )

    def _build_focus_blocks(self, segments: list[TimelineSegment]) -> list[FocusBlock]:
        """构建专注时间块。"""
        if not segments:
            return []

        blocks: list[FocusBlock] = []
        current_app = segments[0].process_name
        block_start = segments[0].start
        block_end = segments[0].end
        switch_count = 0

        for i in range(1, len(segments)):
            seg = segments[i]
            if seg.process_name == current_app:
                block_end = seg.end
            else:
                duration = (block_end - block_start).total_seconds()
                blocks.append(
                    FocusBlock(
                        start=block_start,
                        end=block_end,
                        duration_seconds=duration,
                        topic=current_app,
                        switch_count=switch_count,
                    )
                )
                current_app = seg.process_name
                block_start = seg.start
                block_end = seg.end
                switch_count = 0

        # 最后一个块
        duration = (block_end - block_start).total_seconds()
        blocks.append(
            FocusBlock(
                start=block_start,
                end=block_end,
                duration_seconds=duration,
                topic=current_app,
                switch_count=switch_count,
            )
        )

        return blocks

    def _detect_distractions(
        self,
        segments: list[TimelineSegment],
        focus_blocks: list[FocusBlock],
    ) -> list[FocusBlock]:
        """检测分心时段。"""
        distractions: list[FocusBlock] = []

        # 检测长时间停留在分心应用
        for block in focus_blocks:
            if block.duration_seconds >= DISTRACTION_DURATION_SECONDS:
                if any(app.lower() in block.topic.lower() for app in DISTRACTION_APPS):
                    distractions.append(
                        FocusBlock(
                            start=block.start,
                            end=block.end,
                            duration_seconds=block.duration_seconds,
                            topic=block.topic,
                            is_distraction=True,
                        )
                    )

        # 检测快速切换
        for i in range(len(segments) - RAPID_SWITCH_THRESHOLD):
            window_end_idx = min(i + RAPID_SWITCH_THRESHOLD + 5, len(segments))
            window = segments[i:window_end_idx]
            if len(window) < RAPID_SWITCH_THRESHOLD + 1:
                continue
            apps_in_window = set()
            for seg in window:
                apps_in_window.add(seg.process_name)
            if len(apps_in_window) >= RAPID_SWITCH_THRESHOLD:
                time_span = (window[-1].end - window[0].start).total_seconds()
                if time_span <= RAPID_SWITCH_WINDOW_SECONDS:
                    distractions.append(
                        FocusBlock(
                            start=window[0].start,
                            end=window[-1].end,
                            duration_seconds=time_span,
                            topic=f"快速切换（{len(apps_in_window)} 个应用）",
                            is_distraction=True,
                        )
                    )

        return distractions


__all__ = ["FocusAnalyzer"]
