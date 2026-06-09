# Quickstart: Electron Windows 桌面客户端

**Branch**: `004-electron-desktop-app` | **Date**: 2026-06-04

## 前置条件

- Windows 10/11 (x64)
- Node.js 20+
- Python 3.11+
- pnpm (推荐) 或 npm

## 开发环境搭建

### 1. 克隆项目

```bash
git clone <repo-url>
cd activity_collector
```

### 2. 安装 Python 依赖并测试 collector

```bash
cd activity_collector
python -m venv .venv
.venv\Scripts\activate
pip install -e .
python -m activity_collector.cli --help
```

### 3. 安装 Next.js 依赖

```bash
cd apps/web
pnpm install
```

### 4. 安装 Electron 依赖

```bash
cd apps/desktop
npm install
```

### 5. 启动开发模式

```bash
cd apps/desktop
npx tsx scripts/dev.ts
```

此命令会：
- 启动 Next.js 开发服务器
- 启动 Electron 主进程（开发模式）
- 自动打开主窗口

## 构建打包

### 1. 打包 collector.exe

```bash
cd apps/desktop
pnpm build:collector
```

输出: `apps/desktop/dist/collector/activity-collector.exe`

### 2. 构建 Next.js standalone

```bash
cd apps/desktop
pnpm build:web
```

输出: `apps/web/.next/standalone/`

### 3. 构建 Electron 安装包

```bash
cd apps/desktop
pnpm build
```

输出: `apps/desktop/release/Activity Intelligence-1.0.0-Setup.exe`

## 项目结构

```
activity_collector/
├── packages/
│   └── collector/               # Python 后端
│   ├── cli.py                   # CLI 入口
│   ├── collector.py             # 采集器核心
│   └── ...
├── apps/
│   ├── web/                     # Next.js 前端
│   ├── app/                     # Next.js App Router
│   ├── lib/                     # 工具库
│   └── ...
│   └── desktop/                 # Electron 桌面应用
│   ├── src/
│   │   ├── main/                # 主进程
│   │   │   ├── index.ts         # 入口
│   │   │   ├── window.ts        # 窗口管理
│   │   │   ├── tray.ts          # 系统托盘
│   │   │   ├── process-manager.ts # 子进程管理
│   │   │   ├── autostart.ts     # 开机自启
│   │   │   ├── updater.ts       # 版本检查
│   │   │   └── logger.ts        # 日志管理
│   │   ├── preload/
│   │   │   └── index.ts         # contextBridge
│   │   └── shared/
│   │       └── types.ts         # 共享类型
│   ├── resources/
│   │   ├── icon.ico             # 应用图标
│   │   └── tray-*.ico           # 托盘图标
│   ├── scripts/
│   │   ├── build-collector.py   # PyInstaller 打包脚本
│   │   └── build-web.js         # Next.js 构建脚本
│   ├── package.json
│   ├── electron-builder.yml     # 打包配置
│   └── tsconfig.json
└── specs/
    └── 004-electron-desktop-app/ # 本功能规范
```

## 关键开发命令

| 命令 | 说明 |
|------|------|
| `pnpm dev` | 启动开发模式（Next.js + Electron） |
| `pnpm build:collector` | 打包 collector.exe |
| `pnpm build:web` | 构建 Next.js standalone |
| `pnpm build` | 构建 Electron 安装包 |
| `pnpm lint` | 代码检查 |
| `pnpm test` | 运行测试 |

## 常见问题

### collector.exe 启动失败

- 检查 `%APPDATA%/activity-intelligence/logs/collector.log`
- 确认 Windows Defender 没有拦截
- 尝试手动运行 `dist/collector/activity-collector.exe` 查看错误

### Next.js 服务端口被占用

- 应用会自动尝试下一个可用端口
- 检查 `%APPDATA%/activity-intelligence/config.json` 中的 `web.port` 配置

### 开发模式下 collector 路径

- 开发模式下在 `packages/collector` 中调用 `python -m activity_collector.cli`
- 打包后调用 `dist/collector/activity-collector.exe`
