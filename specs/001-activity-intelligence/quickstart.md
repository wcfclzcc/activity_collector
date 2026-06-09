# Quickstart: 活动智能分析 Agent 系统

**Date**: 2026-06-02

## 前置条件

- Python >= 3.10
- Windows 10/11
- activity_collector 采集层已运行并产生数据（data/activity.sqlite 存在）

## 安装依赖

```bash
pip install paddlepaddle paddleocr
```

首次运行时 PaddleOCR 会自动下载模型（~100-150MB），之后离线可用。

## 配置

在 `%APPDATA%\activity-intelligence\activity_collector.config.json` 中确认 LLM 配置：

```json
{
  "llm": {
    "provider": "openai_compatible",
    "model": "your-model-name",
    "base_url": "http://localhost:11434/v1",
    "api_key": "sk-...",
    "max_tool_rounds": 8
  }
}
```

## 使用方式

### 基本查询

```bash
# 生成今天的日报
activity-intelligence "生成今天的日报"

# 分析项目进度
activity-intelligence "最近小程序项目进度怎么样？"

# 查找遗忘事项
activity-intelligence "我最近有没有什么事情忘了做？"

# 生成技术博客
activity-intelligence "帮我把今天排查的问题整理成技术博客"

# 时间复盘
activity-intelligence "今天时间主要花在哪里？"
```

### 项目别名配置

在项目根目录创建 `projects.json`：

```json
{
  "projects": [
    {
      "name": "信用报告项目",
      "aliases": ["credit-report-ui", "信用报告"],
      "path_patterns": ["*/credit-report-ui/*"],
      "domain_patterns": ["*.credit.example.com"]
    },
    {
      "name": "家长端小程序",
      "aliases": ["parent-miniapp", "家长端"],
      "path_patterns": ["*/parent-miniapp/*"]
    }
  ]
}
```

## 工具链示例

### 日报生成流程

```text
用户: "生成今天的日报"
  ↓
resolve_time_range(question="生成今天的日报")  → range_id
  ↓
get_activity_profile(range_id)  → 数据概览
  ↓
get_timeline(range_id)  → 基础时间线
  ↓
clusterTimeline(range_id, purpose="daily_report")  → 活动片段
  ↓
deduplicateScreenshots(range_id)  → 去重截图
  ↓
ocrScreenshots(关键截图, max_count=10)  → OCR 文本
  ↓
detectOpenTasks(range_id)  → 待办事项
  ↓
analyzeFocusTime(range_id)  → 专注时间分析
  ↓
generateDailyReport(range_id)  → 最终日报
```

### 项目进度分析流程

```text
用户: "最近小程序项目进度怎么样？"
  ↓
resolve_time_range("最近")  → range_id (最近 7 天)
  ↓
search_topic(range_id, topic="小程序")  → 相关片段
  ↓
identifyProject(相关片段)  → 项目归属
  ↓
getDevContext(range_id, query="小程序")  → 开发上下文
  ↓
getBrowserContext(range_id, query="小程序")  → 浏览器上下文
  ↓
detectOpenTasks(range_id, project="小程序")  → 待办
  ↓
generateProjectProgress(project="小程序", range_id)  → 进度报告
```

## 验证

```bash
# 检查数据库是否有数据
python -c "
import sqlite3
conn = sqlite3.connect('data/activity.sqlite')
print('raw_events:', conn.execute('SELECT COUNT(*) FROM raw_events').fetchone()[0])
print('frames:', conn.execute('SELECT COUNT(*) FROM frames').fetchone()[0])
print('interaction_events:', conn.execute('SELECT COUNT(*) FROM interaction_events').fetchone()[0])
"

# 测试 Agent 基本功能
activity-intelligence "今天我做了什么？"
```

## 常见问题

**Q: OCR 太慢怎么办？**
A: PaddleOCR 首次加载模型需要 3-5 秒，后续调用 0.5-2 秒。可通过减少 `max_count` 参数限制 OCR 截图数量。

**Q: 缓存什么时候失效？**
A: 新数据写入时自动失效。也可通过 `expires_at` TTL 过期。

**Q: 工具调用失败怎么办？**
A: Agent 会降级处理，返回部分结果。单个工具失败不影响其他工具。
