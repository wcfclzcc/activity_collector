# Research: Activity Intelligence TypeScript 重写

**Date**: 2026-06-02
**Feature**: 003-activity-intelligence-js

## Research Tasks

### 1. SQLite 在 Node.js 中的最佳实践

**Decision**: 使用 better-sqlite3 + Drizzle ORM

**Rationale**:
- better-sqlite3 是同步的 SQLite 驱动，性能优秀，API 简洁
- Drizzle ORM 提供类型安全的 schema 定义和查询构建器
- 与 chatbot/ 使用的 Drizzle ORM 一致，保持技术栈统一

**Alternatives considered**:
- `sql.js`: 纯 JS 实现，性能较差
- `sqlite3`: 异步 API，复杂度更高
- `knex.js`: 查询构建器，但不如 Drizzle 类型安全

**References**:
- chatbot/ 已使用 Drizzle ORM + postgres，可参考其 schema 定义模式
- better-sqlite3 文档: https://github.com/WiseLibs/better-sqlite3

---

### 2. AI SDK 集成方式

**Decision**: 使用 Vercel AI SDK 6，复用 chatbot/ 的 AI Gateway 配置

**Rationale**:
- AI SDK 提供统一的 LLM 调用接口，支持流式输出
- 内置工具调用（tool calling）支持，适合 Agent 场景
- 与 Next.js 深度集成，API Route 可直接返回流式响应

**Alternatives considered**:
- 直接调用 OpenAI API：需要手动处理流式和工具调用
- LangChain.js：过于庞大，不如 AI SDK 轻量

**References**:
- AI SDK 文档: https://ai-sdk.dev/docs
- chatbot/ 的 `app/(chat)/api/chat/` 路由实现

---

### 3. Tesseract.js OCR 集成

**Decision**: 使用 tesseract.js 5.x，支持中文识别

**Rationale**:
- 纯 JS 实现，无需安装系统依赖
- 支持中文（chi_sim）语言包
- 可在 Node.js 和浏览器中运行

**Alternatives considered**:
- 调用 Python pytesseract：需要 Python 环境，违背纯 JS 目标
- 云 OCR API：需要网络和 API Key，增加复杂度

**References**:
- tesseract.js 文档: https://github.com/naptha/tesseract.js

---

### 4. 流式输出实现方案

**Decision**: 使用 Server-Sent Events (SSE) + AI SDK streamText

**Rationale**:
- SSE 是 HTTP 标准，浏览器原生支持
- AI SDK 的 `streamText` 函数可直接返回流式响应
- 与 chatbot/ 的实现方式一致

**Alternatives considered**:
- WebSocket：双向通信，但本场景只需服务端推送
- HTTP/2 Server Push：浏览器支持不一致

**References**:
- Next.js API Route 流式响应文档
- chatbot/ 的 `app/(chat)/api/chat/[id]/stream/route.ts`

---

### 5. 项目结构参考

**Decision**: 参考 chatbot/ 的 App Router 结构

**Rationale**:
- chatbot/ 是成熟的 Next.js AI 聊天应用模板
- 已解决路由、组件、状态管理等问题
- 可复用 UI 组件和布局模式

**Key patterns to reuse**:
- `(chat)` 路由组：分离聊天页面和历史页面
- `ai-elements/` 组件：Reasoning、Tool、CodeBlock 等
- `components/ui/`：基础 UI 组件
- Sidebar 布局：历史记录侧边栏

---

### 6. 中文时间解析器实现

**Decision**: 基于正则表达式实现，参考 Python 版本的 time_parser.py

**Rationale**:
- Python 版本已验证可行性，支持"今天"、"昨天"、"5-18到5-21"等表达
- 正则表达式在 JS 中语法一致，可直接移植逻辑
- 无需额外依赖

**Supported expressions**:
- 相对时间：今天、昨天、前天、本周、上周
- 最近 N 天：最近7天、最近3天
- 日期范围：5-18到5-21、2026-05-18至2026-05-21
- 单个日期：5月18日、2026-05-18

---

### 7. 缓存策略

**Decision**: 使用 SQLite 表存储缓存，与 Python 版本一致

**Rationale**:
- 复用现有数据库，无需额外存储
- 缓存键基于工具名+参数哈希，支持失效和重新生成
- 与 activity_collector 的缓存表结构兼容

**Cache table schema**:
```sql
CREATE TABLE analysis_cache (
  id INTEGER PRIMARY KEY,
  cache_key TEXT UNIQUE,
  cache_type TEXT,
  input_hash TEXT,
  time_range_start TEXT,
  time_range_end TEXT,
  query_conditions TEXT,
  result TEXT,
  created_at TEXT,
  version TEXT
);
```
