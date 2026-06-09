# Data Model: Electron Windows 桌面客户端

**Branch**: `004-electron-desktop-app` | **Date**: 2026-06-04

## 概述

桌面客户端本身不引入新的持久化数据模型（用户数据已由 SQLite 管理），但需要定义应用配置、进程状态和 IPC 通信的数据结构。

## 应用配置 (AppConfig)

持久化到 `%APPDATA%/activity-intelligence/config.json`

```typescript
interface AppConfig {
  // 应用版本（用于升级迁移）
  version: string;

  // 窗口状态
  window: {
    x?: number;          // 窗口 X 坐标
    y?: number;          // 窗口 Y 坐标
    width: number;       // 窗口宽度，默认 1200
    height: number;      // 窗口高度，默认 800
    maximized: boolean;  // 是否最大化
  };

  // 采集器配置
  collector: {
    enabled: boolean;    // 是否自动启动采集
    dataDir: string;     // 数据目录路径
  };

  // Web 服务配置
  web: {
    port: number;        // Next.js 服务端口（首次启动自动分配后固定）
  };

  // 用户偏好
  preferences: {
    autoLaunch: boolean; // 开机自启
    minimizeToTray: boolean; // 关闭时最小化到托盘（默认 true）
    logLevel: 'debug' | 'info' | 'warn' | 'error';
  };
}
```

**默认值**:
```json
{
  "version": "1.0.0",
  "window": {
    "width": 1200,
    "height": 800,
    "maximized": false
  },
  "collector": {
    "enabled": true,
    "dataDir": "%APPDATA%/activity-intelligence/data"
  },
  "web": {
    "port": 13000
  },
  "preferences": {
    "autoLaunch": false,
    "minimizeToTray": true,
    "logLevel": "info"
  }
}
```

## 进程状态 (ProcessState)

运行时内存状态，不持久化

```typescript
type ProcessStatus = 'starting' | 'running' | 'paused' | 'error' | 'stopped';

interface ProcessState {
  name: string;              // 'collector' | 'nextjs'
  status: ProcessStatus;
  pid?: number;              // 进程 ID
  port?: number;             // Next.js 端口（仅 nextjs）
  uptime: number;            // 运行时长（毫秒）
  restartCount: number;      // 重启次数
  lastError?: string;        // 最近错误信息
  lastErrorTime?: number;    // 最近错误时间戳
}
```

**状态转换**:

```
                    ┌──────────┐
                    │ starting │
                    └────┬─────┘
                         │ 启动成功
                         ▼
         ┌──────────┐ ◄─┤ ┌──────────┐
         │  paused  │   │ │ running  │
         └──────────┘   │ └──────────┘
                │       │        │
                │ 恢复  │        │ 崩溃/错误
                └───────┘        ▼
                          ┌──────────┐
                          │  error   │
                          └──────────┘
                                │
                                │ 超过最大重启次数
                                ▼
                          ┌──────────┐
                          │ stopped  │
                          └──────────┘
```

## 托盘状态 (TrayState)

```typescript
type TrayIconState = 'running' | 'paused' | 'error';
```

与 ProcessState 的映射：
- `running`: collector 和 nextjs 均为 running
- `paused`: collector 为 paused
- `error`: 任一进程为 error 或 stopped

## IPC 消息定义

主进程 ↔ Renderer 进程通信协议

### 主进程 → Renderer (事件)

```typescript
interface MainToRendererEvents {
  // 进程状态变更
  'process:status-change': (state: ProcessState) => void;

  // 托盘操作
  'tray:toggle-collection': () => void;

  // 日志流
  'log:entry': (entry: LogEntry) => void;

  // 版本信息
  'update:available': (info: { version: string; downloadUrl: string }) => void;
}
```

### Renderer → 主进程 (调用)

```typescript
interface RendererToMainCalls {
  // 进程控制
  'collector:start': () => ProcessState;
  'collector:stop': () => ProcessState;
  'collector:restart': () => ProcessState;
  'collector:status': () => ProcessState;

  // 配置管理
  'config:get': () => AppConfig;
  'config:update': (patch: Partial<AppConfig>) => AppConfig;

  // 窗口控制
  'window:minimize-to-tray': () => void;

  // 日志
  'log:get-recent': (count: number) => LogEntry[];

  // 版本
  'app:version': () => string;
  'app:check-update': () => { version: string; downloadUrl: string } | null;
}
```

## 日志条目 (LogEntry)

```typescript
interface LogEntry {
  timestamp: number;       // Unix 时间戳
  level: 'debug' | 'info' | 'warn' | 'error';
  source: 'main' | 'collector' | 'nextjs';
  message: string;
  details?: unknown;       // 可选的附加数据
}
```

## 用户数据目录结构

```
%APPDATA%/activity-intelligence/
├── config.json              # 应用配置 (AppConfig)
├── data/
│   └── activity.sqlite      # 活动数据库（由 collector 管理）
├── captures/
│   └── YYYY-MM-DD/          # 按日期组织的截图
│       └── YYYYMMDD_HHMMSS_pid.jpg
└── logs/
    ├── main.log             # Electron 主进程日志
    ├── collector.log        # collector.exe 输出日志
    ├── nextjs.log           # Next.js 服务输出日志
    └── main.log.1           # 轮转日志（保留最近 7 天）
```
