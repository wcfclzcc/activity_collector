# Activity Intelligence

个人电脑工作记忆系统 - AI 助手前端

## 功能特性

- 🤖 **AI Agent**: 自然语言提问，智能分析电脑使用数据
- 📊 **工具调用**: 20+ 个数据分析工具，覆盖日报、项目进度、遗忘事项等
- 🔄 **流式输出**: 实时显示 Agent 思考过程
- 📝 **Markdown 渲染**: 格式化展示分析结果
- 📸 **截图证据**: 支持截图预览和放大查看
- 📚 **历史记录**: 保存和查看对话历史

## 技术栈

- **框架**: Next.js 16 (App Router)
- **语言**: TypeScript 5.6+
- **AI**: Vercel AI SDK 6
- **数据库**: SQLite (better-sqlite3 + Drizzle ORM)
- **OCR**: Tesseract.js
- **样式**: Tailwind CSS 4

## 快速开始

### 1. 安装依赖

```bash
cd apps/web
npm install --legacy-peer-deps
```

### 2. 配置环境变量

```bash
cp .env.example .env.local
```

编辑 `.env.local`：

```env
DATABASE_PATH=../../data/activity.sqlite
CAPTURE_ROOT=../../captures
```

LLM API Key、模型和 Base URL 在桌面端设置页配置，不再写入 `.env.local`。

### 3. 运行数据库迁移

```bash
npm run db:migrate
```

### 4. 启动开发服务器

```bash
npm run dev
```

访问 http://localhost:3002

## 项目结构

```
apps/web/
├── app/                  # Next.js 页面和 API
├── components/           # UI 组件
├── lib/                  # 核心逻辑
│   ├── ai/              # Agent 调度
│   ├── db/              # 数据库操作
│   └── tools/           # 20+ 个工具
├── types/               # TypeScript 类型
└── tests/               # 测试
```

## 可用工具

### 检索类
- `resolve_time_range` - 解析时间范围
- `get_activity_profile` - 获取数据概览
- `get_top_windows` - 获取高权重窗口
- `get_timeline` - 获取活动时间线
- `search_topic` - 搜索主题
- `get_evidence` - 获取证据
- `getBrowserContext` - 获取浏览器上下文
- `getDevContext` - 获取开发上下文

### 处理类
- `ocrScreenshots` - 截图 OCR
- `deduplicateScreenshots` - 截图去重
- `clusterTimeline` - 时间线聚合
- `extractTextContext` - 提取文本上下文

### 分析类
- `identifyProject` - 项目识别
- `detectOpenTasks` - 待办检测
- `analyzeFocusTime` - 专注时间分析
- `reconstructWorkSession` - 工作会话重建

### 生成类
- `generateDailyReport` - 生成日报
- `generateProjectProgress` - 项目进度报告
- `generateBlogDraft` - 技术博客草稿
- `generateTaskReview` - 待办回顾

## Planner-first 验证

Planner-first 架构要求所有活动数据分析请求先进入统一 Planner，再按 `quick`、`recipe` 或 `custom` 路线执行。建议验证场景见 [../../specs/006-planner-first-agent/quickstart.md](../../specs/006-planner-first-agent/quickstart.md)。

## 常用命令

```bash
npm run dev           # 启动开发服务器
npm run build         # 构建生产版本
npm run start         # 启动生产服务器
npm run db:migrate    # 运行迁移
npm run check         # 代码检查
npm run fix           # 自动修复
```

## License

MIT
