# Implementation Plan: Activity Intelligence TypeScript 重写

**Branch**: `003-activity-intelligence-js` | **Date**: 2026-06-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/003-activity-intelligence-js/spec.md`

## Summary

将 Python 的 `activity_intelligence` 模块完全重写为 TypeScript，基于 `chatbot/` 项目结构创建 Next.js Web 模块 `apps/web/`。该 Web 模块由 Electron 主应用 `apps/desktop/` 管理，Python 采集器位于 `packages/collector/`。使用 Vercel AI Gateway 调用 LLM，Tesseract.js 实现 OCR，对话历史存储在 SQLite 新表中。

## Technical Context

**Language/Version**: TypeScript 5.6+, Node.js 22+

**Primary Dependencies**: Next.js 16, AI SDK 6, Drizzle ORM, better-sqlite3, Tesseract.js, react-markdown, shiki

**Storage**: SQLite (activity.sqlite)，新增 conversations/messages 表

**Testing**: Playwright (参考 chatbot/)

**Target Platform**: Web (桌面 + 移动)

**Project Type**: web-app (Next.js App Router)

**Performance Goals**: getTimeline <3 秒，流式渲染延迟 <500ms，历史加载 <2 秒

**Constraints**: 本地优先，个人工具，中文界面

**Scale/Scope**: 单用户，一天几万条事件，~119MB 数据库

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitution 文件仍为模板状态（未填写具体原则），无特定 gate 需要检查。

## Project Structure

### Documentation (this feature)

```text
specs/003-activity-intelligence-js/
├── spec.md              # 功能规格
├── plan.md              # 本文件
├── research.md          # Phase 0 输出
├── data-model.md        # Phase 1 输出
├── quickstart.md        # Phase 1 输出
├── contracts/           # Phase 1 输出
└── tasks.md             # Phase 2 输出 (由 /speckit-tasks 生成)
```

### Source Code (repository root)

```text
apps/web/                       # Next.js Web/Agent UI 模块
├── package.json
├── next.config.ts
├── tsconfig.json
├── drizzle.config.ts
├── .env.example
│
├── app/                        # Next.js App Router
│   ├── layout.tsx
│   ├── globals.css
│   ├── (chat)/
│   │   ├── layout.tsx
│   │   ├── page.tsx            # 主聊天页面
│   │   ├── chat/[id]/
│   │   │   └── page.tsx        # 单个对话页面
│   │   └── api/
│   │       ├── chat/
│   │       │   └── route.ts    # Agent API (SSE 流式)
│   │       ├── history/
│   │       │   └── route.ts    # 历史对话 API
│   │       └── screenshots/
│   │           └── route.ts    # 截图访问 API
│   └── history/
│       └── page.tsx            # 历史记录页面
│
├── components/                 # UI 组件
│   ├── ui/                     # 基础 UI 组件（复用 chatbot/）
│   ├── chat/                   # 聊天相关组件
│   │   ├── messages.tsx
│   │   ├── message-reasoning.tsx
│   │   ├── tool-call.tsx
│   │   ├── multimodal-input.tsx
│   │   └── sidebar-history.tsx
│   └── ai-elements/            # AI 元素组件（复用 chatbot/）
│       ├── reasoning.tsx
│       ├── tool.tsx
│       ├── code-block.tsx
│       └── shimmer.tsx
│
├── lib/                        # 核心库
│   ├── ai/                     # AI 相关
│   │   ├── models.ts           # 模型配置
│   │   ├── prompts.ts          # 提示词模板
│   │   └── agent.ts            # Agent 调度逻辑
│   ├── db/                     # 数据库
│   │   ├── schema.ts           # Drizzle schema
│   │   ├── migrate.ts          # 迁移脚本
│   │   └── queries.ts          # 查询函数
│   ├── tools/                  # 工具层（20+ 个工具）
│   │   ├── index.ts            # 工具注册
│   │   ├── resolve-time-range.ts
│   │   ├── get-timeline.ts
│   │   ├── search-events.ts
│   │   ├── get-screenshots.ts
│   │   ├── cluster-timeline.ts
│   │   ├── detect-open-tasks.ts
│   │   ├── generate-daily-report.ts
│   │   ├── ocr-screenshots.ts
│   │   └── ...                 # 其他工具
│   ├── repository.ts           # SQLite 数据访问层
│   ├── time-parser.ts          # 中文时间解析器
│   ├── ocr.ts                  # Tesseract.js OCR 封装
│   ├── cache.ts                # 缓存管理
│   └── utils.ts                # 工具函数
│
├── types/                      # TypeScript 类型定义
│   ├── activity.ts             # 活动相关类型
│   ├── tools.ts                # 工具类型
│   └── conversation.ts         # 对话类型
│
└── tests/                      # 测试
    ├── unit/                   # 单元测试
    └── integration/            # 集成测试
```

**Structure Decision**: 使用应用/包分层结构。Electron 主应用位于 `apps/desktop/`，Next.js Web/Agent UI 位于 `apps/web/`，Python 采集器位于 `packages/collector/`。桌面应用是产品入口，Web 和采集器是由其管理的模块；Web 仍参考 `chatbot/` 的 App Router 结构，复用其 UI 组件和布局模式。

## Complexity Tracking

> 无 Constitution 违规需要 justify。
