"""中文待办事项检测。"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any

from .models import TaskDetection


# 待办指示词
TODO_KEYWORDS: frozenset[str] = frozenset({
    "待确认", "待处理", "待跟进", "待优化", "待修改", "待完善", "待补充",
    "待验证", "待测试", "待部署", "待审核", "待回复", "待整理",
    "明天处理", "明天做", "回头再看", "回头处理", "后面再", "后面优化",
    "下次处理", "等会儿", "稍后处理", "有空再",
    "还没做", "还没改", "还没写", "还没处理", "没做完", "没搞定",
    "未完成", "未处理", "未验证",
    "需要补充", "需要修改", "需要优化", "需要处理", "需要确认", "需要验证",
    "要改一下", "要处理一下", "要补充",
    "TODO", "FIXME", "HACK", "XXX",
    "记得", "别忘了", "注意一下", "看一下",
})

# 完成指示词
DONE_KEYWORDS: frozenset[str] = frozenset({
    "已完成", "已处理", "已确认", "已修复", "已解决", "已验证", "已部署",
    "已审核", "已搞定", "已修改", "已补充", "已优化", "已测试",
    "搞定了", "做完了", "处理好了", "改好了", "弄好了",
    "done", "fixed", "resolved", "completed",
})


class TaskDetector:
    """待办事项检测器。"""

    def __init__(self) -> None:
        self._todo_set = TODO_KEYWORDS
        self._done_set = DONE_KEYWORDS
        self._all_indicators = self._todo_set | self._done_set

    def scan_text(
        self,
        text: str,
        source: str = "unknown",
        timestamp: datetime | None = None,
    ) -> list[TaskDetection]:
        """扫描文本返回待办检测结果列表。"""
        if not text or len(text) < 2:
            return []
        results: list[TaskDetection] = []
        text_lower = text.lower()
        # 快速检查：是否有任何关键词
        if not any(kw in text_lower for kw in self._all_indicators):
            return []
        ts = timestamp or datetime.now()
        for kw in self._todo_set:
            idx = text_lower.find(kw.lower())
            if idx >= 0:
                context = text[max(0, idx - 20) : idx + len(kw) + 20]
                is_done = self._check_done_nearby(text_lower, idx)
                confidence = 0.9 if not is_done else 0.3
                results.append(
                    TaskDetection(
                        keyword=kw,
                        text=text,
                        context=context,
                        source=source,
                        timestamp=ts,
                        is_done=is_done,
                        confidence=confidence,
                    )
                )
        return results

    def _check_done_nearby(self, text: str, pos: int) -> bool:
        """检查匹配位置附近是否有完成指示词。"""
        window = text[max(0, pos - 30) : pos + 30]
        return any(kw in window for kw in self._done_set)

    def scan_window_titles(
        self,
        window_titles: list[tuple[str, datetime]],
    ) -> list[TaskDetection]:
        """批量扫描窗口标题。"""
        results: list[TaskDetection] = []
        for title, ts in window_titles:
            results.extend(self.scan_text(title, source="window_title", timestamp=ts))
        return results

    def scan_keyboard_texts(
        self,
        text_blocks: list[tuple[str, datetime]],
    ) -> list[TaskDetection]:
        """扫描键盘输入文本块。"""
        results: list[TaskDetection] = []
        for text, ts in text_blocks:
            results.extend(self.scan_text(text, source="keyboard", timestamp=ts))
        return results


__all__ = ["TaskDetector", "TODO_KEYWORDS", "DONE_KEYWORDS"]
