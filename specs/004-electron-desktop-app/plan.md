# Implementation Plan: Electron Windows 桌面客户端

**Branch**: `004-electron-desktop-app` | **Date**: 2026-06-04 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/004-electron-desktop-app/spec.md`

## Summary

将 Activity Collector 项目的两个核心组件（Python activity_collector 和 Next.js activity-intelligence）打包为一个 Windows 桌面应用。使用 Electron 框架构建主进程，管理 collector.exe（PyInstaller 打包）和 Next.js standalone 服务的生命周期，提供系统托盘、开机自启、单实例模式等桌面应用特性。

## Technical Context

**Language/Version**: TypeScript 5.x (Electron main/preload), Python 3.11 (collector.exe via PyInstaller), TypeScript 5.x (Next.js standalone)

**Primary Dependencies**: Electron 35.x, Next.js 15.x, PyInstaller 6.x, electron-builder (NSIS installer)

**Storage**: SQLite (用户数据目录 %APPDATA%/activity-collector/), JSON 配置文件, 日志文件

**Testing**: Vitest (Electron main process), Playwright (E2E), pytest (Python collector)

**Target Platform**: Windows 10/11 (x64)

**Project Type**: desktop-app

**Performance Goals**: 应用启动 10 秒内 Web 界面可访问, 连续运行 24 小时无崩溃, 内存占用 < 300MB

**Constraints**: 安装包 < 200MB, 单实例模式, 子进程崩溃自动重启 (最多 3 次)

**Scale/Scope**: 单用户桌面应用, 2 个子进程 (collector + Next.js), 5 个主要界面状态

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

项目 constitution.md 尚未配置（仍为模板占位符），无治理约束需要检查。

## Project Structure

### Documentation (this feature)

```text
specs/004-electron-desktop-app/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

```text
apps/desktop/                    # Electron 桌面应用
├── package.json                 # Electron 依赖和构建脚本
├── electron-builder.yml         # 打包配置 (NSIS)
├── src/
│   ├── main/                    # Electron 主进程
│   │   ├── index.ts             # 入口：app 生命周期、单实例锁
│   │   ├── window.ts            # BrowserWindow 管理（创建、恢复位置）
│   │   ├── tray.ts              # 系统托盘（图标、菜单、状态指示）
│   │   ├── process-manager.ts   # 子进程管理（启动/停止/重启 collector & Next.js）
│   │   ├── autostart.ts         # 开机自启配置
│   │   ├── updater.ts           # 版本检查（不含自动更新）
│   │   └── logger.ts            # 日志管理（文件写入、轮转）
│   ├── preload/
│   │   └── index.ts             # contextBridge 暴露 IPC 接口给 renderer
│   └── shared/
│       └── types.ts             # 主进程和 preload 共享类型
├── resources/
│   ├── icon.ico                 # 应用图标
│   └── tray-icon.ico            # 托盘图标
└── scripts/
    ├── build-collector.py       # PyInstaller 打包 collector.exe
    └── build-web.js             # Next.js standalone 构建脚本

packages/collector/              # Python 后端
apps/web/                        # Next.js 前端（需添加设置页面、日志查看页面）
```

**Structure Decision**: 使用 `apps/desktop/` 作为 Electron 主应用，管理 `packages/collector/` 采集器和 `apps/web/` Next.js standalone 服务。Electron 是产品入口，Web 和采集器是被管理的模块。

## Complexity Tracking

无 constitution 违规需要记录。
