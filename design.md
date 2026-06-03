# 个人电脑行为记录 Agent 系统设计文档

## 背景

大部分白领和程序员的主要工作行为都发生在电脑上。传统日报、周报、项目复盘、技术沉淀都依赖人工回忆，容易遗漏细节，也很难还原真实过程。

本系统的目标是记录用户一天内的电脑操作行为，并通过 Agent 按需调用数据处理工具，从原始记录中提取有价值的信息，最终生成日报、项目进度、遗忘事项提醒、技术博客素材、时间复盘等内容。

系统不应该把所有原始数据在采集后立即固定处理成某种摘要，而应该保留原始数据，并提供一组可组合的数据处理工具，让 Agent 根据用户任务动态选择处理方式。

核心思想是：

> 原始数据完整保留，轻量索引提前建立，复杂理解按需处理，处理结果缓存复用，最终输出可追溯。

---

## 产品定位

本系统不是一个简单的截图工具，也不是固定规则的日报生成器，而是一个“个人电脑工作记忆系统”。

它由三部分组成：

| 模块        | 作用                                  |
| --------- | ----------------------------------- |
| 电脑行为采集系统  | 记录截图、窗口、应用、键盘、鼠标、浏览器、文件等原始行为        |
| 数据处理工具箱   | 提供 OCR、时间线查询、活动切片、项目识别、任务抽取、摘要生成等能力 |
| Agent 调度层 | 理解用户问题，决定调用哪些工具，组合结果并生成最终答案         |

最终目标是让用户可以自然语言提问：

```text
今天我主要做了什么？
最近小程序项目进度怎么样？
我有没有什么事情忘记做？
帮我把今天排查的问题整理成技术博客。
昨天下午我在看什么资料？
这周我在哪些事情上花时间最多？
```

---

## 总体设计原则

### 保留原始数据，不提前固定理解

电脑操作数据本身具有很高的信息密度。不同任务对同一批数据的理解方式不同。

例如同一天的数据：

| 用户问题   | 需要的理解方式             |
| ------ | ------------------- |
| 生成日报   | 按时间顺序切成活动片段         |
| 分析项目进度 | 按项目、关键词、文件路径聚合      |
| 生成技术博客 | 按问题发现、排查、解决过程重组     |
| 找遗忘事项  | 从聊天、文档、输入内容中提取承诺和待办 |
| 时间复盘   | 按应用、网站、项目、上下文切换分析   |

所以不应该在采集后就把数据永久固定成某种活动片段。
更好的方式是把“活动切片”“项目识别”“任务抽取”等能力做成工具，让 Agent 根据任务调用。

---

### 只做轻量索引，不做重度预处理

系统可以不提前生成日报、不提前做全量 OCR、不提前总结所有活动，但必须提前建立基础索引。

否则 Agent 面对几千张截图、几十万条键鼠事件时，无法高效定位数据。

推荐提前建立这些轻量索引：

| 索引         | 作用                          |
| ---------- | --------------------------- |
| 时间索引       | 按时间范围快速查询数据                 |
| 应用索引       | 查询 VSCode、Chrome、飞书、微信等应用活动 |
| 窗口标题索引     | 根据窗口标题判断上下文                 |
| URL 索引     | 查询浏览器访问记录                   |
| 文件路径索引     | 识别代码项目、文档、目录                |
| 截图 hash 索引 | 去重、识别相似画面                   |
| 空闲状态索引     | 判断用户是否真的在工作                 |
| 输入文本块索引    | 聚合键盘输入，不保存低价值按键流            |
| 鼠标点击索引     | 保留点击、拖拽、滚动摘要，而不是全量轨迹        |

轻量索引的目标不是理解用户在做什么，而是让后续工具能快速找到相关数据。

---

### 按需处理，结果缓存

系统不应该每天自动处理所有数据，也不应该每次用户提问都从零扫描原始库。

推荐采用“按需处理 + 结果缓存”的模式：

```text
用户提问
  ↓
Agent 判断任务类型
  ↓
调用索引工具粗定位数据
  ↓
调用处理工具分析相关数据
  ↓
生成中间结果
  ↓
缓存中间结果
  ↓
生成最终回答
```

例如用户第一次问：

```text
生成今天的日报
```

Agent 会调用活动切片、OCR、摘要等工具，并把结果缓存为：

```text
daily_summary_cache_2026-06-01
activity_segments_cache_2026-06-01
task_detection_cache_2026-06-01
```

用户后续再问：

```text
今天下午我主要在干嘛？
```

系统可以优先复用当天已经生成的活动片段，而不是重新分析全天原始数据。

---

### Agent 是调度器，不是数据库查询器

Agent 不应该直接面对原始数据库表，也不应该自己写复杂 SQL。

Agent 应该调用清晰的工具接口：

```text
查询时间线
查找相关活动
提取截图文字
聚类活动片段
识别项目
抽取待办
生成日报
生成项目总结
返回证据
```

Agent 的职责是：

```text
理解用户意图
确定时间范围
选择合适工具
判断是否需要下钻
整合多个工具结果
生成最终内容
标注证据来源
```

---

## 系统整体架构

推荐架构如下：

```text
电脑行为采集层
  ↓
原始数据存储层
  ↓
轻量索引层
  ↓
工具能力层
  ↓
Agent 调度层
  ↓
用户交互层
```

---

## 电脑行为采集层

采集层负责尽可能完整地记录用户在电脑上的操作上下文。

建议采集的数据包括：

| 数据类型     | 说明                         |
| -------- | -------------------------- |
| 截图       | 应用切换、窗口切换、画面变化明显时截图        |
| 应用名称     | 当前前台应用，例如 VSCode、Chrome、飞书 |
| 窗口标题     | 用于判断当前上下文                  |
| 浏览器 URL  | 用于识别网页、文档、搜索、后台系统          |
| 浏览器页面标题  | 比 URL 更适合语义检索              |
| 键盘输入     | 聚合成文本块，不建议保存每个 keydown     |
| 鼠标事件     | 保留点击、滚动、拖拽摘要               |
| 文件路径     | 对程序员场景非常重要                 |
| Git 仓库信息 | repo、branch、commit、diff    |
| 终端命令     | 用于还原开发、部署、排查过程             |
| 空闲状态     | 判断用户离开电脑或长时间无操作            |
| 时间戳      | 所有事件必须有准确时间                |

---

## 原始数据存储层

原始数据是系统的证据底座。它不直接面向用户，也不直接面向大模型，而是供工具按需读取。

### raw_events

保存底层行为事件。

```ts
type RawEvent = {
  id: string
  timestamp: string
  eventType: "app_switch" | "window_change" | "keyboard" | "mouse" | "screenshot" | "browser" | "terminal" | "file_change"
  appName?: string
  windowTitle?: string
  url?: string
  filePath?: string
  payload?: Record<string, any>
  screenshotId?: string
}
```

---

### screenshots

保存截图元数据。

```ts
type Screenshot = {
  id: string
  timestamp: string
  path: string
  appName: string
  windowTitle: string
  url?: string
  imageHash?: string
  diffScore?: number
  width: number
  height: number
  ocrStatus: "pending" | "done" | "failed" | "skipped"
}
```

---

### keyboard_chunks

不建议保存每个键盘事件。
更推荐按时间、窗口、输入焦点聚合成文本块。

```ts
type KeyboardChunk = {
  id: string
  startTime: string
  endTime: string
  appName: string
  windowTitle: string
  textPreview: string
  textHash?: string
  length: number
  sensitiveLevel: "normal" | "possible_sensitive" | "masked"
}
```

---

### mouse_events

鼠标移动轨迹价值较低，不建议全量保存。
建议只保存有意义的事件。

```ts
type MouseEvent = {
  id: string
  timestamp: string
  eventType: "click" | "double_click" | "right_click" | "scroll" | "drag"
  appName: string
  windowTitle: string
  x?: number
  y?: number
  targetHint?: string
}
```

---

### browser_events

浏览器是白领工作中非常重要的数据源，应单独记录。

```ts
type BrowserEvent = {
  id: string
  timestamp: string
  browser: "Chrome" | "Edge" | "Firefox"
  title: string
  url: string
  domain: string
  tabId?: string
  action: "visit" | "switch_tab" | "close_tab" | "search"
}
```

---

### dev_events

如果目标用户包含程序员，建议额外记录开发相关事件。

```ts
type DevEvent = {
  id: string
  timestamp: string
  repo?: string
  branch?: string
  filePath?: string
  action: "file_open" | "file_edit" | "terminal_command" | "git_commit" | "git_diff"
  content?: string
}
```

---

## 轻量索引层

轻量索引层用于快速缩小数据范围。

推荐索引包括：

```text
time_index
app_index
window_title_index
url_index
domain_index
file_path_index
repo_index
screenshot_hash_index
keyboard_text_index
terminal_command_index
```

这些索引可以用普通关系型数据库实现，也可以结合全文检索和向量检索。

推荐组合：

| 数据    | 存储方式                                 |
| ----- | ------------------------------------ |
| 结构化事件 | SQLite / PostgreSQL                  |
| 截图文件  | 本地文件系统                               |
| 全文检索  | SQLite FTS / Meilisearch / Typesense |
| 向量检索  | LanceDB / Qdrant / Chroma            |
| 缓存结果  | SQLite / PostgreSQL / JSON 文件        |

MVP 阶段可以先用 SQLite + 本地文件系统。

---

## 工具能力层设计

工具层是系统的核心。

Agent 不直接处理原始数据库，而是调用这些工具完成分析任务。

工具可以分为四类：

```text
检索类工具
处理类工具
分析类工具
生成类工具
```

---

## 检索类工具

检索类工具用于从原始库或索引中找到相关数据。

### getTimeline

获取某个时间范围内的基础时间线。

```ts
type GetTimelineInput = {
  startTime: string
  endTime: string
  granularity?: "raw" | "minute" | "five_minutes" | "app_session"
  apps?: string[]
  includeScreenshots?: boolean
  includeKeyboard?: boolean
  includeMouse?: boolean
  includeBrowser?: boolean
}

type TimelineItem = {
  startTime: string
  endTime: string
  appName: string
  windowTitle: string
  url?: string
  filePath?: string
  screenshotIds?: string[]
  activityLevel: "idle" | "low" | "medium" | "high"
}
```

使用场景：

```text
今天我做了什么？
昨天下午我在干嘛？
这个时间段我打开了哪些应用？
```

---

### searchEvents

根据关键词、应用、URL、文件路径查询相关事件。

```ts
type SearchEventsInput = {
  query?: string
  startTime?: string
  endTime?: string
  apps?: string[]
  domains?: string[]
  filePaths?: string[]
  repos?: string[]
  limit?: number
}

type SearchEventResult = {
  eventId: string
  timestamp: string
  appName: string
  windowTitle: string
  url?: string
  filePath?: string
  matchedField: string
  score: number
}
```

使用场景：

```text
最近我有没有做小程序相关的事情？
我昨天查过微信第三方平台吗？
我最近有没有看过某个 GitHub 项目？
```

---

### getScreenshots

获取指定时间段或指定事件附近的截图。

```ts
type GetScreenshotsInput = {
  startTime?: string
  endTime?: string
  eventIds?: string[]
  screenshotIds?: string[]
  mode?: "all" | "key_frames" | "deduplicated"
  limit?: number
}

type ScreenshotResult = {
  screenshotId: string
  timestamp: string
  path: string
  appName: string
  windowTitle: string
  url?: string
  diffScore?: number
}
```

使用场景：

```text
给我找出昨天排查问题时的关键截图。
日报里面每个活动给我附一张证据图。
```

---

### getBrowserContext

获取浏览器访问上下文。

```ts
type GetBrowserContextInput = {
  startTime: string
  endTime: string
  query?: string
  domains?: string[]
  limit?: number
}

type BrowserContext = {
  timestamp: string
  title: string
  url: string
  domain: string
  duration?: number
}
```

使用场景：

```text
我今天查了哪些资料？
昨天我看过哪些微信小程序相关页面？
```

---

### getDevContext

获取开发上下文，包括文件修改、Git、终端命令。

```ts
type GetDevContextInput = {
  startTime: string
  endTime: string
  repo?: string
  filePath?: string
  includeDiff?: boolean
  includeTerminal?: boolean
  includeCommits?: boolean
}

type DevContext = {
  repo?: string
  branch?: string
  filesChanged?: string[]
  terminalCommands?: string[]
  commits?: string[]
  diffSummary?: string
}
```

使用场景：

```text
今天这个项目代码改了什么？
帮我把今天排查 bug 的过程整理出来。
```

---

## 处理类工具

处理类工具负责把原始数据加工成更有语义的信息。

### ocrScreenshots

对指定截图做 OCR。

```ts
type OcrScreenshotsInput = {
  screenshotIds: string[]
  maxCount?: number
  forceRefresh?: boolean
}

type OcrResult = {
  screenshotId: string
  text: string
  confidence: number
}
```

设计原则：

```text
不要默认全量 OCR。
只对关键截图、相关截图、用户要求细节的截图做 OCR。
OCR 结果必须缓存。
```

---

### deduplicateScreenshots

对截图去重，减少重复画面。

```ts
type DeduplicateScreenshotsInput = {
  screenshotIds: string[]
  similarityThreshold?: number
}

type DeduplicateResult = {
  keptScreenshotIds: string[]
  removedScreenshotIds: string[]
}
```

使用场景：

```text
生成日报前，先把重复截图去掉。
分析长时间工作片段时，只保留关键帧。
```

---

### clusterTimeline

按上下文把时间线聚合成活动片段。

```ts
type ClusterTimelineInput = {
  startTime: string
  endTime: string
  purpose: "daily_report" | "project_progress" | "blog_material" | "task_detection" | "time_review"
  query?: string
  signals?: Array<"app" | "window_title" | "url" | "file_path" | "keyboard" | "ocr" | "git" | "terminal">
  minSegmentMinutes?: number
  maxSegmentMinutes?: number
}

type ActivitySegment = {
  id: string
  startTime: string
  endTime: string
  durationMinutes: number
  appNames: string[]
  windowTitles: string[]
  urls?: string[]
  filePaths?: string[]
  inferredTopic?: string
  inferredProject?: string
  activityType?: "coding" | "research" | "writing" | "communication" | "meeting" | "debugging" | "browsing" | "idle" | "other"
  confidence: number
  evidenceIds: string[]
}
```

这是最重要的工具之一。

同一批原始数据，针对不同目的，切片方式应该不同：

| purpose          | 切片方式                |
| ---------------- | ------------------- |
| daily_report     | 按时间连续性、应用、窗口主题切分    |
| project_progress | 按项目、关键词、文件路径聚合      |
| blog_material    | 按问题处理链路聚合           |
| task_detection   | 按聊天、文档、输入内容中的任务语义聚合 |
| time_review      | 按应用类别、专注程度、上下文切换聚合  |

---

### extractTextContext

从 OCR、键盘、窗口标题、URL、文件路径中提取文本上下文。

```ts
type ExtractTextContextInput = {
  startTime: string
  endTime: string
  sources: Array<"ocr" | "keyboard" | "window_title" | "url" | "browser_title" | "terminal" | "file_path">
  query?: string
  limit?: number
}

type TextContext = {
  source: string
  timestamp: string
  text: string
  relatedEventId?: string
  relatedScreenshotId?: string
}
```

使用场景：

```text
找今天提到的待办事项。
找最近关于某个项目的上下文。
```

---

## 分析类工具

分析类工具负责从处理后的数据中提取更高层的信息。

### identifyProject

判断某段活动属于哪个项目。

```ts
type IdentifyProjectInput = {
  segmentIds?: string[]
  startTime?: string
  endTime?: string
  hints?: string[]
}

type ProjectIdentificationResult = {
  segmentId: string
  projectName: string
  confidence: number
  reasons: string[]
}
```

判断依据：

```text
VSCode workspace
Git repo
文件路径
浏览器 URL
窗口标题
文档标题
聊天关键词
终端路径
用户自定义项目别名
```

项目识别必须允许用户修正。
用户一旦修正，应写入项目别名规则。

例如：

```text
credit-report-ui = 信用报告项目
parent-miniapp = 家长端小程序
Hermes = 飞书机器人项目
```

---

### detectOpenTasks

提取可能未完成的事项。

```ts
type DetectOpenTasksInput = {
  startTime: string
  endTime: string
  project?: string
  sources: Array<"chat" | "keyboard" | "ocr" | "docs" | "browser" | "terminal">
}

type OpenTask = {
  id: string
  task: string
  project?: string
  source: string
  timestamp: string
  evidenceId?: string
  confidence: number
  status: "open" | "possibly_done" | "unknown"
}
```

重点识别这些表达：

```text
待确认
明天处理
回头看
需要补充
还没做
后面优化
TODO
fixme
要不要
需要和某人确认
```

---

### analyzeFocusTime

分析专注时间和上下文切换。

```ts
type AnalyzeFocusTimeInput = {
  startTime: string
  endTime: string
  groupBy?: "app" | "project" | "domain" | "activity_type"
}

type FocusTimeResult = {
  totalActiveMinutes: number
  focusBlocks: Array<{
    startTime: string
    endTime: string
    durationMinutes: number
    topic: string
    project?: string
  }>
  contextSwitchCount: number
  topApps: Array<{
    appName: string
    minutes: number
  }>
  possibleDistractions: Array<{
    startTime: string
    endTime: string
    reason: string
  }>
}
```

使用场景：

```text
我今天专注时间有多久？
今天时间主要花在哪里？
我是不是频繁切换上下文？
```

---

### reconstructWorkSession

还原一段连续工作过程，适合生成技术博客或排查记录。

```ts
type ReconstructWorkSessionInput = {
  startTime: string
  endTime: string
  query?: string
  includeBrowser?: boolean
  includeCode?: boolean
  includeTerminal?: boolean
  includeScreenshots?: boolean
}

type WorkSessionReconstruction = {
  problem?: string
  background?: string
  timeline: Array<{
    time: string
    action: string
    evidenceId?: string
  }>
  keyFindings: string[]
  solution?: string
  remainingIssues?: string[]
}
```

使用场景：

```text
帮我把今天排查飞书 Markdown 的过程整理成技术博客。
帮我复盘这个 bug 是怎么解决的。
```

---

## 生成类工具

生成类工具用于把结构化结果变成用户可读内容。

### generateDailyReport

生成日报。

```ts
type GenerateDailyReportInput = {
  date: string
  style?: "brief" | "detailed" | "work_report" | "personal_review"
  includeEvidence?: boolean
  includeOpenTasks?: boolean
  includeTimeStats?: boolean
}

type DailyReport = {
  date: string
  summary: string
  mainActivities: Array<{
    timeRange: string
    title: string
    description: string
    project?: string
    evidenceIds?: string[]
  }>
  outputs: string[]
  openTasks: string[]
  timeStats?: Record<string, number>
}
```

日报输出示例：

```text
今天主要围绕家长端小程序和 Agent 工作记录系统两个方向展开。

主要工作：
- 上午继续整理小程序服务商流程，重点关注第三方平台授权、模板上传、审核发布。
- 下午设计电脑行为记录 Agent 的工具化架构，明确原始数据保留、轻量索引、按需处理的方案。
- 晚上讨论数据预处理是否应该由系统自动完成，最终倾向于将处理能力工具化，由 Agent 按任务调用。

遗留事项：
- 需要整理工具接口定义。
- 需要确定 MVP 阶段先接入哪些数据源。
- 需要设计 Agent 的工具调用约束。
```

---

### generateProjectProgress

生成项目进度总结。

```ts
type GenerateProjectProgressInput = {
  project: string
  startTime: string
  endTime: string
  includeEvidence?: boolean
  includeOpenTasks?: boolean
  includeDecisions?: boolean
}

type ProjectProgressReport = {
  project: string
  timeRange: string
  progressSummary: string
  completedWork: string[]
  keyDecisions: string[]
  openTasks: string[]
  risks: string[]
  evidenceIds?: string[]
}
```

---

### generateBlogDraft

基于工作过程生成技术博客草稿。

```ts
type GenerateBlogDraftInput = {
  sessionId?: string
  startTime?: string
  endTime?: string
  topic?: string
  style?: "technical" | "tutorial" | "debugging_note" | "experience_summary"
}

type BlogDraft = {
  title: string
  outline: string[]
  draft: string
  evidenceIds?: string[]
}
```

---

### generateTaskReview

生成遗忘事项和待办回顾。

```ts
type GenerateTaskReviewInput = {
  startTime: string
  endTime: string
  project?: string
}

type TaskReview = {
  openTasks: Array<{
    task: string
    source: string
    timestamp: string
    confidence: number
  }>
  possiblyCompletedTasks: string[]
  uncertainTasks: string[]
}
```

---

## Agent 调度设计

Agent 的核心职责是根据用户请求选择工具链。

推荐把 Agent 的任务流程固定为：

```text
理解意图
  ↓
确定时间范围
  ↓
先查轻量索引
  ↓
判断是否已有缓存
  ↓
调用必要的数据处理工具
  ↓
生成中间结果
  ↓
必要时下钻证据
  ↓
生成最终答案
```

---

## Agent 工具调用规则

为了避免 Agent 滥用工具，需要设置明确规则。

### 优先使用轻量数据

```text
优先使用 timeline、window title、URL、file path、app name。
不要一开始就 OCR 所有截图。
不要一开始就读取所有键盘输入。
不要一开始就分析全部鼠标事件。
```

---

### 从粗到细

```text
长时间范围必须先粗检索。
先找到相关时间段，再分析局部数据。
先用已有缓存，再重新处理原始数据。
```

---

### 控制工具成本

每个工具都应该有限制参数：

```ts
limit
maxCount
maxDurationHours
maxScreenshots
maxEvents
```

例如：

```ts
ocrScreenshots({
  screenshotIds,
  maxCount: 30
})
```

避免 Agent 一次性处理几千张截图。

---

### 结论必须可追溯

Agent 输出结论时，应尽量附带时间段或证据。

例如：

```text
10:20 - 11:05 主要在修改家长端小程序首页，证据来自 VSCode 窗口标题、文件路径 pages/home/index.tsx、10:43 截图。
```

不要输出无法验证的结论。

---

### 不确定时标注不确定

如果数据不足，Agent 应该说：

```text
这段时间可能是在处理小程序项目，但证据主要来自窗口标题和 URL，缺少代码或文档内容支撑。
```

不要强行确定。

---

## 典型任务流程

### 场景一：生成某天日报

用户输入：

```text
给我生成今天的日报。
```

Agent 流程：

```text
getTimeline(today)
  ↓
检查 daily_summary_cache
  ↓
clusterTimeline(purpose = daily_report)
  ↓
getScreenshots(mode = key_frames)
  ↓
ocrScreenshots(关键截图)
  ↓
detectOpenTasks(today)
  ↓
analyzeFocusTime(today)
  ↓
generateDailyReport(today)
```

输出内容：

```text
今日概览
主要工作
时间分布
关键产出
未完成事项
证据来源
```

---

### 场景二：分析项目进度

用户输入：

```text
最近小程序项目进度怎么样？
```

Agent 流程：

```text
searchEvents(query = "小程序 Taro 微信 第三方平台")
  ↓
getDevContext(相关时间段)
  ↓
getBrowserContext(相关时间段)
  ↓
clusterTimeline(purpose = project_progress, query = "小程序")
  ↓
identifyProject
  ↓
detectOpenTasks(project = "小程序")
  ↓
generateProjectProgress
```

输出内容：

```text
项目最近进展
已完成内容
关键决策
当前风险
遗留事项
下一步建议
```

---

### 场景三：查找遗忘事项

用户输入：

```text
我最近有没有什么事情忘了做？
```

Agent 流程：

```text
extractTextContext(最近一周, sources = chat / keyboard / docs / ocr)
  ↓
detectOpenTasks
  ↓
searchEvents(验证任务是否已被处理)
  ↓
generateTaskReview
```

判断逻辑：

```text
如果出现“明天做”“回头处理”“待确认”“TODO”等表达，但后续没有对应完成证据，就标记为可能遗漏。
```

输出内容：

```text
高置信度待办
可能遗漏事项
已经完成但可复查事项
证据时间点
```

---

### 场景四：生成技术博客

用户输入：

```text
帮我把今天排查飞书 Markdown 表格异常的过程整理成技术博客。
```

Agent 流程：

```text
searchEvents(query = "飞书 Markdown 表格")
  ↓
定位连续工作时间段
  ↓
getBrowserContext
  ↓
getDevContext
  ↓
getTerminalCommands
  ↓
getScreenshots(mode = key_frames)
  ↓
ocrScreenshots
  ↓
reconstructWorkSession
  ↓
generateBlogDraft
```

输出内容：

```text
标题
背景
问题现象
排查过程
关键发现
解决方案
总结
```

---

## 缓存设计

缓存是系统性能的关键。

推荐缓存这些结果：

| 缓存      | 说明               |
| ------- | ---------------- |
| OCR 缓存  | 截图 OCR 结果        |
| 去重缓存    | 截图相似度、关键帧        |
| 时间线聚类缓存 | 某个时间段的活动片段       |
| 日报缓存    | 某天日报             |
| 项目缓存    | 某项目在某时间段的总结      |
| 任务缓存    | 某时间段抽取出的待办       |
| 工作会话缓存  | 某次排查/写作/开发过程重建结果 |

缓存需要记录生成参数。

例如：

```ts
type AnalysisCache = {
  id: string
  cacheType: "ocr" | "segment" | "daily_report" | "project_progress" | "task_review" | "blog_material"
  inputHash: string
  startTime?: string
  endTime?: string
  query?: string
  result: Record<string, any>
  createdAt: string
  updatedAt: string
  version: string
}
```

如果原始数据变了，或者工具版本升级，可以选择重新生成。

---

## 证据回溯设计

用户必须能够信任 Agent 的总结，所以每个重要结论都应该能回溯到证据。

证据可以包括：

```text
截图
窗口标题
URL
文件路径
Git diff
终端命令
键盘文本块
浏览器记录
聊天记录
```

推荐统一 evidence 结构：

```ts
type Evidence = {
  id: string
  type: "screenshot" | "window" | "url" | "file" | "git" | "terminal" | "keyboard" | "ocr"
  timestamp: string
  title: string
  contentPreview?: string
  sourceId: string
  path?: string
  url?: string
}
```

最终报告中的每条结论都可以关联 evidenceIds。

例如：

```ts
type ReportItem = {
  title: string
  description: string
  startTime: string
  endTime: string
  evidenceIds: string[]
}
```

---

## 隐私与安全设计

虽然当前定位是个人工具，不需要复杂权限系统，但仍然建议从一开始做基本隐私保护。

原因是这类工具本质上接近本地 keylogger + 屏幕记录器，一旦后期接入云端模型、同步、多设备或分享能力，风险会迅速变大。

最低限度建议：

```text
本地优先存储
数据库加密
截图文件加密
密码框不记录
隐私窗口不记录
敏感应用黑名单
敏感网站黑名单
支持暂停记录
支持一键删除某天数据
支持按应用删除数据
发送给大模型前脱敏
用户可查看每次 Agent 使用了哪些数据
```

键盘输入尤其要谨慎。
建议不要保存原始按键流，而是保存聚合后的文本块，并对可能敏感内容做脱敏。

---

## MVP 版本建议

MVP 不要一开始做万能 Agent。

推荐先完成这个闭环：

```text
采集数据
  ↓
建立轻量索引
  ↓
Agent 生成日报
  ↓
日报支持证据回溯
```

### MVP 必做能力

| 能力           | 是否必须        |
| ------------ | ----------- |
| 应用切换记录       | 必须          |
| 窗口标题记录       | 必须          |
| 截图记录         | 必须          |
| 浏览器 URL/标题记录 | 必须          |
| 时间线查询工具      | 必须          |
| 截图关键帧工具      | 必须          |
| OCR 工具       | 建议          |
| 活动切片工具       | 必须          |
| 日报生成工具       | 必须          |
| 证据回溯         | 必须          |
| 键盘全量记录       | 不建议 MVP 强依赖 |
| 鼠标轨迹全量记录     | 不建议         |

---

### MVP 工具列表

第一版可以只做这些工具：

```text
getTimeline
searchEvents
getScreenshots
ocrScreenshots
clusterTimeline
detectOpenTasks
generateDailyReport
getEvidence
```

这 8 个工具足够完成日报、简单项目总结、遗忘事项提取。

---

## 后续扩展方向

### 项目记忆

当用户多次查询某个项目时，系统可以逐渐形成项目记忆。

```ts
type ProjectMemory = {
  projectName: string
  aliases: string[]
  relatedRepos: string[]
  relatedDomains: string[]
  relatedFilePaths: string[]
  progressSummary: string
  openTasks: string[]
  keyDecisions: string[]
  updatedAt: string
}
```

项目记忆可以被 Agent 后续自动复用。

---

### 用户修正机制

Agent 的识别不可能一直准确，所以必须允许用户修正。

例如：

```text
这段不是小程序项目，是 Hermes 项目。
这个不算工作，是我随便看的。
这个任务已经完成了。
这个项目以后叫“家长端小程序”。
```

这些修正应该进入规则库。

```ts
type UserCorrectionRule = {
  ruleType: "project_alias" | "ignore_app" | "ignore_domain" | "task_status" | "activity_type"
  pattern: string
  value: string
  createdAt: string
}
```

---

### 技术博客生成

当系统能还原完整工作过程后，可以进一步支持：

```text
从 debug 过程生成博客
从项目开发过程生成教程
从调研过程生成资料整理
从一天工作生成复盘文章
```

这类能力对程序员用户价值很高。

---

### 周报和月报

日报稳定后，可以扩展到周报和月报。

但周报不应该简单拼接日报，而应该重新聚合：

```text
按项目聚合
按产出聚合
按问题聚合
按遗留事项聚合
按时间投入聚合
```

---

## 技术实现建议

### 本地优先

第一版建议本地优先，不要依赖云端。

推荐技术栈：

| 模块    | 方案                                       |
| ----- | ---------------------------------------- |
| 桌面端   | Electron / Tauri                         |
| 本地数据库 | SQLite                                   |
| 文件存储  | 本地目录                                     |
| 全文检索  | SQLite FTS5                              |
| 向量检索  | LanceDB / Chroma                         |
| 截图处理  | 本地图片 hash + 差异检测                         |
| OCR   | 本地 OCR 或按需云 OCR                          |
| Agent | 本地服务 + LLM API                           |
| 工具协议  | MCP / function calling / 自定义 tool schema |

如果你本身偏前端，Electron 会更容易快速实现；如果更关注性能和资源占用，Tauri 更合适。

---

### 数据目录建议

```text
work-memory/
  data/
    raw.db
    index.db
    cache.db
  screenshots/
    2026-06-01/
      09-30-12.png
      09-35-44.png
  logs/
  config/
    privacy-rules.json
    project-rules.json
```

---

### 工具服务建议

可以把工具层做成本地 HTTP 服务。

例如：

```text
POST /tools/getTimeline
POST /tools/searchEvents
POST /tools/getScreenshots
POST /tools/ocrScreenshots
POST /tools/clusterTimeline
POST /tools/detectOpenTasks
POST /tools/generateDailyReport
POST /tools/getEvidence
```

Agent 只通过工具服务访问数据，不直接访问数据库。

这样后续可以接：

```text
MCP
OpenAI function calling
Claude tool use
本地 Agent 框架
VSCode 插件
飞书机器人
```

---

## 推荐的 Agent 系统提示词

可以给 Agent 设置类似规则：

```text
你是一个个人电脑工作记录分析 Agent。

你的任务是根据用户问题，调用工具分析用户的电脑操作记录，并生成准确、可追溯的回答。

规则：
- 不要编造用户行为。
- 优先使用轻量索引和已有缓存。
- 长时间范围必须先粗检索，再局部分析。
- 不要默认 OCR 全部截图。
- 不要默认读取全部键盘输入。
- 只有在证据不足或用户要求细节时，才下钻原始数据。
- 输出重要结论时尽量附带时间段和证据。
- 对不确定内容必须标注“可能”“疑似”“待确认”。
- 如果发现未完成事项，要说明来源和置信度。
- 如果用户要求日报、周报、项目总结、博客草稿，应优先使用对应生成工具。
```

---

## 最终架构总结

推荐方案不是：

```text
采集数据后自动全量预处理
```

也不是：

```text
Agent 每次直接扫描全部原始数据
```

而是：

```text
原始数据完整保留
  ↓
轻量索引提前建立
  ↓
工具能力按需处理
  ↓
Agent 负责任务编排
  ↓
处理结果缓存复用
  ↓
最终答案支持证据回溯
```

这个设计的核心优势是：

```text
灵活
可扩展
成本可控
结果可追溯
适合多种任务
不会提前把数据理解方式写死
```

最终产品应该被定义为：

> 一个基于电脑行为记录的个人工作记忆 Agent。
> 它不是简单记录用户做了什么，而是让用户可以随时查询、总结、复盘、沉淀自己的电脑工作过程。
