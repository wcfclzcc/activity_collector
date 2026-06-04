# Quickstart: Activity Intelligence

**Date**: 2026-06-02
**Feature**: 003-activity-intelligence-js

## 前置条件

- Node.js 22+
- pnpm 10+
- 已有 activity_collector 采集的 SQLite 数据库
- 已有 captures/ 截图目录

## 快速开始

### 1. 安装依赖

```bash
cd activity-intelligence
pnpm install
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env.local`：

```bash
cp .env.example .env.local
```

编辑 `.env.local`：

```env
# 数据库路径（activity_collector 采集的数据）
DATABASE_PATH=../data/activity.sqlite

# 截图目录
CAPTURE_ROOT=../captures

# LLM 配置（复用 chatbot/ 的 AI Gateway）
OPENAI_API_KEY=your_api_key_here
AI_GATEWAY_API_KEY=your_gateway_key_here

# 可选：指定模型
DEFAULT_MODEL=deepseek/deepseek-chat
```

### 3. 运行数据库迁移

```bash
pnpm db:migrate
```

这会：
- 检查现有 SQLite 数据库
- 创建 conversations、messages、analysis_cache 表（如果不存在）

### 4. 启动开发服务器

```bash
pnpm dev
```

访问 http://localhost:3000

### 5. 使用

1. 在输入框输入问题，例如：
   - "生成今天的日报"
   - "最近3天我做了什么？"
   - "5-18到5-21的周报"

2. 观察 Agent 的思考过程：
   - 时间范围解析
   - 工具调用（getTimeline、searchEvents 等）
   - 最终答案生成

3. 查看历史记录：
   - 点击侧边栏的历史记录
   - 查看之前的对话

## 项目结构

```
activity-intelligence/
├── app/                  # Next.js 页面和 API
├── components/           # UI 组件
├── lib/                  # 核心逻辑
│   ├── ai/              # Agent 调度
│   ├── db/              # 数据库操作
│   ├── tools/           # 20+ 个工具
│   └── utils/           # 工具函数
├── types/               # TypeScript 类型
└── tests/               # 测试
```

## 常用命令

```bash
# 开发
pnpm dev              # 启动开发服务器
pnpm build            # 构建生产版本
pnpm start            # 启动生产服务器

# 数据库
pnpm db:migrate       # 运行迁移
pnpm db:studio        # 打开 Drizzle Studio
pnpm db:push          # 推送 schema 变更

# 测试
pnpm test             # 运行测试
pnpm test:ui          # 打开测试 UI

# 代码质量
pnpm check            # 运行 Biome 检查
pnpm fix              # 自动修复
```

## 故障排除

### 数据库连接失败

检查 `DATABASE_PATH` 是否指向正确的 SQLite 文件。

### 截图无法显示

检查 `CAPTURE_ROOT` 是否指向正确的 captures/ 目录。

### LLM 调用失败

检查 `OPENAI_API_KEY` 或 `AI_GATEWAY_API_KEY` 是否正确配置。

### OCR 识别失败

Tesseract.js 会在首次使用时下载语言包（约 20MB），需要网络连接。

## 下一步

- 阅读 [API 文档](contracts/api.md) 了解接口详情
- 阅读 [数据模型](data-model.md) 了解数据结构
- 查看 [实现计划](plan.md) 了解技术细节
