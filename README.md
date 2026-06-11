# Activity Collector

Activity Collector 是一个本地优先的 Windows 桌面活动记录与分析工具。它会在本机采集窗口、应用、浏览器、截图和交互信息，并通过本地桌面应用里的 AI 对话界面帮助你回顾工作内容、生成日报、分析时间分布和查找上下文。

## 主要功能

- 后台记录当前窗口、应用名称、窗口标题、浏览器访问记录和交互摘要。
- 按时间保存关键截图，并支持在分析结果中引用相关截图。
- 在桌面端启动和管理采集器、Web 分析界面和本地数据目录。
- 使用 SQLite 在本地保存活动数据、截图索引、对话历史和分析缓存。
- 通过可配置的 OpenAI 兼容接口调用 LLM，生成日报、周报、任务回顾和项目进展总结。

## 隐私提醒

这个项目会处理高度敏感的个人数据，包括截图、窗口标题、浏览器 URL、应用名称、UI 元数据、交互摘要、日志和 LLM 配置。项目按本地优先方式设计，运行数据默认保存在你的电脑上。

## 项目结构

```text
.
├── apps/
│   ├── desktop/          # Electron 桌面端，负责窗口、托盘、进程管理和打包
│   └── web/              # Next.js 分析界面和 AI 对话 API
├── packages/
│   └── collector/        # Python 活动采集器
├── scripts/              # 根目录开发、安装、构建和清理脚本
├── specs/                # 功能规格和实现计划
├── requirements.txt      # Python 依赖
└── package.json          # 工作区脚本入口
```

运行后会在本地生成 `data/`、`captures/` 和 `logs/` 等目录，这些目录已被 `.gitignore` 排除。

## 环境要求

- Windows 10/11
- Node.js 22+
- npm 10+
- Python 3.10+

完整采集能力依赖 Windows 桌面环境；在其他系统上可以参考代码，但无法完整运行采集器和桌面端能力。

## 安装

在仓库根目录执行：

```bash
python -m venv .venv
. .venv/Scripts/activate
pip install -r requirements.txt
pip install -e .

npm run install:all
```

`npm run install:all` 会安装 Web 和桌面端依赖，并确保 Python 采集器以 editable 模式安装。

## 运行

启动完整桌面应用：

```bash
npm run dev
```

Electron 会启动桌面窗口，并拉起 Next.js Web 服务和 Python 采集器。

只启动 Web 分析界面：

```bash
npm run dev:web
```

单独运行采集器：

```bash
python -m activity_collector.cli run
python -m activity_collector.cli run --once
python -m activity_collector.cli init-db
```

## LLM 配置

LLM API Key、模型、Base URL、温度和工具轮次在桌面端设置页配置。配置会保存到本机用户配置目录，不应提交到 Git。

Web 开发模式也可以使用 `apps/web/.env.local` 指定本地数据路径：

```env
DATABASE_PATH=../../data/activity.sqlite
CAPTURE_ROOT=../../captures
```

仓库只保留 `apps/web/.env.example` 作为示例配置。

## 常用命令

```bash
npm run install:all      # 安装 Python、Web、Desktop 依赖
npm run dev              # 启动完整桌面应用
npm run dev:web          # 只启动 Next.js Web
npm run build            # 构建采集器、Web standalone 和 Electron 安装包
npm run package          # build 的别名
npm run build:web        # 只构建 Web
npm run build:collector  # 只构建采集器 exe
npm run typecheck        # Desktop + Web TypeScript 检查
npm run check            # Web Biome 检查
npm run test:web         # Web 测试
npm run test:desktop     # Desktop 测试
npm run doctor           # 检查本地工具链、依赖和关键路径
npm run clean            # 清理构建产物
npm run clean:all        # 清理构建产物、node_modules 和历史构建产物
```

## 运行数据位置

开发模式默认使用：

- 数据库：`data/activity.sqlite`
- 截图：`captures/YYYY-MM-DD/*.jpg`
- 日志：`logs/collector.log`

打包安装后默认使用 `%LOCALAPPDATA%\Activity Intelligence` 作为数据目录。桌面端设置页可以修改数据目录。

常见运行数据包括：

- 数据库：`<数据目录>\data\activity.sqlite`
- 截图：`<数据目录>\captures\YYYY-MM-DD\*.jpg`
- 采集器日志：`<数据目录>\logs\collector.log`
- 桌面端日志：`%APPDATA%\Activity Intelligence\logs\main.log`
- 采集器配置：`%APPDATA%\Activity Intelligence\activity_collector.config.json`
- LLM 配置：本机用户配置目录下的 `llm.config.json`

## 开源前检查

提交前建议执行：

```bash
git status --short
git ls-files | rg '(data|captures|logs|egg-info|\.env|node_modules|dist|\.next|sqlite)' | rg -v '^apps/web/\.env\.example$'
```

如果第二条命令有输出，逐项确认它是否应该被 Git 跟踪。

## 贡献

开发、测试和 Pull Request 规则见 [CONTRIBUTING.md](CONTRIBUTING.md)。安全问题和隐私风险报告方式见 [SECURITY.md](SECURITY.md)。

## 许可证

本项目使用 [MIT 许可证](LICENSE)。
