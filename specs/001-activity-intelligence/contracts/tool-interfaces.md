# Tool Interface Contracts: 活动智能分析 Agent 系统

**Date**: 2026-06-02
**Feature**: [spec.md](../spec.md)

本文件定义 activity_intelligence 包中所有工具的接口契约。工具通过 `ActivityTools.call(name, arguments)` 调用，返回 `dict[str, Any]`。

## 现有工具（6 个，不修改接口）

### resolve_time_range

**输入**:
```json
{
  "question": "string (用户问题，用于提取时间表达式)",
  "default_recent_days": "int (默认 7)"
}
```

**输出**:
```json
{
  "range_id": "string (时间范围标识符)",
  "label": "string (如 '今天', '2026-06-01')",
  "start": "string (ISO 8601)",
  "end": "string (ISO 8601)",
  "profile": { "raw_events": "int", "interaction_events": "int", "frames": "int", ... }
}
```

### get_activity_profile

**输入**: `{ "range_id": "string" }`

**输出**: `{ "date_label": "string", "start": "string|null", "end": "string|null", "raw_events": "int", ... }`

### get_top_windows

**输入**: `{ "range_id": "string", "limit": "int (默认 20)" }`

**输出**: `[{ "process_name": "string", "window_title": "string", "duration_seconds": "float", "event_count": "int", "keyboard_events": "int", "mouse_events": "int", ... }]`

### get_timeline

**输入**: `{ "range_id": "string", "limit": "int (默认 80)", "min_duration_seconds": "int (默认 10)", "keywords": ["string"] }`

**输出**: `[{ "id": "string", "start": "string", "end": "string", "duration_seconds": "float", "process_name": "string", "window_title": "string", "activity_type": "string", "topic_hints": ["string"], ... }]`

### search_topic

**输入**: `{ "range_id": "string", "topic": "string", "limit": "int (默认 80)" }`

**输出**: `[{ "topic": "string", "segment": {...}, "evidence": [{...}], "score": "float" }]`

### get_evidence

**输入**: `{ "timeline_id": "string", "max_items": "int (默认 12)" }`

**输出**: `[{ "ts": "string", "source": "string", "summary": "string", "screenshot_path": "string|null", "visible_text": ["string"], "confidence": "float" }]`

---

## 新增检索类工具

### getBrowserContext

**输入**:
```json
{
  "range_id": "string",
  "query": "string (可选，关键词过滤)",
  "domains": ["string (可选，域名过滤)"],
  "limit": "int (默认 50)"
}
```

**输出**:
```json
[{
  "timestamp": "string (ISO 8601)",
  "window_title": "string",
  "url": "string (从窗口标题推断)",
  "domain": "string",
  "process_name": "string",
  "duration_seconds": "float"
}]
```

**说明**: 从 raw_events 中筛选浏览器进程（Chrome、Edge、Firefox 等）的窗口事件，从窗口标题中提取 URL 和页面标题。

### getDevContext

**输入**:
```json
{
  "range_id": "string",
  "query": "string (可选，关键词过滤)",
  "apps": ["string (可选，应用过滤，如 VSCode, WindowsTerminal)"],
  "limit": "int (默认 50)"
}
```

**输出**:
```json
[{
  "timestamp": "string",
  "process_name": "string",
  "window_title": "string",
  "file_path": "string (从窗口标题推断)",
  "repo": "string (从窗口标题推断)",
  "duration_seconds": "float",
  "interaction_summary": {
    "keyboard_events": "int",
    "mouse_events": "int"
  }
}]
```

**说明**: 从 raw_events 中筛选开发工具进程（VSCode、PyCharm、Terminal 等），从窗口标题提取文件路径和仓库信息。

---

## 新增处理类工具

### ocrScreenshots

**输入**:
```json
{
  "screenshot_ids": ["string"],
  "max_count": "int (默认 30)",
  "force_refresh": "bool (默认 false)"
}
```

**输出**:
```json
[{
  "screenshot_id": "string",
  "text": "string",
  "confidence": "float",
  "cached": "bool"
}]
```

**说明**: 对指定截图做 OCR。先检查缓存，命中则返回缓存结果。使用 PaddleOCR 引擎。

### deduplicateScreenshots

**输入**:
```json
{
  "range_id": "string",
  "similarity_threshold": "int (默认 6, pHash 差异阈值)"
}
```

**输出**:
```json
{
  "kept_ids": ["string"],
  "removed_ids": ["string"],
  "total_before": "int",
  "total_after": "int"
}
```

**说明**: 基于现有 frames 表的 phash 字段进行去重，复用现有 ImageHash 比较逻辑。

### clusterTimeline

**输入**:
```json
{
  "range_id": "string",
  "purpose": "string (daily_report | project_progress | blog_material | task_detection | time_review)",
  "query": "string (可选)",
  "min_segment_minutes": "int (可选)",
  "max_segment_minutes": "int (可选)"
}
```

**输出**:
```json
[{
  "id": "string",
  "start": "string",
  "end": "string",
  "duration_minutes": "float",
  "app_names": ["string"],
  "window_titles": ["string"],
  "inferred_topic": "string",
  "inferred_project": "string|null",
  "activity_type": "string",
  "confidence": "float",
  "evidence_ids": ["string"]
}]
```

**说明**: 在基础时间线上按 purpose 使用不同聚合策略。

### extractTextContext

**输入**:
```json
{
  "range_id": "string",
  "sources": ["string (ocr | keyboard | window_title | url | browser_title | terminal | file_path)"],
  "query": "string (可选)",
  "limit": "int (默认 100)"
}
```

**输出**:
```json
[{
  "source": "string",
  "timestamp": "string",
  "text": "string",
  "related_event_id": "string|null",
  "related_screenshot_id": "string|null"
}]
```

---

## 新增分析类工具

### identifyProject

**输入**:
```json
{
  "segment_ids": ["string (可选)"],
  "range_id": "string (可选)",
  "hints": ["string (可选，用户提示)"]
}
```

**输出**:
```json
[{
  "segment_id": "string",
  "project_name": "string|null",
  "confidence": "float",
  "reasons": ["string"]
}]
```

**说明**: 按优先级匹配：用户别名 > 文件路径/Git repo > 窗口标题/URL > 应用名。

### detectOpenTasks

**输入**:
```json
{
  "range_id": "string",
  "project": "string (可选)",
  "sources": ["string (window_title | keyboard | ocr)"]
}
```

**输出**:
```json
[{
  "task": "string",
  "project": "string|null",
  "source": "string",
  "timestamp": "string",
  "is_done": "bool",
  "confidence": "float",
  "context": "string"
}]
```

### analyzeFocusTime

**输入**:
```json
{
  "range_id": "string",
  "group_by": "string (app | project | domain | activity_type)"
}
```

**输出**:
```json
{
  "total_active_minutes": "float",
  "focus_blocks": [{
    "start": "string",
    "end": "string",
    "duration_minutes": "float",
    "topic": "string",
    "project": "string|null",
    "switch_count": "int",
    "is_distraction": "bool"
  }],
  "context_switch_count": "int",
  "top_apps": [{ "app_name": "string", "minutes": "float" }],
  "distractions": [{ "start": "string", "end": "string", "reason": "string" }]
}
```

### reconstructWorkSession

**输入**:
```json
{
  "range_id": "string",
  "query": "string (可选，主题关键词)",
  "include_browser": "bool (默认 true)",
  "include_code": "bool (默认 true)",
  "include_terminal": "bool (默认 true)",
  "include_screenshots": "bool (默认 true)"
}
```

**输出**:
```json
{
  "problem": "string|null",
  "background": "string|null",
  "timeline": [{ "time": "string", "action": "string", "evidence_id": "string|null" }],
  "key_findings": ["string"],
  "solution": "string|null",
  "remaining_issues": ["string"]
}
```

---

## 新增生成类工具

### generateDailyReport

**输入**:
```json
{
  "range_id": "string",
  "style": "string (brief | detailed | work_report | personal_review, 默认 detailed)",
  "include_evidence": "bool (默认 true)",
  "include_open_tasks": "bool (默认 true)",
  "include_time_stats": "bool (默认 true)"
}
```

**输出**:
```json
{
  "date": "string",
  "summary": "string (Markdown)",
  "main_activities": [{ "time_range": "string", "title": "string", "description": "string", "project": "string|null", "evidence_ids": ["string"] }],
  "outputs": ["string"],
  "open_tasks": ["string"],
  "time_stats": { "category": "float (minutes)" }
}
```

### generateProjectProgress

**输入**:
```json
{
  "project": "string",
  "range_id": "string",
  "include_evidence": "bool (默认 true)",
  "include_open_tasks": "bool (默认 true)"
}
```

**输出**:
```json
{
  "project": "string",
  "time_range": "string",
  "progress_summary": "string (Markdown)",
  "completed_work": ["string"],
  "key_decisions": ["string"],
  "open_tasks": ["string"],
  "risks": ["string"]
}
```

### generateBlogDraft

**输入**:
```json
{
  "range_id": "string",
  "topic": "string (可选)",
  "style": "string (technical | tutorial | debugging_note | experience_summary, 默认 technical)"
}
```

**输出**:
```json
{
  "title": "string",
  "outline": ["string"],
  "draft": "string (Markdown)",
  "evidence_ids": ["string"]
}
```

### generateTaskReview

**输入**:
```json
{
  "range_id": "string",
  "project": "string (可选)"
}
```

**输出**:
```json
{
  "open_tasks": [{ "task": "string", "source": "string", "timestamp": "string", "confidence": "float" }],
  "possibly_completed": ["string"],
  "uncertain": ["string"]
}
```

---

## 工具调用规则

1. **从粗到细**: 先调用 resolve_time_range → get_activity_profile → get_timeline，再按需调用处理/分析工具
2. **优先轻量数据**: 不默认全量 OCR，不默认读取所有键盘输入
3. **成本控制**: 每个工具都有 limit 参数，防止一次处理过多数据
4. **可追溯**: 输出结论必须关联 evidence_ids
5. **降级处理**: 单个工具失败不影响其他工具，返回部分结果
