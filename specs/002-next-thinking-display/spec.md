# Feature Specification: AI思考过程Web展示界面

**Feature Branch**: `002-next-thinking-display`

**Created**: 2026-06-02

**Status**: Draft

**Input**: 用户描述："前端使用Next.js技术栈，把问题的思考过程和结果渲染到web上"

## 背景

当前系统 `activity_intelligence` 已经实现了完整的 Agent 分析能力，用户通过 CLI 方式使用：

```bash
python -m activity_intelligence.cli "生成5-18到5-21的汇总周报"
```

终端会打印出 Agent 的思考过程（工具调用、中间结果）和最终答案。

**问题**：CLI 方式存在以下局限：
1. 终端输出不支持富文本格式（Markdown 渲染、代码高亮、表格等）
2. 无法实时流式显示思考过程
3. 不便于查看历史对话
4. 不支持截图等媒体内容的展示

**目标**：构建一个 Web 前端，将 CLI 的交互体验搬到浏览器中，提供更好的思考过程可视化体验。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Web端提问与实时展示 (Priority: P1)

作为用户，我希望在网页上输入问题，实时看到 Agent 的思考过程（工具调用、中间推理）和最终结果，格式化渲染 Markdown 内容。

**Why this priority**: 这是核心功能，将 CLI 体验迁移到 Web 端，解决终端输出格式化差的问题。

**Independent Test**: 可以通过在网页输入"生成今天的日报"并观察是否实时显示思考步骤和格式化结果来测试。

**Acceptance Scenarios**:

1. **Given** 用户打开网页, **When** 输入"生成5-18到5-21的汇总周报"并提交, **Then** 页面开始实时显示 Agent 的思考过程
2. **Given** Agent 调用工具（如 getTimeline）, **When** 工具返回结果, **Then** 页面显示工具名称和关键输出摘要
3. **Given** 思考过程完成, **When** Agent 生成最终答案, **Then** 结果以格式化的 Markdown 展示，支持表格、列表、代码块等

---

### User Story 2 - 流式输出体验 (Priority: P2)

作为用户，我希望看到 Agent 的思考过程是逐步流式出现的，而不是等待全部完成后一次性展示，这样我能实时了解进度。

**Why this priority**: 流式输出提供更好的用户体验，减少等待焦虑，类似 ChatGPT 的体验。

**Independent Test**: 可以通过观察页面是否逐步更新内容（而非长时间空白后突然显示全部）来测试。

**Acceptance Scenarios**:

1. **Given** Agent 开始思考, **When** 产生新的思考步骤, **Then** 页面立即显示新内容
2. **Given** 内容较长, **When** 新内容出现, **Then** 页面自动滚动到最新位置
3. **Given** 网络延迟, **When** 数据到达, **Then** 平滑渲染，不出现卡顿

---

### User Story 3 - 历史对话查看 (Priority: P3)

作为用户，我希望能够查看之前的对话历史，回顾之前的思考过程和结果。

**Why this priority**: 历史记录让用户能够复用之前的分析结果，避免重复提问。

**Independent Test**: 可以通过创建多个对话并验证历史列表是否正确显示来测试。

**Acceptance Scenarios**:

1. **Given** 用户有多次对话, **When** 打开历史记录, **Then** 显示对话列表，包含问题摘要和时间
2. **Given** 用户点击某个历史对话, **When** 页面加载, **Then** 显示该对话的完整思考过程和结果

---

### User Story 4 - 截图证据展示 (Priority: P4)

作为用户，我希望在查看分析结果时，能够看到相关的截图证据，点击可放大查看。

**Why this priority**: 截图是证据回溯的重要组成部分，但实现复杂度较高，可后期迭代。

**Independent Test**: 可以通过查看包含截图引用的分析结果是否正确展示缩略图来测试。

**Acceptance Scenarios**:

1. **Given** Agent 分析结果引用了截图, **When** 用户查看结果, **Then** 显示截图缩略图
2. **Given** 用户点击截图, **When** 弹窗打开, **Then** 显示放大的截图和相关上下文信息

---

### Edge Cases

- 当 Agent 思考过程非常长时（超过 100 个步骤），如何保证页面性能？
- 当网络连接中断时，如何处理未完成的思考过程？
- 当用户在思考过程中刷新页面，会发生什么？
- 当后端返回错误或超时时，如何向用户展示？
- 当多个用户同时使用时（虽然是个人工具），如何处理并发？

## Requirements *(mandatory)*

### Functional Requirements

**Web 服务层**

- **FR-001**: 系统必须提供 HTTP API 接口，接收用户问题并调用现有 activity_intelligence Agent
- **FR-002**: API 必须支持流式响应（SSE 或 WebSocket），实时推送思考过程
- **FR-003**: API 必须返回结构化的思考步骤数据，包括：工具调用、中间结果、最终答案
- **FR-004**: 系统必须提供历史对话查询接口

**前端渲染**

- **FR-005**: 前端必须支持 Markdown 渲染，包括标题、列表、表格、代码块、链接等
- **FR-006**: 前端必须区分展示：用户问题、Agent 思考步骤、工具调用、最终答案
- **FR-007**: 前端必须支持实时流式渲染，逐步显示新内容
- **FR-008**: 前端必须支持代码语法高亮
- **FR-009**: 前端必须自动滚动到最新内容

**历史记录**

- **FR-010**: 系统必须保存每次对话的完整记录（问题、思考过程、结果）
- **FR-011**: 系统必须提供历史对话列表，按时间倒序排列
- **FR-012**: 用户可以查看任意历史对话的完整内容

**用户体验**

- **FR-013**: 页面必须响应式设计，支持桌面和移动设备
- **FR-014**: 必须有加载状态指示，让用户知道 Agent 正在思考
- **FR-015**: 必须有错误处理，当后端异常时显示友好提示

### Key Entities

- **对话 (Conversation)**: 一次完整的问答交互，包含用户问题、思考步骤列表、最终结果、创建时间
- **思考步骤 (Thinking Step)**: Agent 思考过程中的一个步骤，包含类型（thinking/tool_call/tool_result/answer）、内容、时间戳
- **工具调用 (Tool Call)**: Agent 调用工具的记录，包含工具名称、输入参数、输出结果

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 用户在网页输入问题后，5秒内开始看到 Agent 输出
- **SC-002**: 思考过程的流式渲染延迟不超过 500ms
- **SC-003**: Markdown 表格、代码块等复杂格式正确渲染率 100%
- **SC-004**: 历史对话加载时间不超过 2 秒
- **SC-005**: 页面在移动设备上可用性评分 85% 以上

## Assumptions

- 后端 activity_intelligence Agent 已实现完整功能，可通过 Python 模块调用
- 当前是个人工具，不需要多用户认证
- 初期使用本地存储（SQLite 或文件）保存对话历史
- 主要目标用户是中文用户，界面以中文为主
- 后端支持流式输出（或可以通过改造支持）
- 现有 CLI 的输出格式可以被解析为结构化数据

## Dependencies

- activity_intelligence Python 模块（已有）
- Node.js 运行环境
- Next.js 框架
- Markdown 渲染库（如 react-markdown）
- 代码高亮库（如 highlight.js 或 prism）
