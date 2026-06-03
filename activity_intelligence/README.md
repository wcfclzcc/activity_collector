# Activity Intelligence

`activity_intelligence` 是基于本地 Activity Collector 数据库的活动分析模块。它使用 LangGraph/LangChain 组织 Agent 工具调用，把窗口事件、截图、UIA 控件文本和交互事件整理成可供 LLM 自主调用的本地只读工具，再输出中文 Markdown 分析结果，例如日报、某个主题的进度回顾、时间线和证据摘要。

## 能回答什么

常见问题示例：

```bash
python -m activity_collector.cli ask "给我今天的日报"
python -m activity_collector.cli ask "5-18 activity_collector 做了什么" --output reports/2026-05-18.md
python -m activity_intelligence.cli "最近 3 天项目进展到哪了"
```

适合的问题类型：

- 日报/周内摘要：主要工作、辅助活动、时间线、证据依据。
- 主题进度：围绕关键词搜索相关窗口和时间段，汇总推进过程。
- 证据追踪：列出判断依据，包括窗口标题、时间段、交互量、截图路径和 UIA 文本。
- 活动趋势：查看一段时间内高权重窗口、活动类型和交互分布。

## 数据来源

模块只读取本地 SQLite 数据库，不负责采集。采集由 `activity_collector.cli run` 写入：

- `raw_events`：前台窗口事件、进程名、窗口标题、开始/结束时间。
- `frames`：截图帧、关键帧路径、缩略图路径、pHash 差异。
- `interaction_events`：鼠标、键盘、滚轮、焦点等交互事件。
- `frame_uia_runs` / `frame_uia_nodes`：截图对应的 UIA 控件树和可见文本。

如果没有先运行采集器，或者目标时间段内数据很少，回答会明确说明证据不足。

## 使用前准备

1. 初始化数据库：

   ```bash
   python -m activity_collector.cli init-db
   ```

2. 启动采集器积累数据：

   ```bash
   python -m activity_collector.cli run
   ```

3. 配置 LLM。复制示例环境变量文件后修改：

   ```bash
   cp .env.example .env
   ```

   `.env` 中建议填写：

   ```env
   OPENAI_API_KEY=your-openai-api-key
   ACTIVITY_LLM_MODEL=your-model-name
   ACTIVITY_LLM_BASE_URL=https://api.example.com/v1
   ACTIVITY_LLM_PROVIDER=openai_compatible
   ACTIVITY_LLM_TIMEOUT_SEC=60
   ACTIVITY_LLM_TEMPERATURE=0.2
   ACTIVITY_LLM_MAX_TOOL_ROUNDS=30
   ```

   当前实现通过 LangChain `ChatOpenAI(base_url=...)` 支持 OpenAI-compatible Chat Completions 接口；`anthropic` provider 预留但尚未实现。

4. 如果你不使用 `.env`，也可以直接在当前 shell 里设置环境变量；`.env` 会先被加载，已经存在的真实环境变量不会被覆盖。

## 命令行参数

推荐从主 CLI 使用：

```bash
python -m activity_collector.cli ask [问题] [选项]
```

可用选项：

- `--db-path PATH`：覆盖 SQLite 数据库路径。
- `--capture-root PATH`：覆盖截图根目录。
- `--output PATH`：把回答写入 Markdown 文件。
- `--llm-provider NAME`：覆盖 LLM provider。
- `--llm-model NAME`：覆盖模型名。
- `--llm-base-url URL`：覆盖 OpenAI-compatible base URL。
- `--llm-api-key-env NAME`：覆盖 API Key 环境变量名。

也可以直接调用模块 CLI：

```bash
python -m activity_intelligence.cli "给我昨天的日报"
```

## 配置优先级

配置读取顺序：

1. 默认值。
2. `.env`（如果存在，且只填充未设置的环境变量）。
3. `activity_collector.config.json`，或 `ACTIVITY_COLLECTOR_CONFIG_PATH` 指向的配置文件。
4. 真实环境变量。
5. CLI 参数。

和 Activity Intelligence 相关的环境变量：

- `ACTIVITY_DB_PATH`
- `ACTIVITY_CAPTURE_ROOT`
- `ACTIVITY_LLM_PROVIDER`
- `ACTIVITY_LLM_MODEL`
- `ACTIVITY_LLM_BASE_URL`
- `ACTIVITY_LLM_API_KEY_ENV`
- `ACTIVITY_LLM_TIMEOUT_SEC`
- `ACTIVITY_LLM_TEMPERATURE`
- `ACTIVITY_LLM_MAX_TOOL_ROUNDS`

## 内部流程

1. CLI 读取配置，创建 `ActivityIntelligenceAgent`。
2. Agent 预解析一次时间范围，得到可复用的 `range_id` 和数据概览。
3. Agent 通过 LangChain `ChatOpenAI` 创建模型，通过 LangGraph ReAct agent 运行工具调用循环。
4. 模型可自由选择需要的本地工具，但工具只通过 `ActivityRepository` 只读查询 SQLite。
5. Agent 将工具结果压缩后返回给模型，直到模型生成最终 Markdown。
6. CLI 输出回答，并可选写入 `--output` 指定文件。

`llm.max_tool_rounds` 会映射为 LangGraph recursion limit，当前公式是 `max(4, max_tool_rounds * 2 + 4)`，用于给工具调用和最终回答预留步骤。

工具能力：

- `resolve_time_range`：解析“今天、昨天、5-18、最近 N 天、本周”等时间范围，并裁剪到实际有数据的范围。
- `get_activity_profile`：统计数据覆盖、窗口事件、交互事件、截图帧、UIA 数量。
- `get_top_windows`：按停留时间和交互强度返回高权重窗口。
- `get_timeline`：合并连续窗口事件，生成活动时间线。
- `search_topic`：按主题关键词过滤时间线。
- `get_evidence`：抽样截图路径和 UIA 可见文本作为证据。

## 文件结构

- `cli.py`：模块独立 CLI。
- `agent.py`：LLM 工具调用循环、上下文压缩、最终结果封装。
- `llm.py`：LangChain ChatOpenAI 模型工厂、旧 OpenAI-compatible 客户端和错误类型。
- `langchain_tools.py`：把本地只读分析工具适配为 LangChain StructuredTool。
- `tools.py`：工具 schema、工具调用分发和工具上下文。
- `repository.py`：SQLite 只读查询、窗口聚合、时间线构建、证据抽样。
- `models.py`：时间范围、数据概览、窗口活动、时间线片段、证据和分析结果数据结构。
- `time_parser.py`：中文时间表达式解析。
- `topic.py`：通用主题抽取和活动类型粗分类。
- `serializers.py`：把内部数据结构转成工具返回的 JSON payload。
- `prompts.py`：系统提示词和用户提示词模板。
- `composer.py`：不走 LLM 时可复用的确定性 Markdown 片段生成函数。
- `intent.py`：基于问题和时间解析结果的轻量意图识别。

## 输出约束

系统提示词要求模型：

- 输出中文 Markdown。
- 可以自由选择本地分析工具和调用顺序，但不能执行任意 shell 或读写本地文件。
- 只能基于工具返回的证据回答，不编造未出现的活动。
- 重要结论必须给出依据。
- 证据不足时直接说明不足，并列出已经检查过的数据。
- 涉及聊天窗口时只总结主题和活动类型，不逐字展开隐私内容。

## 已知限制

- 时间解析是轻量规则实现，不支持复杂日期区间表达式。
- 主题识别主要依赖窗口标题、进程名和内置别名，无法理解截图图像内容本身。
- 截图证据只返回本地路径，当前不会把图片内容上传给模型。
- UIA 文本质量取决于目标应用是否暴露可访问性控件。
- `ActivityRepository` 以只读方式打开 SQLite；如果数据库不存在或 schema 未初始化，查询会失败。
- LLM 需要支持 OpenAI-compatible tool calls，否则 LangGraph/LangChain 无法按预期调用工具。
- 新增框架依赖后需要重新执行 `pip install -r requirements.txt`，否则会提示 LangChain/LangGraph 未安装。

## 调试建议

- 如果提示 LLM 配置缺失，检查 `llm.model`、`llm.base_url` 和 API Key 环境变量。
- 如果回答证据不足，先确认采集器是否运行过，目标时间段内 `raw_events`、`frames`、`interaction_events` 是否有数据。
- 如果主题搜索结果少，尝试在问题中使用更接近窗口标题、项目名、文件名或应用名的关键词。
- 如果请求过大或上游超时，降低 `ACTIVITY_LLM_MAX_TOOL_ROUNDS`，或缩小问题时间范围。
