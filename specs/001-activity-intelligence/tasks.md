# Tasks: 活动智能分析 Agent 系统

**Input**: Design documents from `/specs/001-activity-intelligence/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/tool-interfaces.md

**Organization**: Tasks are grouped by user story to enable independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

---

## Phase 1: Setup (项目初始化)

**Purpose**: 安装依赖，创建项目结构

- [x] T001 在 pyproject.toml 中添加 paddlepaddle 和 paddleocr 依赖
- [x] T002 在 activity_intelligence/ 目录下创建新模块文件：cache.py, privacy.py, ocr.py, project.py, task_detector.py, focus_analyzer.py, session_reconstructor.py, report_generator.py

---

## Phase 2: Foundational (基础层)

**Purpose**: 所有用户故事依赖的核心基础设施

**⚠️ CRITICAL**: 在此阶段完成前，不能开始任何用户故事的实现

### 数据模型

- [x] T003 [P] 在 activity_intelligence/models.py 中新增 CacheEntry dataclass
- [x] T004 [P] 在 activity_intelligence/models.py 中新增 ProjectConfig dataclass
- [x] T005 [P] 在 activity_intelligence/models.py 中新增 TaskDetection dataclass
- [x] T006 [P] 在 activity_intelligence/models.py 中新增 FocusBlock 和 FocusAnalysis dataclass
- [x] T007 [P] 在 activity_intelligence/models.py 中新增 WorkSession, DailyReport, ProjectProgressReport, BlogDraft, TaskReview dataclass

### 缓存层

- [x] T008 在 activity_intelligence/cache.py 中实现 CacheManager 类：create_cache_table() 创建 tool_result_cache 表，generate_cache_key() 计算 SHA1 缓存键，fetch() 查询缓存，upsert() 写入/更新缓存，invalidate() 失效缓存

### 隐私脱敏

- [x] T009 在 activity_intelligence/privacy.py 中实现 PrivacyFilter 类：mask_sensitive_text() 脱敏敏感文本，is_sensitive_app() 检查敏感应用黑名单，is_sensitive_domain() 检查敏感域名黑名单，filter_sensitive_data() 过滤发送给 LLM 的数据

### 工具注册

- [x] T010 在 activity_intelligence/tools.py 的 ActivityTools 类中注册新工具：为 getBrowserContext, getDevContext, ocrScreenshots, deduplicateScreenshots, clusterTimeline, extractTextContext, identifyProject, detectOpenTasks, analyzeFocusTime, reconstructWorkSession, generateDailyReport, generateProjectProgress, generateBlogDraft, generateTaskReview 添加工具方法骨架（返回 "not implemented" 占位）
- [x] T011 在 activity_intelligence/langchain_tools.py 中为所有新工具添加 LangChain StructuredTool 适配（Pydantic schema 定义）

**Checkpoint**: 基础层完成，可以开始用户故事实现

---

## Phase 3: User Story 1 - 生成日报 (Priority: P1) 🎯 MVP

**Goal**: 用户输入"生成今天的日报"，系统输出包含主要工作、时间分布、关键产出、未完成事项的中文日报，附带证据来源。

**Independent Test**: 运行 `activity-intelligence "生成今天的日报"`，验证输出包含完整日报结构。

### 实现

- [x] T012 [P] [US1] 在 activity_intelligence/ocr.py 中实现 OCREngine 类：init_engine() 初始化 PaddleOCR 单例，ocr_image() 对 PIL.Image 做 OCR 返回结构化结果（text, confidence），ocr_file() 对文件路径做 OCR
- [x] T013 [P] [US1] 在 activity_intelligence/task_detector.py 中实现 TaskDetector 类：TODO_KEYWORDS 和 DONE_KEYWORDS 关键词集合，scan_text() 扫描文本返回 TaskDetection 列表，_check_done_nearby() 邻近检查区分完成/未完成
- [x] T014 [P] [US1] 在 activity_intelligence/focus_analyzer.py 中实现 FocusAnalyzer 类：analyze() 方法基于窗口事件计算 FocusAnalysis，_build_focus_blocks() 构建专注块，_detect_distractions() 检测分心时段
- [x] T015 [US1] 在 activity_intelligence/repository.py 中扩展 ActivityRepository：新增 search_windows_by_process() 按进程名搜索窗口事件，新增 get_interaction_stats() 获取交互统计
- [x] T016 [US1] 在 activity_intelligence/tools.py 中实现 ocrScreenshots 工具：接收 screenshot_ids，先查缓存，未命中则调用 OCREngine，结果写入缓存
- [x] T017 [US1] 在 activity_intelligence/tools.py 中实现 deduplicateScreenshots 工具：基于 frames 表 phash 字段去重，复用 ImageHash 比较逻辑
- [x] T018 [US1] 在 activity_intelligence/tools.py 中实现 clusterTimeline 工具：在 repository.build_timeline() 基础上按 purpose 参数使用不同聚合策略（daily_report 模式按时间连续性+应用+窗口主题切分）
- [x] T019 [US1] 在 activity_intelligence/tools.py 中实现 extractTextContext 工具：从多种来源（window_title, keyboard, ocr 等）提取文本上下文
- [x] T020 [US1] 在 activity_intelligence/tools.py 中实现 detectOpenTasks 工具：调用 TaskDetector 扫描窗口标题和键盘文本，返回 TaskDetection 列表
- [x] T021 [US1] 在 activity_intelligence/tools.py 中实现 analyzeFocusTime 工具：调用 FocusAnalyzer 分析专注时间
- [x] T022 [US1] 在 activity_intelligence/report_generator.py 中实现 ReportGenerator 类：generate_daily_report() 组合时间线、活动片段、待办、专注时间生成 DailyReport
- [x] T023 [US1] 在 activity_intelligence/tools.py 中实现 generateDailyReport 工具：调用 ReportGenerator 生成日报，结果缓存
- [x] T024 [US1] 在 activity_intelligence/composer.py 中扩展 compose_daily_report()：将 DailyReport 渲染为中文 Markdown 格式
- [x] T025 [US1] 在 activity_intelligence/prompts.py 中更新 SYSTEM_PROMPT：添加日报生成相关的工具调用规则和输出格式指导
- [x] T026 [US1] 在 activity_intelligence/agent.py 中更新工具注册列表：将新工具添加到 LangGraph ReAct agent 的工具列表中
- [x] T027 [US1] 在 activity_intelligence/langchain_tools.py 中确保所有 US1 工具的 LangChain StructuredTool 适配完整

**Checkpoint**: 用户可以运行 `activity-intelligence "生成今天的日报"` 并获得完整日报输出

---

## Phase 4: User Story 2 - 分析项目进度 (Priority: P2)

**Goal**: 用户询问某个项目的最近进度，系统聚合相关活动生成进度报告。

**Independent Test**: 运行 `activity-intelligence "最近小程序项目进度怎么样？"`，验证输出包含项目进展、已完成内容、关键决策、遗留事项。

### 实现

- [x] T028 [P] [US2] 在 activity_intelligence/project.py 中实现 ProjectManager 类：load_config() 从 projects.json 加载项目配置，identify_project() 按优先级匹配项目（用户别名 > 文件路径 > 窗口标题/URL > 应用名），match_path_pattern() 路径模式匹配
- [x] T029 [US2] 在 activity_intelligence/repository.py 中扩展 ActivityRepository：新增 search_events_by_keywords() 按关键词搜索事件，新增 aggregate_by_project() 按项目聚合活动
- [x] T030 [US2] 在 activity_intelligence/tools.py 中实现 getBrowserContext 工具：从 raw_events 中筛选浏览器进程窗口事件，从窗口标题提取 URL 和页面标题
- [x] T031 [US2] 在 activity_intelligence/tools.py 中实现 getDevContext 工具：从 raw_events 中筛选开发工具进程，从窗口标题提取文件路径和仓库信息
- [x] T032 [US2] 在 activity_intelligence/tools.py 中实现 identifyProject 工具：调用 ProjectManager.identify_project() 匹配项目
- [x] T033 [US2] 在 activity_intelligence/report_generator.py 中实现 generate_project_progress() 方法：组合搜索结果、项目归属、待办生成 ProjectProgressReport
- [x] T034 [US2] 在 activity_intelligence/tools.py 中实现 generateProjectProgress 工具：调用 ReportGenerator 生成项目进度报告
- [x] T035 [US2] 在 activity_intelligence/composer.py 中扩展 compose_project_progress()：将 ProjectProgressReport 渲染为中文 Markdown
- [x] T036 [US2] 在 activity_intelligence/prompts.py 中更新 SYSTEM_PROMPT：添加项目进度分析相关的工具调用规则

**Checkpoint**: 用户可以查询任意项目进度并获得结构化报告

---

## Phase 5: User Story 3 - 查找遗忘事项 (Priority: P3)

**Goal**: 用户问"我最近有没有什么事情忘了做？"，系统从多种来源提取待办并标记可能遗漏的事项。

**Independent Test**: 运行 `activity-intelligence "我最近有没有什么事情忘了做？"`，验证系统能识别"明天处理""TODO"等待办表达。

### 实现

- [x] T037 [US3] 在 activity_intelligence/task_detector.py 中扩展 TaskDetector：新增 scan_window_titles() 批量扫描窗口标题，新增 scan_keyboard_texts() 扫描键盘输入文本块，新增 check_completion_status() 检查待办后续完成情况
- [x] T038 [US3] 在 activity_intelligence/repository.py 中扩展 ActivityRepository：新增 get_keyboard_text_blocks() 聚合键盘输入为文本块
- [x] T039 [US3] 在 activity_intelligence/tools.py 中扩展 detectOpenTasks 工具：支持 sources 参数（window_title / keyboard / ocr），调用 TaskDetector 的对应方法
- [x] T040 [US3] 在 activity_intelligence/report_generator.py 中实现 generate_task_review() 方法：组合待办检测结果和完成状态检查生成 TaskReview
- [x] T041 [US3] 在 activity_intelligence/tools.py 中实现 generateTaskReview 工具：调用 ReportGenerator 生成待办回顾
- [x] T042 [US3] 在 activity_intelligence/composer.py 中扩展 compose_task_review()：将 TaskReview 渲染为中文 Markdown

**Checkpoint**: 用户可以查找遗忘事项并获得分类结果（高置信度待办、可能遗漏、已完成）

---

## Phase 6: User Story 4 - 生成技术博客 (Priority: P4)

**Goal**: 用户要求将排查问题的过程整理成技术博客，系统还原工作过程并生成草稿。

**Independent Test**: 运行 `activity-intelligence "帮我把今天排查的问题整理成技术博客"`，验证输出包含标题、背景、排查过程、关键发现、解决方案。

### 实现

- [x] T043 [US4] 在 activity_intelligence/session_reconstructor.py 中实现 SessionReconstructor 类：reconstruct() 方法还原连续工作过程，_find_work_sessions() 识别连续工作段（跳过中断），_build_problem_timeline() 构建问题排查时间线
- [x] T044 [US4] 在 activity_intelligence/tools.py 中实现 reconstructWorkSession 工具：调用 SessionReconstructor 还原工作会话
- [x] T045 [US4] 在 activity_intelligence/report_generator.py 中实现 generate_blog_draft() 方法：基于工作会话重建结果生成 BlogDraft
- [x] T046 [US4] 在 activity_intelligence/tools.py 中实现 generateBlogDraft 工具：调用 ReportGenerator 生成博客草稿
- [x] T047 [US4] 在 activity_intelligence/composer.py 中扩展 compose_blog_draft()：将 BlogDraft 渲染为中文 Markdown

**Checkpoint**: 用户可以要求生成技术博客并获得结构化草稿

---

## Phase 7: User Story 5 - 时间复盘 (Priority: P5)

**Goal**: 用户问"今天时间主要花在哪里？"，系统分析专注时间、上下文切换、应用分布。

**Independent Test**: 运行 `activity-intelligence "今天时间主要花在哪里？"`，验证输出包含时间统计和专注时间块。

### 实现

- [x] T048 [US5] 在 activity_intelligence/tools.py 中完善 analyzeFocusTime 工具实现：支持 group_by 参数（app / project / domain / activity_type），输出完整的 FocusAnalysis
- [x] T049 [US5] 在 activity_intelligence/composer.py 中扩展 compose_focus_analysis()：将 FocusAnalysis 渲染为中文 Markdown，包含时间分布图表和分心提示

**Checkpoint**: 用户可以进行时间复盘并获得专注时间分析

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: 跨用户故事的改进和完善

- [x] T050 [P] 在 activity_intelligence/cache.py 中完善缓存失效策略：实现 source_data_version 比对，实现 TTL 过期清理，实现写入时显式失效
- [x] T051 [P] 在 activity_intelligence/privacy.py 中完善隐私保护：实现密码框检测跳过，实现 LLM 发送前数据脱敏
- [x] T052 在 activity_intelligence/serializers.py 中为所有新增模型添加 JSON 序列化支持
- [x] T053 在 activity_intelligence/cli.py 中更新 CLI 帮助信息和示例
- [x] T054 更新 specs/001-activity-intelligence/quickstart.md 中的验证步骤
- [x] T055 端到端验证：运行 quickstart.md 中的所有示例命令，确认输出正确

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 无依赖，立即开始
- **Foundational (Phase 2)**: 依赖 Setup 完成，阻塞所有用户故事
- **US1 (Phase 3)**: 依赖 Foundational 完成
- **US2 (Phase 4)**: 依赖 Foundational 完成，可与 US1 并行
- **US3 (Phase 5)**: 依赖 Foundational 完成，可与 US1/US2 并行（共用 TaskDetector）
- **US4 (Phase 6)**: 依赖 Foundational 完成，可与 US1/US2/US3 并行
- **US5 (Phase 7)**: 依赖 Foundational 完成，可与其他 US 并行（共用 FocusAnalyzer）
- **Polish (Phase 8)**: 依赖所有用户故事完成

### User Story Dependencies

- **US1 (P1)**: 依赖 Foundational，无其他故事依赖
- **US2 (P2)**: 依赖 Foundational，identifyProject 工具被 US1 的 clusterTimeline 使用（可选）
- **US3 (P3)**: 依赖 Foundational，detectOpenTasks 工具被 US1 的日报使用
- **US4 (P4)**: 依赖 Foundational，reconstructWorkSession 独立
- **US5 (P5)**: 依赖 Foundational，analyzeFocusTime 被 US1 的日报使用

### Within Each User Story

- 数据模型在 Foundational 阶段统一创建
- Repository 扩展 → 工具实现 → 报告生成 → 渲染 → 提示词更新 → Agent 注册

### Parallel Opportunities

- Phase 2 中所有 [P] 标记的任务可并行（T003-T007 数据模型）
- Phase 3 中 T012-T014 可并行（OCR、待办检测、专注分析互不依赖）
- 不同用户故事可并行开发（US2-US5 不修改相同文件时）

---

## Parallel Example: User Story 1

```bash
# 并行启动三个独立模块：
Task T012: "activity_intelligence/ocr.py - OCREngine 类"
Task T013: "activity_intelligence/task_detector.py - TaskDetector 类"
Task T014: "activity_intelligence/focus_analyzer.py - FocusAnalyzer 类"

# 完成后串行实现工具层：
Task T015-T021: "activity_intelligence/tools.py - 各工具实现"
Task T022-T023: "activity_intelligence/report_generator.py - 日报生成"
Task T024-T027: "activity_intelligence/composer.py, prompts.py, agent.py - 渲染和注册"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup (T001-T002)
2. Complete Phase 2: Foundational (T003-T011)
3. Complete Phase 3: User Story 1 (T012-T027)
4. **STOP and VALIDATE**: 运行 `activity-intelligence "生成今天的日报"` 验证输出
5. 可用则发布 MVP

### Incremental Delivery

1. Setup + Foundational → 基础层就绪
2. US1 (日报) → 独立测试 → 发布 MVP
3. US2 (项目进度) → 独立测试 → 发布
4. US3 (遗忘事项) → 独立测试 → 发布
5. US4 (技术博客) → 独立测试 → 发布
6. US5 (时间复盘) → 独立测试 → 发布
7. Polish → 最终发布

---

## Notes

- 不修改 activity_collector 采集层，所有变更仅在 activity_intelligence/ 包内
- 现有 6 个工具接口不变，新工具通过 ActivityTools.call() 统一调用
- 缓存表在 Foundational 阶段创建，所有工具共享
- OCR 使用 PaddleOCR 单例模式，避免重复初始化
- 每个任务完成后提交一次
