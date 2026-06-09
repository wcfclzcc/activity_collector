# Implementation Plan: 采集器配置设置页面

**Branch**: `005-collector-settings` | **Date**: 2026-06-04 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/005-collector-settings/spec.md`

## Summary

为 Electron 桌面应用的设置页面添加采集器配置功能，允许用户通过图形界面查看和修改所有采集器配置项（基础采集、截图、UIA、交互、过滤、路径、LLM），采用折叠面板布局，支持配置热重载和 IPC 独占写入。

## Technical Context

**Language/Version**: TypeScript (Electron 主进程/渲染进程), React 18+

**Primary Dependencies**: Electron, Next.js, React, TailwindCSS

**Storage**: JSON 配置文件 (`%APPDATA%\Activity Intelligence\activity_collector.config.json`)

**Testing**: Jest (单元测试), Playwright (E2E 测试)

**Target Platform**: Windows 10/11

**Project Type**: desktop-app

**Performance Goals**: 设置页面加载时间 <1秒, 配置变更生效时间 <5秒

**Constraints**: 需要与现有 Electron IPC 机制集成, 需要与 Python 采集器进程通信

**Scale/Scope**: 单用户桌面应用, 约 32 个配置项

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [ ] Constitution file is a template, not filled out - skipping gate checks

## Project Structure

### Documentation (this feature)

```text
specs/005-collector-settings/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output
└── tasks.md             # Phase 2 output (/speckit-tasks command)
```

### Source Code (repository root)

```text
apps/desktop/
├── src/
│   ├── main/           # Electron 主进程
│   │   ├── ipc/        # IPC 处理器
│   │   └── services/   # 服务层
│   ├── preload/        # 预加载脚本
│   └── renderer/       # 渲染进程 (Next.js)
│       ├── components/
│       │   └── settings/
│       │       ├── CollectorSettings.tsx
│       │       ├── CaptureSettings.tsx
│       │       ├── UiaSettings.tsx
│       │       ├── InteractionSettings.tsx
│       │       ├── FilterSettings.tsx
│       │       ├── PathSettings.tsx
│       │       └── LlmSettings.tsx
│       └── pages/
│           └── settings/
│               └── page.tsx

apps/web/
├── app/(chat)/settings/
│   └── page.tsx         # 现有设置页面 (需更新)
```

**Structure Decision**: 复用现有 Electron + Next.js 架构，在 renderer 进程添加配置组件，通过 IPC 与主进程通信，主进程转发给 Python 采集器。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

无宪法违规，无需填写。
