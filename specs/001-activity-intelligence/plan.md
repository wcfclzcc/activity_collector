# Implementation Plan: 活动智能分析 Agent 系统

**Branch**: `master` | **Date**: 2026-06-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-activity-intelligence/spec.md`

## Summary

基于现有 activity_collector 采集层和 activity_intelligence 分析层，扩展 Agent 工具能力。当前系统已有 6 个只读工具（resolve_time_range、get_activity_profile、get_top_windows、get_timeline、search_topic、get_evidence），需新增检索类工具（getBrowserContext、getDevContext）、处理类工具（ocrScreenshots、deduplicateScreenshots、clusterTimeline、extractTextContext）、分析类工具（identifyProject、detectOpenTasks、analyzeFocusTime、reconstructWorkSession）、生成类工具（generateDailyReport、generateProjectProgress、generateBlogDraft、generateTaskReview），并增加缓存层、证据回溯和隐私安全能力。

## Technical Context

**Language/Version**: Python >=3.10

**Primary Dependencies**: pywin32>=306, mss>=9.0.1, Pillow>=10.0.0, ImageHash>=4.3.1, uiautomation>=2.0.20, langgraph>=0.2, langchain-openai>=0.2, pydantic>=2.7

**Storage**: SQLite (data/activity.sqlite, ~119MB), 本地文件系统 (captures/ 截图目录)

**Testing**: pytest (项目标准)

**Target Platform**: Windows 桌面

**Project Type**: desktop-app (CLI 工具)

**Performance Goals**: getTimeline 工具 <3 秒（几万条事件），日报生成 <2 分钟，缓存命中响应 <5 秒

**Constraints**: 本地优先存储，个人工具无需多用户权限，数据永久保留

**Scale/Scope**: 单用户，一天几万条事件，~119MB 数据库

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitution 文件仍为模板状态（未填写具体原则），无特定 gate 需要检查。

## Project Structure

### Documentation (this feature)

```text
specs/001-activity-intelligence/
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
activity_collector/          # 采集层 (已有，不修改)
├── __init__.py
├── config.py
├── models.py
├── db.py
├── window.py
├── capture.py
├── interaction.py
├── uia_analyzer.py
├── uia_mapper.py
├── agent.py
└── cli.py

activity_intelligence/       # 分析层 (本次扩展)
├── __init__.py
├── agent.py                 # Agent 调度 (扩展工具注册)
├── cli.py                   # CLI 入口
├── llm.py                   # LLM 客户端工厂
├── langchain_tools.py       # LangChain 工具适配 (扩展)
├── tools.py                 # ActivityTools (扩展工具集)
├── repository.py            # SQLite 只读查询 (扩展)
├── models.py                # 数据模型 (扩展)
├── time_parser.py           # 中文时间解析
├── topic.py                 # 主题抽取与活动分类
├── intent.py                # 意图识别
├── composer.py              # 确定性 Markdown 生成 (扩展)
├── serializers.py           # JSON 序列化
├── prompts.py               # 提示词模板 (扩展)
├── cache.py                 # 新增: 缓存管理
├── privacy.py               # 新增: 隐私脱敏
├── ocr.py                   # 新增: OCR 工具
├── project.py               # 新增: 项目识别
├── task_detector.py         # 新增: 待办检测
├── focus_analyzer.py        # 新增: 专注时间分析
├── session_reconstructor.py # 新增: 工作会话重建
└── report_generator.py      # 新增: 报告生成
```

**Structure Decision**: 在现有 activity_intelligence 包内扩展，新增模块按功能职责拆分。不修改 activity_collector 采集层。
