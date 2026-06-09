# Data Model: 采集器配置设置页面

**Date**: 2026-06-04

## Entities

### CollectorConfig (采集器配置)

采集器运行参数的集合，对应 `%APPDATA%\Activity Intelligence\activity_collector.config.json` 文件内容。

| Field | Type | Default | Range | Description |
|-------|------|---------|-------|-------------|
| poll_interval | float | 0.5 | 0.1-5.0 | 轮询间隔（秒） |
| hash_threshold | int | 6 | 1-20 | 截图哈希阈值 |
| thumb_width | int | 480 | 100-1920 | 缩略图宽度 |
| thumb_height | int | 270 | 100-1080 | 缩略图高度 |
| storage_root | string | 开发模式仓库根目录；打包后 `%LOCALAPPDATA%\Activity Intelligence` | - | 用户可配置的数据存储根目录 |
| db_path | string | `<storage_root>/data/activity.sqlite` | - | 派生数据库路径 |
| capture_root | string | `<storage_root>/captures` | - | 派生截图目录路径 |
| log_path | string | `<storage_root>/logs/collector.log` | - | 派生日志文件路径 |
| ignore_pids | int[] | [] | - | 忽略的进程 PID 列表 |
| ignore_process_names | string[] | [] | - | 忽略的进程名称列表 |

### CaptureConfig (截图配置)

截图相关的配置参数。

| Field | Type | Default | Range | Description |
|-------|------|---------|-------|-------------|
| interval_sec | int | 60 | 1-3600 | 截图间隔（秒） |
| jpeg_quality | int | 75 | 40-95 | JPEG 质量 |
| scale_ratio | float | 1.0 | 0.7-1.0 | 截图缩放比例 |

### UiaConfig (UIA 配置)

UI 自动化相关的配置参数。

| Field | Type | Default | Range | Description |
|-------|------|---------|-------|-------------|
| enabled | bool | true | - | 启用 UIA 功能 |
| timeout_ms | int | 350 | 50-5000 | 超时时间（毫秒） |
| max_nodes | int | 800 | 100-5000 | 最大节点数 |
| min_content_area_ratio | float | 0.25 | 0.1-1.0 | 最小内容区域比例 |
| detector_version | string | "uia_v1" | - | 检测器版本 |

### InteractionConfig (交互配置)

交互事件追踪相关的配置参数。

| Field | Type | Default | Range | Description |
|-------|------|---------|-------|-------------|
| enabled | bool | true | - | 启用交互追踪总开关 |
| mouse_move_enabled | bool | true | - | 鼠标移动追踪 |
| mouse_click_enabled | bool | true | - | 鼠标点击追踪 |
| mouse_scroll_enabled | bool | true | - | 鼠标滚动追踪 |
| keyboard_enabled | bool | true | - | 键盘事件追踪 |
| focus_enabled | bool | true | - | 焦点事件追踪 |
| mouse_move_min_interval_ms | int | 250 | 50-5000 | 鼠标移动最小间隔（毫秒） |
| keyboard_capture_text | bool | true | - | 键盘文本捕获 |
| flush_interval_sec | float | 1.0 | 0.1-60.0 | 事件刷新间隔（秒） |
| max_batch_size | int | 200 | 10-1000 | 最大批处理大小 |

### LlmConfig (LLM 配置)

AI 分析相关的 LLM 参数。

| Field | Type | Default | Range | Description |
|-------|------|---------|-------|-------------|
| api_key | string | "" | - | API 密钥 |
| model | string | "" | - | 模型名称 |
| base_url | string | "" | - | API 基础 URL |
| provider | string | "" | - | 提供商 |
| timeout_sec | int | 60 | 10-300 | 超时时间（秒） |
| temperature | float | 0.2 | 0.0-2.0 | 温度 |
| max_tool_rounds | int | 30 | 1-100 | 最大工具轮次 |

## Relationships

```
CollectorConfig
├── capture: CaptureConfig (1:1)
├── uia: UiaConfig (1:1)
├── interaction: InteractionConfig (1:1)
├── llm: LlmConfig (1:1, stored in .env)
├── ignore_pids: int[] (1:N)
└── ignore_process_names: string[] (1:N)
```

## Validation Rules

所有配置项必须在指定范围内，超出范围的值自动限制到最近的有效边界。

## State Transitions

配置状态：
- **Active**: 配置已加载，采集器使用当前配置运行
- **Pending**: 用户修改了配置，等待保存
- **Saved**: 配置已保存到文件
- **Applied**: 配置已生效（热重载完成）
- **RestartRequired**: 配置需要重启采集器才能生效（仅路径配置）
