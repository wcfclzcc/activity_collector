"""报告生成器。"""

from __future__ import annotations

from collections import Counter
from datetime import datetime
from typing import Any

from .models import (
    BlogDraft,
    DailyReport,
    FocusAnalysis,
    ProjectProgressReport,
    TaskDetection,
    TaskReview,
    TimelineSegment,
    WorkSession,
)


class ReportGenerator:
    """报告生成器。"""

    def generate_daily_report(
        self,
        date: str,
        segments: list[TimelineSegment],
        focus_analysis: FocusAnalysis | None = None,
        open_tasks: list[TaskDetection] | None = None,
    ) -> DailyReport:
        """生成日报。"""
        if not segments:
            return DailyReport(date=date, summary="当天没有足够的活动数据。")

        sorted_segments = sorted(segments, key=lambda s: s.start)

        # 构建主要活动
        main_activities: list[dict[str, Any]] = []
        for seg in sorted_segments[:10]:
            main_activities.append({
                "time_range": f"{seg.start:%H:%M}-{seg.end:%H:%M}",
                "title": seg.window_title[:50],
                "description": f"{seg.activity_type}，持续 {_fmt_duration(seg.duration_seconds)}",
                "project": None,
                "evidence_ids": [],
            })

        # 时间统计
        time_stats: dict[str, float] = {}
        for seg in sorted_segments:
            time_stats[seg.activity_type] = time_stats.get(seg.activity_type, 0) + seg.duration_seconds / 60

        # 待办事项
        task_list: list[str] = []
        if open_tasks:
            for task in open_tasks:
                if not task.is_done:
                    task_list.append(task.keyword)

        # 摘要
        total_duration = sum(seg.duration_seconds for seg in sorted_segments)
        summary = f"今日活跃 {_fmt_duration(total_duration)}，涉及 {len(set(s.process_name for s in sorted_segments))} 个应用。"

        return DailyReport(
            date=date,
            summary=summary,
            main_activities=tuple(main_activities),
            open_tasks=tuple(task_list),
            time_stats=time_stats,
        )

    def generate_project_progress(
        self,
        project: str,
        time_range: str,
        segments: list[TimelineSegment],
        open_tasks: list[TaskDetection] | None = None,
    ) -> ProjectProgressReport:
        """生成项目进度报告。"""
        if not segments:
            return ProjectProgressReport(
                project=project,
                time_range=time_range,
                progress_summary=f"在 {time_range} 内没有找到与 {project} 相关的活动。",
            )

        sorted_segments = sorted(segments, key=lambda s: s.start)
        total_duration = sum(seg.duration_seconds for seg in sorted_segments)

        progress_summary = (
            f"在 {time_range} 内，{project} 相关活动共 {len(sorted_segments)} 个片段，"
            f"总计 {_fmt_duration(total_duration)}。"
        )

        completed_work: list[str] = []
        for seg in sorted_segments[:5]:
            completed_work.append(
                f"{seg.start:%m-%d %H:%M} {seg.window_title[:40]}：{_fmt_duration(seg.duration_seconds)}"
            )

        task_list: list[str] = []
        if open_tasks:
            for task in open_tasks:
                if not task.is_done:
                    task_list.append(task.keyword)

        return ProjectProgressReport(
            project=project,
            time_range=time_range,
            progress_summary=progress_summary,
            completed_work=tuple(completed_work),
            open_tasks=tuple(task_list),
        )

    def generate_blog_draft(
        self,
        session: WorkSession,
        style: str = "technical",
    ) -> BlogDraft:
        """生成技术博客草稿。"""
        title = f"工作复盘：{session.start:%Y-%m-%d %H:%M} - {session.end:%H:%M}"
        outline = [
            "背景",
            "主要工作",
            "关键发现",
            "总结",
        ]

        lines: list[str] = []
        lines.append(f"# {title}")
        lines.append("")
        lines.append("## 背景")
        lines.append(f"工作时间段：{session.start:%Y-%m-%d %H:%M} - {session.end:%H:%M}")
        lines.append("")
        lines.append("## 主要工作")
        for item in session.timeline[:15]:
            lines.append(f"- {item.get('time', '')[:16]} {item.get('action', '')}")
        lines.append("")
        lines.append("## 关键发现")
        for finding in session.key_findings:
            lines.append(f"- {finding}")
        if not session.key_findings:
            lines.append("- 暂无关键发现")
        lines.append("")
        lines.append("## 总结")
        lines.append("本次工作过程已自动记录和分析。")

        return BlogDraft(
            title=title,
            outline=tuple(outline),
            draft="\n".join(lines),
        )

    def generate_task_review(
        self,
        detections: list[TaskDetection],
    ) -> TaskReview:
        """生成待办回顾。"""
        open_tasks: list[dict[str, Any]] = []
        possibly_completed: list[str] = []
        uncertain: list[str] = []

        for det in detections:
            if det.is_done:
                possibly_completed.append(det.keyword)
            elif det.confidence >= 0.7:
                open_tasks.append({
                    "task": det.keyword,
                    "source": det.source,
                    "timestamp": det.timestamp.isoformat(),
                    "confidence": det.confidence,
                })
            else:
                uncertain.append(det.keyword)

        return TaskReview(
            open_tasks=tuple(open_tasks),
            possibly_completed=tuple(possibly_completed),
            uncertain=tuple(uncertain),
        )


def _fmt_duration(seconds: float) -> str:
    seconds = max(0, int(round(seconds)))
    minutes, sec = divmod(seconds, 60)
    hours, minutes = divmod(minutes, 60)
    if hours:
        return f"{hours}小时{minutes}分钟"
    if minutes:
        return f"{minutes}分钟"
    return f"{sec}秒"


__all__ = ["ReportGenerator"]
