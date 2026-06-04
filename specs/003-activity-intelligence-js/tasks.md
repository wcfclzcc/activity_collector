# Tasks: Activity Intelligence TypeScript 重写

**Input**: Design documents from `/specs/003-activity-intelligence-js/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md

**Organization**: Tasks are grouped by user story to enable independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

---

## Phase 1: Setup (项目初始化)

**Purpose**: 创建项目结构和基础配置

- [x] T001 创建 activity-intelligence/ 目录结构和 package.json
- [x] T002 初始化 Next.js 16 项目配置（next.config.ts, tsconfig.json, .env.example）
- [x] T003 [P] 配置 Biome 代码检查工具（biome.jsonc）
- [x] T004 [P] 配置 Tailwind CSS 4（postcss.config.ts, tailwind.config.ts）
- [x] T005 [P] 配置 Drizzle ORM（drizzle.config.ts）
- [x] T006 复制 chatbot/ 的基础 UI 组件到 components/ui/

---

## Phase 2: Foundational (核心基础设施)

**Purpose**: 所有用户故事的前置依赖

**⚠️ CRITICAL**: 用户故事实现前必须完成此阶段

### TypeScript 类型定义

- [x] T007 [P] 创建活动相关类型定义在 types/activity.ts
- [x] T008 [P] 创建对话相关类型定义在 types/conversation.ts
- [x] T009 [P] 创建工具相关类型定义在 types/tools.ts

### 数据库层

- [x] T010 定义 Drizzle schema（conversations, messages, analysis_cache 表）在 lib/db/schema.ts
- [x] T011 创建数据库迁移脚本在 lib/db/migrate.ts
- [x] T012 实现数据库查询函数在 lib/db/queries.ts

### SQLite 数据访问层

- [x] T013 实现 SQLite 只读访问层在 lib/repository.ts（查询 events, frames, interactions 等表）
- [x] T014 实现中文时间解析器在 lib/time-parser.ts（支持"今天"、"5-18到5-21"等表达）
- [x] T015 实现缓存管理器在 lib/cache.ts

### AI 配置

- [x] T016 配置 AI SDK 模型定义在 lib/ai/models.ts（复用 chatbot/ 的 AI Gateway）
- [x] T017 创建 Agent 系统提示词在 lib/ai/prompts.ts

---

## Phase 3: User Story 1 - 网页端自然语言提问 (Priority: P1) 🎯 MVP

**Goal**: 用户在网页输入问题，实时显示 Agent 思考过程和格式化结果

**Independent Test**: 在网页输入"生成今天的日报"，观察是否显示思考步骤和格式化结果

### 工具层实现（TypeScript 重写）

- [x] T018 [P] [US1] 实现工具注册和调度在 lib/tools/index.ts
- [x] T019 [P] [US1] 实现 resolveTimeRange 工具在 lib/tools/resolve-time-range.ts
- [x] T020 [P] [US1] 实现 getActivityProfile 工具在 lib/tools/get-activity-profile.ts
- [x] T021 [P] [US1] 实现 getTopWindows 工具在 lib/tools/get-top-windows.ts
- [x] T022 [P] [US1] 实现 getTimeline 工具在 lib/tools/get-timeline.ts
- [x] T023 [P] [US1] 实现 searchTopic 工具在 lib/tools/search-topic.ts
- [x] T024 [P] [US1] 实现 getEvidence 工具在 lib/tools/get-evidence.ts
- [x] T025 [P] [US1] 实现 getBrowserContext 工具在 lib/tools/get-browser-context.ts
- [x] T026 [P] [US1] 实现 getDevContext 工具在 lib/tools/get-dev-context.ts

### Agent 调度层

- [x] T027 实现 Agent 调度逻辑在 lib/ai/agent.ts（使用 AI SDK streamText + 工具调用）

### API 路由

- [x] T028 实现 Chat API（SSE 流式响应）在 app/(chat)/api/chat/route.ts

### 前端组件

- [x] T029 [P] [US1] 从 chatbot/ 复制 ai-elements/ 组件（reasoning.tsx, tool.tsx, code-block.tsx, shimmer.tsx）
- [x] T030 [P] [US1] 实现消息列表组件在 components/chat/messages.tsx
- [x] T031 [P] [US1] 实现思考过程展示组件在 components/chat/message-reasoning.tsx
- [x] T032 [P] [US1] 实现工具调用展示组件在 components/chat/tool-call.tsx
- [x] T033 [US1] 实现多模态输入组件在 components/chat/multimodal-input.tsx
- [x] T034 [US1] 实现主聊天页面在 app/(chat)/page.tsx
- [x] T035 [US1] 实现聊天布局在 app/(chat)/layout.tsx
- [x] T036 [US1] 实现根布局在 app/layout.tsx（复用 chatbot/ 的 ThemeProvider）

**Checkpoint**: 用户可以在网页输入问题，看到 Agent 思考过程和格式化结果

---

## Phase 4: User Story 2 - 流式输出体验 (Priority: P2)

**Goal**: Agent 思考过程逐步流式出现，减少等待焦虑

**Independent Test**: 观察页面是否逐步更新内容（而非长时间空白后突然显示全部）

### 流式渲染优化

- [x] T037 [US2] 实现流式 Markdown 渲染（使用 streamdown 库）在 components/chat/streaming-markdown.tsx
- [x] T038 [US2] 实现自动滚动到最新内容在 components/chat/messages.tsx
- [x] T039 [US2] 实现加载状态指示器（Shimmer 效果）在 components/chat/loading-indicator.tsx
- [x] T040 [US2] 实现错误处理和友好提示在 components/chat/error-boundary.tsx

**Checkpoint**: 思考过程逐步流式显示，自动滚动，有加载状态

---

## Phase 5: User Story 3 - 历史对话查看 (Priority: P3)

**Goal**: 用户可以查看之前的对话历史

**Independent Test**: 创建多个对话后，打开历史记录页面查看列表

### API 路由

- [x] T041 [US3] 实现历史对话列表 API 在 app/(chat)/api/history/route.ts
- [x] T042 [US3] 实现单个对话详情 API 在 app/(chat)/api/history/[id]/route.ts

### 前端组件

- [x] T043 [US3] 实现历史记录侧边栏在 components/chat/sidebar-history.tsx
- [x] T044 [US3] 实现历史记录页面在 app/history/page.tsx
- [x] T045 [US3] 实现单个对话查看页面在 app/(chat)/chat/[id]/page.tsx

**Checkpoint**: 用户可以查看历史对话列表，点击查看详情

---

## Phase 6: User Story 4 - 截图证据展示 (Priority: P4)

**Goal**: 分析结果中展示截图证据

**Independent Test**: 查看包含截图引用的分析结果是否正确展示缩略图

### API 路由

- [x] T046 [US4] 实现截图访问 API 在 app/(chat)/api/screenshots/[...path]/route.ts

### 前端组件

- [x] T047 [US4] 实现截图缩略图组件在 components/chat/screenshot-thumbnail.tsx
- [x] T048 [US4] 实现截图放大预览在 components/chat/screenshot-preview.tsx

**Checkpoint**: 分析结果中的截图可以预览和放大查看

---

## Phase 7: 工具层完善（剩余工具）

**Purpose**: 完整重写所有 20+ 个工具

### 处理类工具

- [x] T049 [P] 实现 ocrScreenshots 工具在 lib/tools/ocr-screenshots.ts（使用 Tesseract.js）
- [x] T050 [P] 实现 deduplicateScreenshots 工具在 lib/tools/deduplicate-screenshots.ts
- [x] T051 [P] 实现 clusterTimeline 工具在 lib/tools/cluster-timeline.ts
- [x] T052 [P] 实现 extractTextContext 工具在 lib/tools/extract-text-context.ts

### 分析类工具

- [x] T053 [P] 实现 identifyProject 工具在 lib/tools/identify-project.ts
- [x] T054 [P] 实现 detectOpenTasks 工具在 lib/tools/detect-open-tasks.ts
- [x] T055 [P] 实现 analyzeFocusTime 工具在 lib/tools/analyze-focus-time.ts
- [x] T056 [P] 实现 reconstructWorkSession 工具在 lib/tools/reconstruct-work-session.ts

### 生成类工具

- [x] T057 [P] 实现 generateDailyReport 工具在 lib/tools/generate-daily-report.ts
- [x] T058 [P] 实现 generateProjectProgress 工具在 lib/tools/generate-project-progress.ts
- [x] T059 [P] 实现 generateBlogDraft 工具在 lib/tools/generate-blog-draft.ts
- [x] T060 [P] 实现 generateTaskReview 工具在 lib/tools/generate-task-review.ts

### OCR 封装

- [x] T061 实现 Tesseract.js OCR 封装在 lib/ocr.ts

**Checkpoint**: 所有 20+ 个工具已完整实现

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: 完善和优化

- [x] T062 [P] 添加 .env.example 文件
- [x] T063 [P] 更新 README.md 文档
- [x] T064 性能优化：SQLite 查询索引
- [x] T065 响应式设计优化（移动端适配）
- [x] T066 运行 quickstart.md 验证

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 无依赖，立即开始
- **Foundational (Phase 2)**: 依赖 Phase 1 完成
- **User Story 1 (Phase 3)**: 依赖 Phase 2 完成
- **User Story 2 (Phase 4)**: 依赖 Phase 3 完成
- **User Story 3 (Phase 5)**: 依赖 Phase 2 完成，可与 US1 并行
- **User Story 4 (Phase 6)**: 依赖 Phase 3 完成
- **工具层完善 (Phase 7)**: 依赖 Phase 2 完成，可与 US1-4 并行
- **Polish (Phase 8)**: 依赖所有用户故事完成

### User Story Dependencies

- **US1 (P1)**: 可在 Phase 2 后开始，无其他故事依赖
- **US2 (P2)**: 依赖 US1 的基础聊天功能
- **US3 (P3)**: 依赖 Phase 2，可与 US1 并行
- **US4 (P4)**: 依赖 US1 的分析结果展示

### Parallel Opportunities

- Phase 1 的 T003, T004, T005 可并行
- Phase 2 的类型定义 T007, T008, T009 可并行
- Phase 3 的工具实现 T018-T026 可并行
- Phase 3 的前端组件 T029-T032 可并行
- Phase 7 的所有工具实现可并行

---

## Parallel Example: User Story 1

```bash
# 并行实现工具：
Task: "实现 resolveTimeRange 工具在 lib/tools/resolve-time-range.ts"
Task: "实现 getTimeline 工具在 lib/tools/get-timeline.ts"
Task: "实现 searchTopic 工具在 lib/tools/search-topic.ts"

# 并行实现前端组件：
Task: "复制 ai-elements/ 组件"
Task: "实现消息列表组件"
Task: "实现思考过程展示组件"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. 完成 Phase 1: Setup
2. 完成 Phase 2: Foundational
3. 完成 Phase 3: User Story 1（核心工具 + Agent + 前端）
4. **STOP and VALIDATE**: 测试"生成今天的日报"功能
5. 部署/演示

### Incremental Delivery

1. Setup + Foundational → 基础就绪
2. US1 → 测试 → 部署（MVP！）
3. US2 → 测试 → 部署（流式体验）
4. US3 → 测试 → 部署（历史记录）
5. US4 → 测试 → 部署（截图证据）
6. 完善剩余工具 → 测试 → 部署

---

## Notes

- [P] tasks = 不同文件，无依赖
- [Story] label 标记任务属于哪个用户故事
- 每个用户故事可独立完成和测试
- 每个任务完成后提交代码
- 避免：模糊任务、同文件冲突、跨故事依赖
