# Activity Collector

这是从原 Activity Agent 项目中独立出来的采集项目，只负责：

- 轮询 Windows 前台窗口
- 记录窗口上下文事件到 SQLite
- 按窗口变化或时间间隔截图
- 使用 pHash 过滤变化不足的帧
- 可选采集 UIA 控件树并生成内容区域
- 采集鼠标移动、点击、滚轮、键盘输入和窗口焦点事件

## 安装

```bash
python -m venv .venv
. .venv/Scripts/activate
pip install -r requirements.txt
```

## 配置

复制示例环境变量文件：

```bash
cp .env.example .env
```

默认输出：

- 数据库：`data/activity.sqlite`
- 截图：`captures/YYYY-MM-DD/*.jpg`
- 日志：`logs/collector.log`

SQLite 中的 `interaction_events` 表会保存交互事件：

- `event_type`：`mouse`、`keyboard`、`focus`
- `action`：`move`、`down`、`up`、`scroll`、`foreground`
- 鼠标坐标、滚轮方向/距离、按键名、虚拟键码、可打印输入文本
- 当前前台窗口的 hwnd、pid、进程名、标题和窗口矩形

可以用 `.env` 或真实环境变量覆盖：

- `ACTIVITY_COLLECTOR_CONFIG_PATH`
- `ACTIVITY_DB_PATH`
- `ACTIVITY_CAPTURE_ROOT`
- `ACTIVITY_LOG_PATH`
- `ACTIVITY_CAPTURE_INTERVAL`
- `ACTIVITY_JPEG_QUALITY`
- `ACTIVITY_CAPTURE_SCALE_RATIO`
- `ACTIVITY_INTERACTION_ENABLED`
- `ACTIVITY_INTERACTION_MOUSE_MOVE_ENABLED`
- `ACTIVITY_INTERACTION_MOUSE_CLICK_ENABLED`
- `ACTIVITY_INTERACTION_MOUSE_SCROLL_ENABLED`
- `ACTIVITY_INTERACTION_KEYBOARD_ENABLED`
- `ACTIVITY_INTERACTION_FOCUS_ENABLED`
- `ACTIVITY_INTERACTION_MOUSE_MOVE_MIN_INTERVAL_MS`
- `ACTIVITY_INTERACTION_KEYBOARD_CAPTURE_TEXT`
- `ACTIVITY_INTERACTION_FLUSH_INTERVAL_SEC`
- `ACTIVITY_INTERACTION_MAX_BATCH_SIZE`

LLM 相关变量建议放在 `.env` 里：

- `OPENAI_API_KEY`
- `ACTIVITY_LLM_PROVIDER`
- `ACTIVITY_LLM_MODEL`
- `ACTIVITY_LLM_BASE_URL`
- `ACTIVITY_LLM_TIMEOUT_SEC`
- `ACTIVITY_LLM_TEMPERATURE`
- `ACTIVITY_LLM_MAX_TOOL_ROUNDS`

## 运行

```bash
python -m activity_collector.cli run
```

单轮调试：

```bash
python -m activity_collector.cli run --once
```

初始化数据库：

```bash
python -m activity_collector.cli init-db
```

询问本地活动分析 Agent：

```bash
python -m activity_collector.cli ask "给我今天的日报"
python -m activity_intelligence.cli "最近 3 天项目进展到哪了"
```
