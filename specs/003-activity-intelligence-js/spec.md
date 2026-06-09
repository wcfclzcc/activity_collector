# Feature Specification: Activity Intelligence TypeScript 重写

**Feature Branch**: `003-activity-intelligence-js`

**Created**: 2026-06-02

**Status**: Draft

**Input**: 用户描述："将activity_intelligence重构为js代码，做一个ai前端，使用next技术栈，参考chatbot/的项目结构，新建一个模块，去完成这部分功能"

## 背景

当前系统 `activity_intelligence` 是一个 Python 模块，通过 CLI 方式使用：

```bash
python -m activity_intelligence.cli "生成5-18到5-21的汇总周报"
```

**问题**：
1. Python CLI 门槛高，需要命令行操作和 Python 环境
2. 终端输出不支持富文本格式
3. 不便于分享和协作
4. 项目中已有 `chatbot/` 模块，是一个完整的 Next.js AI 聊天应用模板

**目标**：将 `activity_intelligence` 的全部功能重写为 TypeScript，并基于 `chatbot/` 项目结构创建一个独立的 Next.js 模块，实现完全自包含的 AI 分析前端。

## Clarifications

### Session 2026-06-02

- Q: 对话历史存储方式？ → A: SQLite 新表，在现有 activity.sqlite 中添加 conversations 和 messages 表
- Q: 新模块位置？ → A: Web 模块位于 `apps/web/`，由 Electron 主应用 `apps/desktop/` 管理
- Q: LLM 提供商？ → A: Vercel AI Gateway，复用 chatbot/ 配置，支持多模型切换
- Q: Python 工具重写范围？ → A: 全部工具，完整重写所有 20+ 个工具
- Q: 截图 OCR 实现？ → A: Tesseract.js，纯 JS 实现的 OCR，本地运行

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 网页端自然语言提问 (Priority: P1)

作为用户，我希望在网页上输入自然语言问题，系统自动进行数据分析并展示思考过程和最终结果。

**Why this priority**: 这是核心功能，将 CLI 体验迁移到 Web 端，降低使用门槛。

**Independent Test**: 可以通过在网页输入"生成今天的日报"并观察是否显示思考步骤和格式化结果来测试。

**Acceptance Scenarios**:

1. **Given** 用户打开网页, **When** 输入"生成5-18到5-21的汇总周报"并提交, **Then** 页面开始显示 Agent 的思考过程
2. **Given** Agent 调用工具（如 getTimeline）, **When** 工具返回结果, **Then** 页面显示工具名称和关键输出摘要
3. **Given** 思考过程完成, **When** Agent 生成最终答案, **Then** 结果以格式化的 Markdown 展示

---

### User Story 2 - 流式输出体验 (Priority: P2)

作为用户，我希望看到 Agent 的思考过程是逐步流式出现的，而不是等待全部完成后一次性展示。

**Why this priority**: 流式输出提供更好的用户体验，减少等待焦虑。

**Independent Test**: 可以通过观察页面是否逐步更新内容来测试。

**Acceptance Scenarios**:

1. **Given** Agent 开始思考, **When** 产生新的思考步骤, **Then** 页面立即显示新内容
2. **Given** 内容较长, **When** 新内容出现, **Then** 页面自动滚动到最新位置

---

### User Story 3 - 历史对话查看 (Priority: P3)

作为用户，我希望能够查看之前的对话历史，回顾之前的思考过程和结果。

**Why this priority**: 历史记录让用户能够复用之前的分析结果。

**Independent Test**: 可以通过创建多个对话并验证历史列表是否正确显示来测试。

**Acceptance Scenarios**:

1. **Given** 用户有多次对话, **When** 打开历史记录, **Then** 显示对话列表，包含问题摘要和时间
2. **Given** 用户点击某个历史对话, **When** 页面加载, **Then** 显示该对话的完整思考过程和结果

---

### Edge Cases

- 当 Agent 思考过程非常长时，如何保证页面性能？
- 当网络连接中断时，如何处理未完成的思考过程？
- 当用户在思考过程中刷新页面，会发生什么？
- 当后端返回错误或超时时，如何向用户展示？

## Requirements *(mandatory)*

### Functional Requirements

**数据访问层（TypeScript 重写）**

- **FR-001**: 系统必须用 TypeScript 实现 SQLite 数据库访问层，支持查询 activity_collector 采集的数据
- **FR-002**: 系统必须用 TypeScript 实现时间解析器，支持中文时间表达（如"今天"、"上周"、"5-18到5-21"）
- **FR-003**: 系统必须用 TypeScript 实现截图文件访问，支持读取 captures/ 目录下的截图

**工具层（TypeScript 重写）**

- **FR-004**: 系统必须用 TypeScript 实现 getTimeline 工具，按时间范围获取活动时间线
- **FR-005**: 系统必须用 TypeScript 实现 searchEvents 工具，按关键词查询相关事件
- **FR-006**: 系统必须用 TypeScript 实现 getScreenshots 工具，按时间或事件获取截图
- **FR-007**: 系统必须用 TypeScript 实现 clusterTimeline 工具，按上下文把时间线聚合成活动片段
- **FR-008**: 系统必须用 TypeScript 实现 detectOpenTasks 工具，从数据中提取可能未完成的事项
- **FR-009**: 系统必须用 TypeScript 实现 generateDailyReport 工具，生成中文日报

**Agent 调度层（TypeScript 重写）**

- **FR-010**: 系统必须用 TypeScript 实现 Agent 调度逻辑，支持自然语言意图识别
- **FR-011**: 系统必须用 TypeScript 实现工具选择和调用逻辑
- **FR-012**: 系统必须支持流式输出，实时推送思考过程

**Web 服务层**

- **FR-013**: 系统必须提供 HTTP API 接口，接收用户问题并调用 Agent
- **FR-014**: API 必须支持流式响应（SSE），实时推送思考过程
- **FR-015**: API 必须返回结构化的思考步骤数据

**前端渲染**

- **FR-016**: 前端必须支持 Markdown 渲染，包括标题、列表、表格、代码块、链接等
- **FR-017**: 前端必须区分展示：用户问题、Agent 思考步骤、工具调用、最终答案
- **FR-018**: 前端必须支持实时流式渲染，逐步显示新内容
- **FR-019**: 前端必须支持代码语法高亮
- **FR-020**: 前端必须自动滚动到最新内容

**历史记录**

- **FR-021**: 系统必须保存每次对话的完整记录（问题、思考过程、结果）
- **FR-022**: 系统必须提供历史对话列表，按时间倒序排列
- **FR-023**: 用户可以查看任意历史对话的完整内容

**用户体验**

- **FR-024**: 页面必须响应式设计，支持桌面和移动设备
- **FR-025**: 必须有加载状态指示，让用户知道 Agent 正在思考
- **FR-026**: 必须有错误处理，当后端异常时显示友好提示

### Key Entities

- **对话 (Conversation)**: 一次完整的问答交互，包含用户问题、思考步骤列表、最终结果、创建时间
- **思考步骤 (Thinking Step)**: Agent 思考过程中的一个步骤，包含类型（thinking/tool_call/tool_result/answer）、内容、时间戳
- **工具调用 (Tool Call)**: Agent 调用工具的记录，包含工具名称、输入参数、输出结果
- **活动事件 (Activity Event)**: 从 SQLite 数据库读取的原始事件数据
- **活动片段 (Activity Segment)**: 由 clusterTimeline 工具产出的时间段聚合

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 用户在网页输入问题后，5秒内开始看到 Agent 输出
- **SC-002**: 思考过程的流式渲染延迟不超过 500ms
- **SC-003**: Markdown 表格、代码块等复杂格式正确渲染率 100%
- **SC-004**: 历史对话加载时间不超过 2 秒
- **SC-005**: 页面在移动设备上可用性评分 85% 以上
- **SC-006**: getTimeline 工具响应时间低于 3 秒（几万条事件）

## Assumptions

- Web 模块位于 `apps/web/`，采集器位于 `packages/collector/`，Electron 主应用位于 `apps/desktop/`
- 参考 `chatbot/` 项目结构，复用其组件和布局模式
- 使用相同的 SQLite 数据库（activity_collector 采集的数据）
- 对话历史存储在 SQLite 新表中（conversations、messages）
- 使用相同的截图文件目录（captures/）
- 使用 Vercel AI Gateway 调用 LLM，复用 chatbot/ 配置
- 使用 Tesseract.js 实现截图 OCR，纯本地运行
- 完整重写所有 20+ 个工具，不保留 Python 依赖
- 当前是个人工具，不需要多用户认证
- 主要目标用户是中文用户，界面以中文为主

## Dependencies

- `chatbot/` 项目作为参考模板和 AI Gateway 配置
- SQLite 数据库（activity_collector 采集的数据）
- captures/ 截图目录
- Node.js 运行环境
- Next.js 框架
- AI SDK（用于 Agent 调度和流式输出）
- SQLite 驱动（如 better-sqlite3 或 drizzle-orm）
- Tesseract.js（用于 OCR）
- Markdown 渲染库
- 代码高亮库
