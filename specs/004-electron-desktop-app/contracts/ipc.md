# IPC API Contracts

**Branch**: `004-electron-desktop-app` | **Date**: 2026-06-04

## 概述

Electron 主进程与 Renderer 进程通过 IPC 通信。所有 API 通过 `contextBridge` 暴露到 `window.electron` 命名空间。

## 安全模型

- `contextIsolation: true` — Renderer 进程无法直接访问 Node.js API
- `nodeIntegration: false` — 禁用 Node.js 集成
- 所有 IPC 通过 `ipcMain.handle` / `ipcRenderer.invoke` 模式（请求-响应）
- 事件通知通过 `ipcMain.on` / `webContents.send` 模式

## API 列表

### 进程控制

#### `collector:start`

启动 collector.exe 子进程。

```
请求: 无参数
响应: ProcessState
错误: { code: 'ALREADY_RUNNING' | 'START_FAILED', message: string }
```

#### `collector:stop`

停止 collector.exe 子进程。

```
请求: 无参数
响应: ProcessState
错误: { code: 'NOT_RUNNING', message: string }
```

#### `collector:restart`

重启 collector.exe 子进程。

```
请求: 无参数
响应: ProcessState
错误: { code: 'START_FAILED', message: string }
```

#### `collector:status`

获取 collector 当前状态。

```
请求: 无参数
响应: ProcessState
```

### 配置管理

#### `config:get`

获取完整应用配置。

```
请求: 无参数
响应: AppConfig
```

#### `config:update`

部分更新应用配置。

```
请求: Partial<AppConfig>
响应: AppConfig  (合并后的完整配置)
错误: { code: 'VALIDATION_ERROR', message: string, fields: string[] }
```

**合并规则**: 浅合并（shallow merge），仅更新提供的顶层字段。

### 窗口控制

#### `window:minimize-to-tray`

将窗口最小化到系统托盘。

```
请求: 无参数
响应: void
```

### 日志

#### `log:get-recent`

获取最近 N 条日志条目。

```
请求: count: number (默认 100，最大 1000)
响应: LogEntry[]
```

### 应用信息

#### `app:version`

获取应用版本号。

```
请求: 无参数
响应: string (语义化版本号，如 "1.0.0")
```

#### `app:check-update`

检查是否有新版本可用。

```
请求: 无参数
响应: { version: string, downloadUrl: string } | null
说明: 返回 null 表示已是最新版本
```

## 事件通知

### `process:status-change`

进程状态变更时触发。

```
数据: ProcessState
触发时机: 进程启动、停止、崩溃、重启时
```

### `tray:toggle-collection`

用户通过托盘菜单切换采集状态。

```
数据: 无
触发时机: 用户点击托盘菜单"暂停采集"/"继续采集"
```

### `log:entry`

新日志条目产生时触发。

```
数据: LogEntry
触发时机: 任何进程产生日志输出
注意: 高频事件，Renderer 端应做节流处理
```

## Preload 脚本接口

```typescript
// preload/index.ts 暴露的接口
interface ElectronAPI {
  collector: {
    start: () => Promise<ProcessState>;
    stop: () => Promise<ProcessState>;
    restart: () => Promise<ProcessState>;
    status: () => Promise<ProcessState>;
  };
  config: {
    get: () => Promise<AppConfig>;
    update: (patch: Partial<AppConfig>) => Promise<AppConfig>;
  };
  window: {
    minimizeToTray: () => Promise<void>;
  };
  log: {
    getRecent: (count?: number) => Promise<LogEntry[]>;
    onEntry: (callback: (entry: LogEntry) => void) => () => void;
  };
  app: {
    version: () => Promise<string>;
    checkUpdate: () => Promise<{ version: string; downloadUrl: string } | null>;
  };
  on: {
    processStatusChange: (callback: (state: ProcessState) => void) => () => void;
    toggleCollection: (callback: () => void) => () => void;
  };
}

// 全局声明
declare global {
  interface Window {
    electron: ElectronAPI;
  }
}
```
