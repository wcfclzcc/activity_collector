# Tasks: 采集器配置设置页面

**Input**: Design documents from `/specs/005-collector-settings/`

**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md, data-model.md, contracts/

**Tests**: 未明确要求测试，不生成测试任务。

**Organization**: 任务按用户故事分组，支持独立实现和测试。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件，无依赖）
- **[Story]**: 所属用户故事（如 US1, US2, US3）
- 描述包含确切文件路径

---

## Phase 1: Setup (共享基础设施)

**Purpose**: 项目初始化和基础结构

- [x] T001 [P] 创建配置 UI 组件目录结构 `activity-intelligence/components/settings/`
- [x] T002 [P] 创建配置类型定义文件 `electron-app-fresh/src/shared/types.ts` 中添加采集器配置接口
- [x] T003 [P] 创建 IPC 通道常量文件 `electron-app-fresh/src/shared/ipc-channels.ts`

---

## Phase 2: Foundational (阻塞性前置任务)

**Purpose**: 核心基础设施，所有用户故事必须在此阶段完成后才能开始

**CRITICAL**: 在此阶段完成前，不能开始任何用户故事的工作

- [x] T004 实现配置读取 IPC 处理器 `electron-app-fresh/src/main/ipc/config.ts`
- [x] T005 实现配置更新 IPC 处理器（含验证逻辑）`electron-app-fresh/src/main/ipc/config.ts`
- [x] T006 实现配置重置 IPC 处理器 `electron-app-fresh/src/main/ipc/config.ts`
- [x] T007 [P] 创建配置验证工具函数 `electron-app-fresh/src/shared/config-validator.ts`
- [x] T008 [P] 创建配置默认值常量 `electron-app-fresh/src/shared/config-defaults.ts`
- [x] T009 更新预加载脚本暴露配置 IPC 方法 `electron-app-fresh/src/preload/index.ts`

**Checkpoint**: 基础设施就绪 - 可以开始用户故事实现

---

## Phase 3: User Story 1 - 查看和修改基础采集设置 (Priority: P1) MVP

**Goal**: 用户可以在设置页面查看和修改轮询间隔、截图间隔、JPEG 质量、缩放比例

**Independent Test**: 打开设置页面，修改截图间隔和质量，保存配置，验证采集器使用新参数运行

### Implementation for User Story 1

- [x] T010 [P] [US1] 创建基础采集配置组件 `activity-intelligence/components/settings/CollectorSettings.tsx`
- [x] T011 [P] [US1] 创建截图配置组件 `activity-intelligence/components/settings/CaptureSettings.tsx`
- [x] T012 [US1] 实现配置保存逻辑（调用 IPC）`activity-intelligence/components/settings/CollectorSettings.tsx`
- [x] T013 [US1] 实现输入验证和错误提示 `activity-intelligence/components/settings/CaptureSettings.tsx`
- [x] T014 [US1] 实现配置重置按钮 `activity-intelligence/components/settings/CollectorSettings.tsx`

**Checkpoint**: 此时用户故事 1 应完全可独立测试

---

## Phase 4: User Story 2 - 配置截图哈希和缩略图 (Priority: P1)

**Goal**: 用户可以配置截图去重阈值和缩略图尺寸

**Independent Test**: 设置不同哈希阈值，观察截图去重效果，调整缩略图尺寸并验证生成的缩略图尺寸

### Implementation for User Story 2

- [x] T015 [P] [US2] 扩展截图配置组件添加哈希和缩略图设置 `activity-intelligence/components/settings/CaptureSettings.tsx`
- [x] T016 [US2] 实现哈希阈值输入控件（带滑块）`activity-intelligence/components/settings/CaptureSettings.tsx`
- [x] T017 [US2] 实现缩略图宽高输入控件 `activity-intelligence/components/settings/CaptureSettings.tsx`

**Checkpoint**: 截图相关配置（间隔、质量、哈希、缩略图）全部完成

---

## Phase 5: User Story 3 - 管理 UIA 自动化设置 (Priority: P2)

**Goal**: 用户可以启用/禁用 UIA 功能，配置超时时间、最大节点数等参数

**Independent Test**: 禁用 UIA 后验证不采集 UI 树，设置超时后验证采集延迟

### Implementation for User Story 3

- [x] T018 [P] [US3] 创建 UIA 配置组件 `activity-intelligence/components/settings/UiaSettings.tsx`
- [x] T019 [US3] 实现 UIA 启用/禁用开关 `activity-intelligence/components/settings/UiaSettings.tsx`
- [x] T020 [US3] 实现 UIA 超时和最大节点数输入控件 `activity-intelligence/components/settings/UiaSettings.tsx`
- [x] T021 [US3] 实现内容区域比例滑块控件 `activity-intelligence/components/settings/UiaSettings.tsx`

**Checkpoint**: UIA 配置功能完成

---

## Phase 6: User Story 4 - 配置交互事件追踪 (Priority: P2)

**Goal**: 用户可以独立控制各类交互事件追踪，调整防抖间隔和批处理大小

**Independent Test**: 禁用鼠标移动后验证不记录鼠标移动事件，调整最小间隔后验证事件频率

### Implementation for User Story 4

- [x] T022 [P] [US4] 创建交互配置组件 `activity-intelligence/components/settings/InteractionSettings.tsx`
- [x] T023 [US4] 实现交互总开关和各事件类型开关 `activity-intelligence/components/settings/InteractionSettings.tsx`
- [x] T024 [US4] 实现鼠标移动最小间隔输入控件 `activity-intelligence/components/settings/InteractionSettings.tsx`
- [x] T025 [US4] 实现键盘文本捕获开关 `activity-intelligence/components/settings/InteractionSettings.tsx`
- [x] T026 [US4] 实现刷新间隔和批处理大小输入控件 `activity-intelligence/components/settings/InteractionSettings.tsx`

**Checkpoint**: 交互事件追踪配置完成

---

## Phase 7: User Story 5 - 管理进程过滤列表 (Priority: P2)

**Goal**: 用户可以添加或移除要忽略的进程名称和 PID

**Independent Test**: 添加进程名到忽略列表后验证该进程不被采集，移除后恢复采集

### Implementation for User Story 5

- [x] T027 [P] [US5] 创建过滤配置组件 `activity-intelligence/components/settings/FilterSettings.tsx`
- [x] T028 [US5] 实现进程名称标签输入框（支持添加/删除/搜索）`activity-intelligence/components/settings/FilterSettings.tsx`
- [x] T029 [US5] 实现进程 PID 标签输入框 `activity-intelligence/components/settings/FilterSettings.tsx`

**Checkpoint**: 进程过滤列表管理完成

---

## Phase 8: User Story 6 - 配置存储路径 (Priority: P3)

**Goal**: 用户可以查看和修改数据库、截图目录、日志文件的存储路径

**Independent Test**: 修改截图目录路径后验证新截图保存到新位置

### Implementation for User Story 6

- [x] T030 [P] [US6] 创建路径配置组件 `activity-intelligence/components/settings/PathSettings.tsx`
- [x] T031 [US6] 实现路径输入控件（带目录选择器）`activity-intelligence/components/settings/PathSettings.tsx`
- [x] T032 [US6] 实现路径变更需要重启的提示逻辑 `activity-intelligence/components/settings/PathSettings.tsx`

**Checkpoint**: 路径配置完成，路径变更时会提示重启

---

## Phase 9: User Story 7 - 配置 LLM 分析参数 (Priority: P3)

**Goal**: 用户可以配置 LLM API 密钥、模型、温度等参数

**Independent Test**: 修改 API 密钥后验证 AI 分析功能使用新配置

### Implementation for User Story 7

- [x] T033 [P] [US7] 创建 LLM 配置组件 `activity-intelligence/components/settings/LlmSettings.tsx`
- [x] T034 [US7] 实现 API 密钥输入框（密码掩码）`activity-intelligence/components/settings/LlmSettings.tsx`
- [x] T035 [US7] 实现模型名称和基础 URL 输入控件 `activity-intelligence/components/settings/LlmSettings.tsx`
- [x] T036 [US7] 实现温度和超时时间滑块控件 `activity-intelligence/components/settings/LlmSettings.tsx`
- [x] T037 [US7] 实现最大工具轮次输入控件 `activity-intelligence/components/settings/LlmSettings.tsx`

**Checkpoint**: LLM 配置完成

---

## Phase 10: Polish & Cross-Cutting Concerns

**Purpose**: 影响多个用户故事的改进

- [x] T038 [P] 创建设置页面主组件（折叠面板布局）`activity-intelligence/app/(chat)/settings/page.tsx`
- [x] T039 [P] 更新现有设置页面集成新配置 `activity-intelligence/app/(chat)/settings/page.tsx`
- [x] T040 实现配置变更后的成功/失败 Toast 提示 `activity-intelligence/components/settings/`
- [x] T041 [P] 实现重置所有配置到默认值功能 `activity-intelligence/components/settings/SettingsPage.tsx`
- [x] T042 实现配置加载状态和错误处理 `activity-intelligence/components/settings/SettingsPage.tsx`
- [x] T043 更新文档 `specs/005-collector-settings/quickstart.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 无依赖 - 可立即开始
- **Foundational (Phase 2)**: 依赖 Setup 完成 - 阻塞所有用户故事
- **User Stories (Phase 3-9)**: 所有依赖 Foundational 阶段完成
  - 用户故事可并行执行（如果有足够人力）
  - 或按优先级顺序执行（P1 → P2 → P3）
- **Polish (Phase 10)**: 依赖所有用户故事完成

### User Story Dependencies

- **User Story 1 (P1)**: Foundational 完成后可开始 - 无其他故事依赖
- **User Story 2 (P1)**: Foundational 完成后可开始 - 扩展 US1 的 CaptureSettings 组件
- **User Story 3 (P2)**: Foundational 完成后可开始 - 独立组件
- **User Story 4 (P2)**: Foundational 完成后可开始 - 独立组件
- **User Story 5 (P2)**: Foundational 完成后可开始 - 独立组件
- **User Story 6 (P3)**: Foundational 完成后可开始 - 独立组件
- **User Story 7 (P3)**: Foundational 完成后可开始 - 独立组件

### Within Each User Story

- 模型/类型定义先于组件
- 组件先于集成
- 故事完成后再进入下一个优先级

### Parallel Opportunities

- 所有 Setup 标记 [P] 的任务可并行
- 所有 Foundational 标记 [P] 的任务可并行
- Foundational 完成后，所有用户故事可并行
- 不同用户故事的组件可并行开发

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. 完成 Phase 1: Setup
2. 完成 Phase 2: Foundational (关键 - 阻塞所有故事)
3. 完成 Phase 3: User Story 1
4. **停止并验证**: 独立测试 User Story 1
5. 如果准备就绪，可以部署/演示

### Incremental Delivery

1. 完成 Setup + Foundational → 基础设施就绪
2. 添加 User Story 1 → 独立测试 → 部署/演示 (MVP!)
3. 添加 User Story 2 → 独立测试 → 部署/演示
4. 添加 User Story 3 → 独立测试 → 部署/演示
5. 每个故事增加价值而不破坏之前的故事

### Parallel Team Strategy

如果有多位开发者：

1. 团队一起完成 Setup + Foundational
2. Foundational 完成后：
   - 开发者 A: User Story 1 & 2 (P1)
   - 开发者 B: User Story 3 & 4 (P2)
   - 开发者 C: User Story 5, 6, 7 (P2 & P3)
3. 故事独立完成和集成

---

## Notes

- [P] 任务 = 不同文件，无依赖
- [Story] 标签将任务映射到特定用户故事以实现可追溯性
- 每个用户故事应可独立完成和测试
- 每个任务或逻辑分组后提交
- 在任何检查点停止以独立验证故事
- 避免：模糊任务、同一文件冲突、破坏独立性的跨故事依赖
