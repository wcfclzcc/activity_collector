# Research: 活动智能分析 Agent 系统

**Date**: 2026-06-02
**Feature**: [spec.md](spec.md)

## 1. OCR 方案选择

**Decision**: PaddleOCR

**Rationale**:
- 中文识别准确率最高，专为中文场景优化
- 混合中英文、小字体、UI 字体等桌面截图场景表现最好
- pip 安装，不需要外部二进制文件
- 与 Pillow 兼容性好，`np.array(pil_image)` 一行转换
- 按需使用模式匹配（单例避免重复初始化）

**Alternatives considered**:
- Tesseract: 需手动安装外部二进制，中文识别质量最差
- EasyOCR: PyTorch 依赖过重（2GB+），中文准确率不如 PaddleOCR
- Windows 原生 OCR API: 速度最快但 UWP 互操作复杂度高，中文准确率不如 PaddleOCR

**Implementation notes**:
- 新增依赖：`paddlepaddle`, `paddleocr`
- 封装单例 OCR 引擎在 `activity_intelligence/ocr.py`
- 首次运行自动下载模型（~100-150MB），之后离线可用
- 单张截图 OCR 约 0.5-2 秒

## 2. 缓存方案

**Decision**: SQLite 缓存表（非文件系统 JSON）

**Rationale**:
- 项目已有 SQLite 作为唯一数据存储，缓存表保持单一数据源
- 避免文件系统 I/O、目录管理、文件锁等复杂性
- SQLite B-tree 索引天然支持高效键值查询
- 已有 sibling 项目的 `session_fact_cache` 表证明此模式可行

**Schema**:

```sql
CREATE TABLE IF NOT EXISTS tool_result_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cache_key TEXT NOT NULL UNIQUE,
    tool_name TEXT NOT NULL,
    input_hash TEXT NOT NULL,
    time_range_start TEXT,
    time_range_end TEXT,
    query_conditions_json TEXT,
    result_json TEXT NOT NULL,
    source_data_version TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    expires_at TEXT,
    hit_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_tool_cache_key ON tool_result_cache(cache_key);
CREATE INDEX IF NOT EXISTS idx_tool_cache_tool_name ON tool_result_cache(tool_name);
CREATE INDEX IF NOT EXISTS idx_tool_cache_expires ON tool_result_cache(expires_at);
```

**Cache key 设计**:
```
cache_key = SHA1(json.dumps({
    "tool_name": tool_name,
    "input_hash": SHA1(normalized_input_json),
    "time_range": [start_iso, end_iso],
    "conditions": sorted_query_conditions
}, sort_keys=True))
```

**缓存失效策略**（三层组合）:
1. **内容版本失效（主要）**: 存储 `source_data_version`（如 `MAX(ts_end)`），查询时比对
2. **TTL 过期（辅助）**: 设置 `expires_at`，定期清理过期条目
3. **写入时显式失效**: 新数据插入时删除旧版本缓存条目

## 3. 中文待办检测

**Decision**: 两层匹配（关键词集合 + 正则精化）

**Rationale**:
- 中文待办表达以短语为主，关键词集合匹配足够覆盖
- 正则仅用于区分"已完成"和"未完成"的边界情况
- 性能完全满足需求（微秒级）

**关键词集合**:

待办指示词（TODO_KEYWORDS）:
- 直接标记：待确认、待处理、待跟进、待优化、待修改...
- 时间推迟：明天处理、明天做、回头再看、后面优化...
- 未完成状态：还没做、没做完、未完成、未处理...
- 需要类：需要补充、需要修改、需要处理、需要确认...
- 代码标记：TODO、FIXME、HACK、XXX、BUG

完成指示词（DONE_KEYWORDS）:
- 已完成、已处理、已修复、已解决、搞定了、做完了...

**区分完成/未完成策略**:
1. 邻近检查：在匹配位置前后 30 字符窗口内搜索对立关键词
2. 否定模式：中文否定是前缀式（"没做完" vs "做完了"）
3. 窗口标题上下文：如"[完成] PR #123"、"待办事项 - 工作.docx"

## 4. 项目识别方案

**Decision**: 多信号加权匹配，优先级：用户别名 > 文件路径/Git repo > 窗口标题/URL > 应用名

**Rationale**:
- 用户自定义别名最可靠（明确意图）
- 文件路径和 Git repo 是代码级证据
- 窗口标题和 URL 可能有歧义

**实现方式**:
- 维护项目配置表/文件：项目名 → 别名列表、相关路径模式、域名模式
- 匹配时按优先级逐层尝试，首层命中即返回
- 无匹配时返回 null，由 Agent 决定是否询问用户

## 5. 活动切片策略

**Decision**: 按 purpose 参数使用不同切片算法

| purpose          | 切片策略                                 |
| ---------------- | ---------------------------------------- |
| daily_report     | 按时间连续性、应用、窗口主题切分         |
| project_progress | 按项目关键词、文件路径聚合               |
| blog_material    | 按问题处理链路聚合（连续相关窗口）       |
| task_detection   | 按聊天/文档/输入中的任务语义聚合         |
| time_review      | 按应用类别、专注程度、上下文切换聚合     |

**实现方式**:
- 复用现有 `repository.build_timeline()` 作为基础时间线
- 在其上增加 purpose-specific 聚合逻辑
- `clusterTimeline` 工具调用时传入 purpose 参数

## 6. 专注时间分析

**Decision**: 基于窗口切换频率和停留时长的分段算法

**算法**:
1. 按时间排序所有窗口事件
2. 连续同一应用/项目视为一个"专注块"
3. 切换到不同应用视为"上下文切换"
4. 专注块内短暂停留（<2 分钟）的切换忽略
5. 输出：专注时间块列表、总专注时长、切换次数、可能的分心时段

**分心判定**:
- 连续快速切换（<5 分钟内切换 >3 次不同应用）标记为分心
- 长时间停留在社交/娱乐应用（>30 分钟）标记为分心
