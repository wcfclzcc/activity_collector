# Activity Intelligence 快速理解

这份文档的目标是：让你在最短时间里看懂 `activity_intelligence` 的运行逻辑、数据流向和各个文件分别负责什么。

## 一句话概括

`activity_intelligence` 是一个**只读分析层**：它不采集数据，只读取本地 SQLite 里的活动记录、截图和 UIA 信息，再借助 LLM 自动组织工具调用，最后输出中文 Markdown 分析结果。

你可以把它理解成：

> “给本地活动数据库加上一个会提问、会查证据、会写总结的分析 Agent。”

---

## 它回答什么问题

常见问题类型：

- 今天 / 昨天 / 最近几天做了什么
- 某个主题或项目的推进情况
- 某段时间的时间线回顾
- 某个判断背后的证据是什么
- 某个窗口、应用、任务的活动摘要

入口命令通常是：

```bash
python -m activity_collector.cli ask "给我今天的日报"
python -m activity_intelligence.cli "最近 3 天项目进展到哪了"
```

---

## 核心运行链路

整个流程可以按下面理解：

1. **CLI 收到问题**
2. **加载配置**：数据库路径、截图目录、LLM 配置
3. **创建 `ActivityIntelligenceAgent`**
4. **先解析时间范围**：把“今天、昨天、5-25、最近 3 天”转成真正的时间区间
5. **创建 LLM 模型**：当前走 OpenAI-compatible 接口
6. **把本地只读工具交给 LangGraph/LangChain**
7. **模型自由决定调用哪些工具**
8. **工具返回结构化证据**
9. **模型基于证据生成最终中文 Markdown**
10. **CLI 输出结果，可选写入文件**

可以把它看成一个“先查证据、再写总结”的循环，而不是单纯让模型自由发挥。

---

## 关键对象怎么分工

### 1）`ActivityIntelligenceAgent`

文件：[agent.py](agent.py)

这是整个分析流程的总入口。它负责：

- 组织工具上下文
- 先预解析时间范围
- 创建 LangGraph agent
- 收集工具调用 trace
- 拼出最终 `AnalysisResult`

你真正调用的就是它的 `ask(question)`。

---

### 2）`LLMSettings` / `build_chat_model`

文件：[llm.py](llm.py)

这里负责：

- 读取模型名、base_url、api key 变量名
- 构建 `ChatOpenAI`
- 把 OpenAI-compatible 请求发到你的网关

当前这套实现只支持：

- `openai`
- `openai_compatible`
- `openai-compatible`

也就是底层按 OpenAI-compatible 接口去跑。

---

### 3）`ActivityTools`

文件：[tools.py](tools.py)

这是**真正干活的本地只读工具层**。它只负责查 SQLite，不会写文件，也不会调用 shell。

它提供的工具包括：

- `resolve_time_range`
- `get_activity_profile`
- `get_top_windows`
- `get_timeline`
- `search_topic`
- `get_evidence`

这些工具是分析的“事实来源”。LLM 只能基于这些结果写结论。

---

### 4）`langchain_tools.py`

文件：[langchain_tools.py](langchain_tools.py)

这一层只是**适配器**：

- 把 `ActivityTools` 包装成 LangChain 的 StructuredTool
- 做参数 schema
- 记录 tool trace
- 控制工具结果体积

可以把它理解成“把本地工具接到 LangGraph 里”的桥。

---

### 5）`prompts.py`

文件：[prompts.py](prompts.py)

这里定义系统提示词和用户提示词模板。

它告诉模型：

- 要输出中文 Markdown
- 只能基于工具证据回答
- 证据不足就直说
- 聊天类窗口只总结主题和活动类型，不要展开隐私内容
- 可以自由选择工具调用顺序

也就是说，**提示词负责约束输出风格和证据边界**。

---

## 数据从哪来

`activity_intelligence` 不采集数据，只读这些表：

- `raw_events`：窗口事件、前台应用、开始结束时间
- `frames`：截图帧、关键帧、缩略图、pHash
- `interaction_events`：鼠标、键盘、滚轮、焦点
- `frame_uia_runs` / `frame_uia_nodes`：UIA 控件树和可见文本

所以它能回答的问题，本质上都来自这些已有数据。

---

## 时间范围是怎么处理的

时间是分析里最重要的第一步。

例如用户说：

- 今天
- 昨天
- 5-25
- 最近 3 天

系统会先做一个**时间范围解析**，把自然语言变成真正的 `start/end`。

然后再根据数据库里实际存在的数据，把范围进一步裁剪到有效区间。

这一步的意义是：

- 减少无数据查询
- 提高后续工具调用命中率
- 让报告聚焦在真正有证据的范围内

---

## 主题搜索怎么提取关键词

文件：[topic.py](topic.py)

主题搜索不再内置特定业务别名。系统会从用户问题中去掉常见时间词、请求词和总结类词语，再把剩余的有效片段作为主题关键词。

这样做的目标是让 Agent 更通用：它不会预设某个业务域，只按用户问题和已有活动记录里的实际文本进行匹配。

---

## 一次 ask 的内部流程

可以把一次问答理解成下面这条链：

```text
CLI
  -> Settings.from_env()
  -> ActivityIntelligenceAgent.ask()
  -> resolve_time_range()
  -> build_chat_model()
  -> build_langchain_tools()
  -> LangGraph ReAct loop
  -> ActivityTools 只读查询 SQLite
  -> 模型根据证据生成 Markdown
  -> 输出 answer
```

更直白一点：

- **Agent 负责调度**
- **Tools 负责查证据**
- **LLM 负责组织语言**
- **Repository 负责访问数据库**

---

## 输出结果长什么样

最终返回的是 `AnalysisResult`，里面常见字段有：

- `question`
- `intent`
- `time_range`
- `profile`
- `answer`
- `top_windows`
- `timeline`
- `evidence`
- `topic_hits`
- `metadata`

其中最重要的是：

- `answer`：最终给用户看的 Markdown
- `metadata.tool_calls`：模型用了哪些工具
- `metadata.agent_framework`：当前是 LangGraph

---

## 配置优先级

当前读取顺序大致是：

1. 默认值
2. `.env`
3. `activity_collector.config.json`
4. 已存在的真实环境变量
5. CLI 参数

注意：真实环境变量优先级比 `.env` 高。

---

## 你读代码时最值得先看哪几个文件

如果想最快建立整体理解，建议按这个顺序看：

1. [cli.py](../activity_collector/cli.py) 或 [activity_intelligence/cli.py](cli.py)
2. [agent.py](agent.py)
3. [llm.py](llm.py)
4. [tools.py](tools.py)
5. [repository.py](repository.py)
6. [prompts.py](prompts.py)
7. [topic.py](topic.py)
8. [models.py](models.py)

这个顺序基本就是“入口 -> 调度 -> 模型 -> 工具 -> 数据 -> 规则”。

---

## 目前的边界和限制

- 它不采集数据
- 它不执行 shell
- 它不写本地文件系统
- 它不能凭空编造结论
- 它依赖本地数据库里已有证据
- 主题识别仍然偏规则化，不是真正的学习型主题模型

---

## 一句话总结

`activity_intelligence` 的本质是：

> 用 LLM 作为调度层，用本地 SQLite 作为证据源，用一组只读工具把活动数据整理成可读的中文分析报告。

如果你愿意，我下一步可以继续给你补一份：

- **“文件级导读版”**：每个文件 1-2 句说明
- 或者 **“调用流程图版”**：把 ask 的执行过程画成更直观的步骤图
