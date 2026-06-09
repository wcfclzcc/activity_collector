# Tasks: Electron Windows 桌面客户端

**Input**: Design documents from `/specs/004-electron-desktop-app/`

**Prerequisites**: plan.md (required), spec.md (required), research.md, data-model.md, contracts/ipc.md, quickstart.md

**Tests**: 未在规范中明确要求，不生成测试任务。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- **Electron 主进程**: `electron-app-fresh/src/main/`
- **Preload**: `electron-app-fresh/src/preload/`
- **共享类型**: `electron-app-fresh/src/shared/`
- **构建脚本**: `electron-app-fresh/scripts/`
- **资源**: `electron-app-fresh/resources/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 项目初始化和基础结构搭建

- [x] T001 Create electron-app directory structure: electron-app-fresh/src/main/, electron-app-fresh/src/preload/, electron-app-fresh/src/shared/, electron-app-fresh/resources/, electron-app-fresh/scripts/
- [x] T002 Initialize package.json with Electron 35.x, electron-builder, tree-kill, typescript, vitest dependencies in electron-app-fresh/package.json
- [x] T003 [P] Create tsconfig.json for Electron main process compilation in electron-app-fresh/tsconfig.json
- [x] T004 [P] Create electron-builder.yml with NSIS configuration (extraResources for standalone and collector.exe, deleteAppDataOnUninstall: false) in electron-app-fresh/electron-builder.yml
- [x] T005 [P] Create application icon and tray icons (running/paused/error states as .ico) in electron-app-fresh/resources/

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 核心基础设施，所有 User Story 的前置依赖

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [x] T006 Define shared types (AppConfig, ProcessState, TrayState, LogEntry, IPC interfaces) in electron-app-fresh/src/shared/types.ts per data-model.md
- [x] T007 Implement ProcessManager class (spawn, restart with exponential backoff, tree-kill shutdown, health monitoring) in electron-app-fresh/src/main/process-manager.ts
- [x] T008 [P] Implement window manager (create BrowserWindow, restore position/size from config, minimize-to-tray on close) in electron-app-fresh/src/main/window.ts
- [x] T009 [P] Implement TrayManager class (create tray, right-click menu, icon state switching, double-click show window) in electron-app-fresh/src/main/tray.ts
- [x] T010 [P] Implement logger (file transport with daily rotation, 7-day retention, log level filtering) in electron-app-fresh/src/main/logger.ts
- [x] T011 [P] Implement config manager (load/save AppConfig from %APPDATA%/activity-intelligence/config.json, merge updates) in electron-app-fresh/src/main/config.ts
- [x] T012 Implement preload script with contextBridge exposing IPC API (collector control, config, window, log, app events) in electron-app-fresh/src/preload/index.ts per contracts/ipc.md
- [x] T013 Implement IPC handlers in main process (ipcMain.handle for all APIs defined in contracts/ipc.md) in electron-app-fresh/src/main/ipc.ts
- [x] T014 [P] Create build script for PyInstaller packaging of activity_collector in electron-app-fresh/scripts/build-collector.py
- [x] T015 [P] Create build script for Next.js standalone output (copy .next/static and public) in electron-app-fresh/scripts/build-web.js

**Checkpoint**: Foundation ready — core infrastructure complete, user story implementation can now begin

---

## Phase 3: User Story 1 — 一键安装启动 (Priority: P1) 🎯 MVP

**Goal**: 用户双击图标即可启动整个系统，collector.exe 和 Next.js 服务自动启动，Web 界面自动加载

**Independent Test**: 在干净 Windows 机器上安装并启动，验证 collector 和 Web 界面均正常工作

### Implementation for User Story 1

- [x] T016 [US1] Implement main entry point with app lifecycle (whenReady, window-all-closed, activate) in electron-app-fresh/src/main/index.ts
- [x] T017 [US1] Implement Next.js server startup (findAvailablePort, spawn node server.js, wait for port ready) in electron-app-fresh/src/main/index.ts
- [x] T018 [US1] Implement collector.exe startup via ProcessManager (resolve path for packaged vs dev) in electron-app-fresh/src/main/index.ts
- [x] T019 [US1] Load Next.js URL in BrowserWindow after server ready (http://127.0.0.1:<port>) in electron-app-fresh/src/main/window.ts
- [x] T020 [US1] Add build scripts to package.json (build:collector, build:web, build, dev) in electron-app-fresh/package.json
- [x] T021 [US1] Create NSIS installer.nsh with custom install logic (create data directories, write default config) in electron-app-fresh/installer.nsh
- [x] T022 [US1] Validate end-to-end: dev mode startup, packaged app startup, installer creation

**Checkpoint**: User Story 1 complete — 用户可安装并启动应用，看到 Web 界面

---

## Phase 4: User Story 2 — 后台静默运行 (Priority: P1)

**Goal**: 关闭窗口后应用最小化到托盘，collector 继续运行，通过托盘图标管理

**Independent Test**: 关闭窗口后检查托盘图标存在、collector 进程在运行

### Implementation for User Story 2

- [x] T023 [US2] Implement window close handler (preventDefault, hide to tray instead of quit) in electron-app-fresh/src/main/window.ts
- [x] T024 [US2] Implement tray double-click and left-click to show/restore window in electron-app-fresh/src/main/tray.ts
- [x] T025 [US2] Implement tray right-click context menu (show window, toggle collection, exit) in electron-app-fresh/src/main/tray.ts
- [x] T026 [US2] Implement graceful shutdown (before-quit event, stopAll processes with tree-kill) in electron-app-fresh/src/main/index.ts
- [x] T027 [US2] Implement single-instance lock (requestSingleInstanceLock, second-instance to activate window) in electron-app-fresh/src/main/index.ts

**Checkpoint**: User Story 2 complete — 关闭窗口不退出，托盘管理正常

---

## Phase 5: User Story 3 — 开机自动启动 (Priority: P2)

**Goal**: 用户可配置开机自启，重启后应用自动在托盘中运行

**Independent Test**: 启用开机自启后重启系统，验证应用自动启动

### Implementation for User Story 3

- [x] T028 [US3] Implement AutoLaunchManager (enable/disable via setLoginItemSettings, --hidden flag) in electron-app-fresh/src/main/autostart.ts
- [x] T029 [US3] Add IPC handlers for auto-launch toggle and status query in electron-app-fresh/src/main/ipc.ts
- [x] T030 [US3] Handle --hidden flag on startup (minimize to tray instead of showing window) in electron-app-fresh/src/main/index.ts
- [x] T031 [P] [US3] Add auto-launch toggle to settings page in activity-intelligence/app/(chat)/settings/page.tsx (requires new settings route)

**Checkpoint**: User Story 3 complete — 开机自启可配置，静默启动正常

---

## Phase 6: User Story 4 — 采集状态可视化 (Priority: P2)

**Goal**: 托盘图标和 Web 界面直观显示 collector 运行状态（运行中/已暂停/异常）

**Independent Test**: 暂停/恢复采集，观察托盘图标和 Web 界面状态变化

### Implementation for User Story 4

- [x] T032 [US4] Implement ProcessState → TrayIconState mapping logic in electron-app-fresh/src/main/tray.ts
- [x] T033 [US4] Emit process:status-change IPC event on collector state changes in electron-app-fresh/src/main/process-manager.ts
- [x] T034 [US4] Implement collector pause/resume (stop collector process, update tray state) in electron-app-fresh/src/main/process-manager.ts
- [x] T035 [US4] Implement auto-restart on crash (exponential backoff, max 3 retries, update tray to error state) in electron-app-fresh/src/main/process-manager.ts
- [x] T036 [P] [US4] Add collector status indicator to settings page or sidebar in activity-intelligence/components/ (show running/paused/error with IPC listener)
- [x] T037 [P] [US4] Add log viewer page to view recent logs from main/collector/nextjs in activity-intelligence/app/(chat)/logs/page.tsx

**Checkpoint**: User Story 4 complete — 状态可视化正常，日志可查看

---

## Phase 7: User Story 5 — 一键更新 (Priority: P3)

**Goal**: 应用检测新版本并提示用户手动下载更新

**Independent Test**: 发布新版本后验证应用弹出更新提示

### Implementation for User Story 5

- [x] T038 [US5] Implement version check (fetch latest version from GitHub Releases API, compare with current) in electron-app-fresh/src/main/updater.ts
- [x] T039 [US5] Add IPC handler for app:check-update in electron-app-fresh/src/main/ipc.ts
- [x] T040 [US5] Show update notification dialog on app start (if new version available) in electron-app-fresh/src/main/index.ts
- [x] T041 [P] [US5] Add "check for updates" button in settings page in activity-intelligence/app/(chat)/settings/page.tsx

**Checkpoint**: User Story 5 complete — 版本检查和更新提示正常

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: 跨 User Story 的优化和完善

- [x] T042 [P] Add error boundary and loading states for IPC calls in activity-intelligence/components/electron-provider.tsx
- [x] T043 [P] Implement AI degradation when LLM API unavailable (show error hint in chat, suggest checking API Key) in activity-intelligence/components/chat/messages.tsx
- [x] T044 Add system sleep/resume handler (restart collector if it died during sleep) in electron-app-fresh/src/main/index.ts
- [x] T045 [P] Add disk space check for user data directory in electron-app-fresh/src/main/config.ts
- [x] T046 Run quickstart.md validation (dev mode, build, installer) per specs/004-electron-desktop-app/quickstart.md

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion — BLOCKS all user stories
- **US1 (Phase 3)**: Depends on Foundational — MVP target
- **US2 (Phase 4)**: Depends on Foundational — can parallel with US1
- **US3 (Phase 5)**: Depends on Foundational — can parallel with US1/US2
- **US4 (Phase 6)**: Depends on Foundational — can parallel with US1/US2/US3
- **US5 (Phase 7)**: Depends on Foundational — can parallel with others
- **Polish (Phase 8)**: Depends on desired user stories being complete

### User Story Dependencies

- **US1 (P1)**: No story dependencies — core startup flow
- **US2 (P1)**: No story dependencies — tray management (but T023-T027 extend code from T016-T019)
- **US3 (P2)**: No story dependencies — autostart is independent
- **US4 (P2)**: Builds on US2 tray infrastructure — process state visualization
- **US5 (P3)**: No story dependencies — version check is independent

### Within Each User Story

- Core implementation first
- Integration with existing code
- UI additions last

### Parallel Opportunities

- Phase 1: T003, T004, T005 can run in parallel
- Phase 2: T008, T009, T010, T011, T014, T015 can run in parallel
- Phase 3-7: US1-US5 can all run in parallel after Phase 2 (different files)
- Phase 8: T042, T043, T045 can run in parallel

---

## Parallel Example: After Foundational Phase

```bash
# All user stories can start in parallel (different files):
Task: US1 — electron-app-fresh/src/main/index.ts (app lifecycle + startup)
Task: US2 — electron-app-fresh/src/main/tray.ts (tray management)
Task: US3 — electron-app-fresh/src/main/autostart.ts (auto-launch)
Task: US4 — electron-app-fresh/src/main/process-manager.ts (state visualization)
Task: US5 — electron-app-fresh/src/main/updater.ts (version check)
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup (T001-T005)
2. Complete Phase 2: Foundational (T006-T015)
3. Complete Phase 3: User Story 1 (T016-T022)
4. **STOP and VALIDATE**: 应用可安装、启动、显示 Web 界面
5. 这就是最小可用产品 — 用户可以安装并使用

### Incremental Delivery

1. Setup + Foundational → 基础设施就绪
2. US1 → 安装启动可用 → **MVP!**
3. US2 → 后台运行可用 → 用户可关闭窗口继续采集
4. US3 → 开机自启可用 → 全天候自动运行
5. US4 → 状态可视化 → 用户可监控系统健康
6. US5 → 版本更新 → 维护体验完善

### Parallel Team Strategy

如果有多人协作：

1. 团队共同完成 Setup + Foundational
2. Foundational 完成后：
   - 开发者 A: US1 (核心启动)
   - 开发者 B: US2 (托盘管理)
   - 开发者 C: US3 + US5 (自启 + 更新)
   - 开发者 D: US4 (状态可视化 + 日志)

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Commit after each task or logical group
- Stop at any checkpoint to validate story independently
