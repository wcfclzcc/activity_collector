# Data Model: 活动智能分析 Agent 系统

**Date**: 2026-06-02
**Feature**: [spec.md](spec.md)

## 现有数据模型（不修改）

### activity_collector 采集层

| 表名             | 说明                 | 关键字段                                                                |
| ---------------- | -------------------- | ----------------------------------------------------------------------- |
| raw_events       | 前台窗口事件         | id, ts_start, ts_end, process_name, window_title, hwnd, pid, rect_*    |
| frames           | 截图帧               | id, ts, event_id(FK), thumb_path, key_path, phash, is_keyframe         |
| interaction_events | 交互事件           | id, ts, event_type, action, event_id(FK), text, x, y, button, key      |
| frame_uia_runs   | UIA 分析运行         | id, frame_id(FK), ts, status, node_count                                |
| frame_uia_nodes  | UIA 控件节点         | id, run_id(FK), node_key, control_type, name, class_name, rect_*       |
| frame_regions    | 帧区域               | id, frame_id(FK), region_type, rect_*, confidence                       |

### activity_intelligence 分析层（现有模型）

| 模型             | 说明                 | 关键字段                                                                |
| ---------------- | -------------------- | ----------------------------------------------------------------------- |
| TimeRange        | 时间范围             | start, end, label                                                       |
| DataProfile      | 数据覆盖统计         | date_label, raw_events, interaction_events, frames, uia_runs, uia_nodes |
| WindowActivity   | 窗口活动聚合         | process_name, window_title, duration_seconds, keyboard_events, ...      |
| TimelineSegment  | 时间线片段           | start, end, process_name, window_title, activity_type, topic_hints      |
| EvidenceItem     | 证据项               | ts, source, summary, screenshot_path, visible_text, confidence          |
| TopicHit         | 主题命中             | topic, segment, evidence, score                                         |
| AnalysisResult   | 最终分析结果         | question, intent, time_range, answer, timeline, evidence, topic_hits    |

## 新增数据模型

### 缓存表（SQLite）

```sql
CREATE TABLE IF NOT EXISTS tool_result_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cache_key TEXT NOT NULL UNIQUE,
    tool_name TEXT NOT NULL,
    input_hash TEXT NOT NULL,
    time_range_start TEXT,
    time_range_end TEXT,
    query_conditions_json TEXT,
    result_json TEXT NOT NULL,
    source_data_version TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    expires_at TEXT,
    hit_count INTEGER NOT NULL DEFAULT 0
);
```

**字段说明**:
- `cache_key`: SHA1(tool_name + input_hash + time_range + conditions)，唯一索引
- `tool_name`: 工具名称，用于按工具类型查询/清理
- `input_hash`: SHA1(normalized_input_json)，输入参数哈希
- `time_range_start/end`: 可选时间边界，用于内容版本失效检测
- `query_conditions_json`: 额外查询参数 JSON
- `result_json`: 缓存结果 JSON
- `source_data_version`: 数据版本标记（如 MAX(ts_end)），用于失效检测
- `expires_at`: 可选 TTL 过期时间
- `hit_count`: 命中次数统计

### 新增 Python 模型（dataclass）

#### CacheEntry

```python
@dataclass(frozen=True)
class CacheEntry:
    cache_key: str
    tool_name: str
    input_hash: str
    time_range_start: datetime | None
    time_range_end: datetime | None
    query_conditions: dict[str, Any]
    result: dict[str, Any]
    source_data_version: str | None
    created_at: datetime
    updated_at: datetime
    expires_at: datetime | None
    hit_count: int
```

#### ProjectConfig

```python
@dataclass(frozen=True)
class ProjectConfig:
    name: str                    # 项目名称
    aliases: tuple[str, ...]     # 别名列表
    path_patterns: tuple[str, ...]  # 文件路径模式（如 "*/credit-report-ui/*"）
    domain_patterns: tuple[str, ...]  # 域名模式（如 "*.example.com"）
    app_patterns: tuple[str, ...]  # 应用名模式（如 "VSCode"）
```

#### TaskDetection

```python
@dataclass(frozen=True)
class TaskDetection:
    keyword: str           # 匹配的关键词
    text: str              # 原始文本
    context: str           # 上下文（前后各 20 字符）
    source: str            # 来源（window_title / keyboard / ocr）
    timestamp: datetime    # 时间戳
    is_done: bool          # 是否已完成
    confidence: float      # 置信度
```

#### FocusBlock

```python
@dataclass(frozen=True)
class FocusBlock:
    start: datetime
    end: datetime
    duration_seconds: float
    topic: str             # 主题（应用名/项目名）
    project: str | None    # 关联项目
    switch_count: int      # 块内切换次数
    is_distraction: bool   # 是否标记为分心
```

#### FocusAnalysis

```python
@dataclass(frozen=True)
class FocusAnalysis:
    total_active_minutes: float
    focus_blocks: tuple[FocusBlock, ...]
    context_switch_count: int
    top_apps: tuple[tuple[str, float], ...]  # (app_name, minutes)
    distractions: tuple[FocusBlock, ...]
```

#### WorkSession

```python
@dataclass(frozen=True)
class WorkSession:
    start: datetime
    end: datetime
    problem: str | None
    background: str | None
    timeline: tuple[dict[str, Any], ...]  # [{time, action, evidence_id}]
    key_findings: tuple[str, ...]
    solution: str | None
    remaining_issues: tuple[str, ...]
```

#### DailyReport

```python
@dataclass(frozen=True)
class DailyReport:
    date: str
    summary: str
    main_activities: tuple[dict[str, Any], ...]  # [{time_range, title, description, project, evidence_ids}]
    outputs: tuple[str, ...]
    open_tasks: tuple[str, ...]
    time_stats: dict[str, float]  # {category: minutes}
```

#### ProjectProgressReport

```python
@dataclass(frozen=True)
class ProjectProgressReport:
    project: str
    time_range: str
    progress_summary: str
    completed_work: tuple[str, ...]
    key_decisions: tuple[str, ...]
    open_tasks: tuple[str, ...]
    risks: tuple[str, ...]
```

#### BlogDraft

```python
@dataclass(frozen=True)
class BlogDraft:
    title: str
    outline: tuple[str, ...]
    draft: str
    evidence_ids: tuple[str, ...]
```

#### TaskReview

```python
@dataclass(frozen=True)
class TaskReview:
    open_tasks: tuple[dict[str, Any], ...]  # [{task, source, timestamp, confidence}]
    possibly_completed: tuple[str, ...]
    uncertain: tuple[str, ...]
```

## 实体关系

```text
raw_events 1──N frames
raw_events 1──N interaction_events
frames 1──1 frame_uia_runs
frame_uia_runs 1──N frame_uia_nodes
frames 1──N frame_regions

tool_result_cache (独立，通过 cache_key 关联工具调用)
ProjectConfig (配置文件，不存数据库)
```

## 验证规则

- `cache_key` 必须唯一（UNIQUE 约束）
- `tool_name` 必须是已注册工具名
- `input_hash` 必须是 SHA1 哈希（40 字符十六进制）
- 时间字段必须是 ISO 8601 格式
- `confidence` 必须在 0.0-1.0 范围内
- `hit_count` 必须 >= 0
