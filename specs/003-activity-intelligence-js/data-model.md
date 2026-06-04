# Data Model: Activity Intelligence TypeScript 重写

**Date**: 2026-06-02
**Feature**: 003-activity-intelligence-js

## 概述

本模块需要访问两类数据：
1. **现有数据**: activity_collector 采集的原始事件、截图、窗口等数据（只读）
2. **新增数据**: 对话历史、缓存等（读写）

## 现有数据表（只读访问）

### events（原始事件）

```sql
-- activity_collector 采集的原始事件
CREATE TABLE events (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,              -- ISO 8601 时间戳
  event_type TEXT NOT NULL,      -- 事件类型：window/keyboard/mouse/screenshot/browser/dev
  app_name TEXT,                 -- 应用名称
  window_title TEXT,             -- 窗口标题
  url TEXT,                      -- 浏览器 URL
  file_path TEXT,                -- 文件路径
  process_name TEXT,             -- 进程名
  extra_json TEXT                -- 扩展 JSON 数据
);
```

### frames（截图帧）

```sql
-- 截图记录
CREATE TABLE frames (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,              -- 时间戳
  app_name TEXT,                 -- 应用名称
  window_title TEXT,             -- 窗口标题
  thumb_path TEXT,               -- 缩略图路径
  key_path TEXT,                 -- 关键帧路径
  phash TEXT,                    -- 感知哈希（用于去重）
  diff_score REAL,               -- 差异分数
  ocr_status TEXT,               -- OCR 状态：pending/done/failed
  ocr_text TEXT                  -- OCR 提取的文本
);
```

### interactions（交互事件）

```sql
-- 键盘、鼠标交互事件
CREATE TABLE interactions (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,
  event_type TEXT NOT NULL,      -- keyboard/mouse
  app_name TEXT,
  window_title TEXT,
  summary TEXT,                  -- 交互摘要
  text_content TEXT,             -- 键盘输入文本
  extra_json TEXT
);
```

### browser_events（浏览器事件）

```sql
-- 浏览器访问记录
CREATE TABLE browser_events (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,
  url TEXT,
  title TEXT,
  domain TEXT,
  tab_action TEXT,               -- navigate/switch/close
  process_name TEXT
);
```

### dev_events（开发事件）

```sql`
-- 开发工具事件
CREATE TABLE dev_events (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,
  event_type TEXT,               -- file_change/git/terminal
  file_path TEXT,
  repo_path TEXT,
  branch TEXT,
  command TEXT,
  process_name TEXT
);
```

## 新增数据表（读写）

### conversations（对话）

```sql
-- 用户对话记录
CREATE TABLE conversations (
  id TEXT PRIMARY KEY,           -- UUID
  question TEXT NOT NULL,        -- 用户问题
  answer TEXT,                   -- 最终答案
  intent TEXT,                   -- 意图识别结果
  time_range_start TEXT,         -- 查询时间范围开始
  time_range_end TEXT,           -- 查询时间范围结束
  tool_calls_count INTEGER,      -- 工具调用次数
  status TEXT DEFAULT 'pending', -- pending/completed/failed
  created_at TEXT NOT NULL,      -- 创建时间
  updated_at TEXT                -- 更新时间
);
```

### messages（消息）

```sql
-- 对话中的消息（思考步骤）
CREATE TABLE messages (
  id TEXT PRIMARY KEY,           -- UUID
  conversation_id TEXT NOT NULL, -- 关联的对话 ID
  role TEXT NOT NULL,            -- user/assistant/tool
  type TEXT NOT NULL,            -- thinking/tool_call/tool_result/answer
  content TEXT NOT NULL,         -- 消息内容（Markdown 或 JSON）
  tool_name TEXT,                -- 工具名称（如果是工具调用）
  tool_input TEXT,               -- 工具输入（JSON）
  tool_output TEXT,              -- 工具输出（JSON）
  created_at TEXT NOT NULL,      -- 创建时间
  FOREIGN KEY (conversation_id) REFERENCES conversations(id)
);
```

### analysis_cache（分析缓存）

```sql
-- 工具结果缓存
CREATE TABLE analysis_cache (
  id INTEGER PRIMARY KEY,
  cache_key TEXT UNIQUE NOT NULL, -- 缓存键（工具名+参数哈希）
  cache_type TEXT NOT NULL,       -- 缓存类型：ocr/timeline/report 等
  input_hash TEXT,                -- 输入参数哈希
  time_range_start TEXT,          -- 时间范围开始
  time_range_end TEXT,            -- 时间范围结束
  query_conditions TEXT,          -- 查询条件（JSON）
  result TEXT NOT NULL,           -- 缓存结果（JSON）
  created_at TEXT NOT NULL,       -- 创建时间
  version TEXT DEFAULT '1.0'      -- 版本号
);
```

## TypeScript 类型定义

### 活动相关类型

```typescript
// types/activity.ts

export interface TimeRange {
  start: Date;
  end: Date;
  label: string;
}

export interface ActivityEvent {
  id: number;
  ts: Date;
  eventType: string;
  appName: string | null;
  windowTitle: string | null;
  url: string | null;
  filePath: string | null;
  processName: string | null;
  extraJson: Record<string, unknown> | null;
}

export interface Frame {
  id: number;
  ts: Date;
  appName: string | null;
  windowTitle: string | null;
  thumbPath: string | null;
  keyPath: string | null;
  phash: string | null;
  diffScore: number | null;
  ocrStatus: string | null;
  ocrText: string | null;
}

export interface TimelineSegment {
  start: Date;
  end: Date;
  durationSeconds: number;
  processName: string;
  windowTitle: string;
  activityType: string;
  topicHints: string[];
  eventCount: number;
}

export interface DataProfile {
  dateLabel: string;
  start: Date | null;
  end: Date | null;
  rawEvents: number;
  interactionEvents: number;
  frames: number;
}
```

### 对话相关类型

```typescript
// types/conversation.ts

export interface Conversation {
  id: string;
  question: string;
  answer: string | null;
  intent: string | null;
  timeRangeStart: string | null;
  timeRangeEnd: string | null;
  toolCallsCount: number;
  status: 'pending' | 'completed' | 'failed';
  createdAt: Date;
  updatedAt: Date | null;
}

export interface Message {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'tool';
  type: 'thinking' | 'tool_call' | 'tool_result' | 'answer';
  content: string;
  toolName: string | null;
  toolInput: Record<string, unknown> | null;
  toolOutput: Record<string, unknown> | null;
  createdAt: Date;
}
```

### 工具相关类型

```typescript
// types/tools.ts

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, ParameterDefinition>;
    required: string[];
  };
}

export interface ParameterDefinition {
  type: string;
  description?: string;
  default?: unknown;
  enum?: string[];
  items?: { type: string };
}

export interface ToolResult {
  success: boolean;
  data: Record<string, unknown>;
  error?: string;
}

export interface ToolContext {
  dbPath: string;
  captureRoot: string;
  now?: Date;
  ranges: Map<string, TimeRange>;
  profiles: Map<string, DataProfile>;
  timelines: Map<string, TimelineSegment[]>;
}
```

## 关系图

```
┌─────────────────┐       ┌─────────────────┐
│  conversations  │──────<│    messages      │
└─────────────────┘       └─────────────────┘
        │
        │ (查询时间范围)
        ▼
┌─────────────────┐       ┌─────────────────┐
│     events      │       │     frames      │
└─────────────────┘       └─────────────────┘
        │                         │
        │                         │ (OCR)
        ▼                         ▼
┌─────────────────┐       ┌─────────────────┐
│  interactions   │       │ analysis_cache  │
└─────────────────┘       └─────────────────┘
```
