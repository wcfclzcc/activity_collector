# Activity Collector

Activity Collector 是一个本地优先的个人电脑活动记录和分析工具。Electron 是桌面产品主入口，Web 模块提供 AI 分析界面，Python 采集器负责后台数据采集。

## Project Layout

```text
.
├── apps/
│   ├── desktop/          # Electron 主应用：托盘、窗口、进程管理、打包
│   └── web/              # Next.js Activity Intelligence Web/Agent UI
├── packages/
│   └── collector/        # Python activity_collector 采集器包
├── data/                 # SQLite 数据库，默认 data/activity.sqlite
├── captures/             # 截图输出
├── logs/                 # 采集器日志
└── specs/                # Spec Kit 规格与计划
```

旧的顶层平级模块已经收敛为 `apps/*` 和 `packages/*`：桌面应用是产品入口，Web 和采集器是被它管理的模块。

## Setup

```bash
python -m venv .venv
. .venv/Scripts/activate
pip install -r requirements.txt
pip install -e .

npm --prefix apps/web install --legacy-peer-deps
npm --prefix apps/desktop install
```

Web 环境变量在 `apps/web/.env.local` 中配置，默认只需要指向仓库根目录的数据：

```env
DATABASE_PATH=../../data/activity.sqlite
CAPTURE_ROOT=../../captures
```

LLM API Key、模型、Base URL、温度和工具轮次在桌面端设置页配置，保存到 `%APPDATA%\activity-intelligence\llm.config.json`。

## Common Commands

从仓库根目录运行：

```bash
npm run install:all      # 安装 Python editable 包、Web 依赖、Desktop 依赖
npm run dev              # 启动 Electron，Electron 会拉起 Web 和采集器
npm run dev:web          # 只启动 Next.js Web
npm run build            # 构建采集器、Web standalone 和 Electron 安装包
npm run package          # build 的别名，用于打包发行
npm run build:web        # 只构建 Web
npm run build:collector  # 只构建采集器 exe
npm run typecheck        # Desktop + Web TypeScript 检查
npm run check            # Web Biome 检查
npm run doctor           # 检查本地工具链、依赖和关键路径
npm run clean            # 清理构建产物
npm run clean:all        # 清理构建产物、node_modules 和旧布局残留
```

根目录脚本由 `scripts/` 下的 Node `.mjs` 脚本实现：

- `scripts/dev.mjs`：本地开发启动，缺依赖时自动安装缺失依赖。
- `scripts/build.mjs`：固定构建顺序为 collector -> web -> desktop。
- `scripts/install.mjs`：统一安装 Python editable 包和 Node 依赖。
- `scripts/doctor.mjs`：检查 Node、npm、Python、Electron、目录结构和 Python import。
- `scripts/clean.mjs`：清理 `.next`、`dist`、`release` 等构建产物。

采集器也可以单独运行：

```bash
python -m activity_collector.cli run
python -m activity_collector.cli run --once
python -m activity_collector.cli init-db
```

从仓库根目录直接运行 Python 模块需要先执行 `pip install -e .`；开发时也可以进入 `packages/collector` 后执行相同命令。

## Runtime Data

开发模式默认输出位置：

- 数据库：`data/activity.sqlite`
- 截图：`captures/YYYY-MM-DD/*.jpg`
- 日志：`logs/collector.log`

打包安装后的默认数据目录是 `%LOCALAPPDATA%\Activity Intelligence`，也可以在桌面端设置页改成用户选择的目录。应用会从数据目录派生：

- 数据库：`<数据目录>\data\activity.sqlite`
- 截图：`<数据目录>\captures\YYYY-MM-DD\*.jpg`
- 采集器日志：`<数据目录>\logs\collector.log`
- 桌面端日志：`%APPDATA%\Activity Intelligence\logs\main.log`
- 采集器配置：`%APPDATA%\Activity Intelligence\activity_collector.config.json`

Electron 会向 Web 和采集器传入同一组解析后的数据库、截图和日志绝对路径，避免采集器写入目录与 Web 读取目录不一致。旧版 `%APPDATA%\activity-intelligence\activity_collector.config.json` 会在新配置不存在时被自动读取并迁移到新的配置目录。
