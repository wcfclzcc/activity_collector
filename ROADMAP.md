# Activity Collector 后续发展计划

> 最后更新：2026-06-04

本文档规划项目的三阶段演进路线，聚焦**采集降噪**、**AI 自动化**、**推送集成**三大方向。

---

## 📋 目录

- [Phase 1：采集端优化（近期）](#phase-1采集端优化近期)
- [Phase 2：AI 智能分析增强（中期）](#phase-2ai-智能分析增强中期)
- [Phase 2.5：前端智能看板（中期）](#phase-25前端智能看板中期)
- [Phase 3：推送与集成（远期）](#phase-3推送与集成远期)
- [技术债务与基础设施](#技术债务与基础设施)
- [里程碑时间线](#里程碑时间线)

---

## Phase 1：采集端优化（近期）

> 目标：降低噪音、减少存储占用、提升数据质量

### 1.1 进程过滤机制

**现状**：`config.json` 中已有 `ignore_processes` 列表，但当前仅忽略系统进程（dwm、explorer 等）。

**增强方案**：

```json
// activity_collector.config.json
{
  "ignore_list": {
    // 进程名精确匹配
    "processes": ["WeChat.exe", "QQ.exe", "TIM.exe", "DingTalk.exe", "Feishu.exe"],
    // 窗口标题关键词模糊匹配
    "title_keywords": ["微信", "QQ", "钉钉", "飞书", "企业微信"],
    // 窗口类名匹配（用于系统级过滤）
    "window_classes": ["WeChatMainWndForPC", "ChatWnd"],
    // 白名单模式：仅采集这些进程（为空时使用黑名单模式）
    "whitelist_only": []
  }
}
```

**实现要点**：
- [ ] 修改 `collector.py` 的 `_is_ignored()` 方法，支持三种过滤维度
- [ ] 在 `config.py` 中扩展 `IgnoreList` 配置结构
- [ ] 提供 CLI 命令 `ac config ignore add <process>` 快速添加
- [ ] 支持热重载配置（发送信号或文件监听）

**过滤级别设计**：

| 级别 | 说明 | 存储行为 |
|------|------|----------|
| `skip` | 完全跳过，不截图不记录 | 无 |
| `silent` | 记录窗口事件，但不截图 | 仅 raw_events |
| `blur` | 截图但模糊敏感内容 | 截图+模糊标记 |

### 1.2 截图压缩优化

**现状**：当前使用 JPEG 格式，quality=85，无缩放。

**优化方案**：

| 优化项 | 当前 | 目标 | 预计节省 |
|--------|------|------|----------|
| JPEG quality | 85 | 60-70（按内容类型自适应） | 30-40% |
| 分辨率缩放 | 1.0x | 0.5x-0.75x（按窗口大小） | 50-60% |
| 格式 | JPEG | WebP（可选） | 额外 20-30% |
| 去重策略 | pHash 阈值 | + 连续相似帧合并 | 减少帧数 20% |

**具体实现**：

```python
# capture.py 增强
class CaptureConfig:
    # 自适应质量
    quality_by_app: dict = {
        "browser": 60,      # 浏览器内容简单，低质量足够
        "code_editor": 75,  # 代码需要清晰度
        "default": 70
    }

    # 分辨率缩放
    max_width: int = 1920
    scale_factor: float = 0.5  # 存储时缩放到 50%

    # WebP 支持
    format: str = "webp"  # "jpeg" | "webp"
```

**存储空间预估**：
- 当前：约 13 天数据，假设每天 ~500 张截图 × 200KB = 100MB/天
- 优化后：约 50-70KB/张，每天 ~25-35MB，月度节省 ~2GB

### 1.3 数据生命周期管理

**新增功能**：自动清理过期数据

```python
# 新增 lifecycle.py
class DataLifecycle:
    def cleanup(self, retention_days: int = 30):
        """清理 N 天前的截图和数据库记录"""

    def archive(self, before_date: str, archive_path: str):
        """归档指定日期前的数据到压缩包"""

    def stats(self) -> StorageStats:
        """统计存储使用情况"""
```

**CLI 命令**：
```bash
ac cleanup --days 30          # 清理 30 天前的截图
ac archive --before 2026-05-01 # 归档 5 月数据
ac stats                       # 查看存储统计
```

---

## Phase 2：AI 智能分析增强（中期）

> 目标：自动化日报生成、跨项目关联、智能洞察

### 2.1 每日自动总结

**新增功能**：定时任务自动生成每日工作日报

```typescript
// lib/scheduler/daily-summary.ts
interface DailySummaryJob {
  // 每天 23:00 自动生成当天日报
  cron: "0 23 * * *";

  // 分析维度
  dimensions: [
    "coding_time",        // 编码时长
    "meeting_time",       // 会议时长
    "browsing_time",      // 浏览时长
    "focus_sessions",     // 专注时段
    "app_switches",       // 应用切换频率
    "key_accomplishments" // 关键成果（AI 提取）
  ];

  // 输出格式
  outputs: {
    markdown: true,       // 生成 Markdown 文件
    json: true,           // 结构化数据（供其他系统消费）
    push: true            // 是否推送通知
  };
}
```

**实现架构**：

```
┌─────────────────────────────────────────────────────────┐
│  Daily Summary Pipeline                                 │
│                                                         │
│  23:00 触发                                             │
│    ↓                                                    │
│  [1] 数据采集                                           │
│    - 查询当天 raw_events / frames / interaction_events   │
│    - 聚合窗口时间、应用使用统计                           │
│    ↓                                                    │
│  [2] AI 分析                                            │
│    - 调用 generateDailyReport 工具                      │
│    - 识别关键工作成果                                    │
│    - 评估专注度和效率                                    │
│    ↓                                                    │
│  [3] 项目关联                                           │
│    - 匹配项目目录（基于窗口标题/进程名）                  │
│    - 关联 Git 提交记录                                  │
│    - 关联任务管理系统（如有集成）                         │
│    ↓                                                    │
│  [4] 报告生成                                           │
│    - Markdown 日报                                      │
│    - JSON 结构化数据                                    │
│    - 存入 analysis_cache                                │
│    ↓                                                    │
│  [5] 推送分发                                           │
│    - 写入本地文件                                       │
│    - 推送到配置的 Webhook                               │
│    - 更新 AI 助手                                       │
└─────────────────────────────────────────────────────────┘
```

### 2.2 项目进度自动追踪

**新增功能**：自动关联多个项目的进度

```typescript
// lib/ai/project-tracker.ts
interface ProjectConfig {
  name: string;
  // 识别规则
  identifiers: {
    paths: string[];        // 项目目录路径
    processes: string[];    // 相关进程名
    title_patterns: string[]; // 窗口标题正则
    git_repos: string[];    // Git 仓库路径
  };
  // 进度追踪
  tracking: {
    milestones: Milestone[];  // 里程碑定义
    tasks: TaskSource;        // 任务来源（本地/Git Issues/看板）
    metrics: string[];        // 关注的指标
  };
}
```

**示例配置**：

```json
{
  "projects": [
    {
      "name": "Activity Collector",
      "identifiers": {
        "paths": ["D:\\Project\\activity_collector"],
        "processes": ["code.exe", "cursor.exe"],
        "title_patterns": ["activity.collector", "activity-intelligence"],
        "git_repos": ["D:\\Project\\activity_collector\\.git"]
      },
      "tracking": {
        "milestones": [
          { "name": "v1.0 采集优化", "due": "2026-06-30", "keywords": ["过滤", "压缩", "噪音"] },
          { "name": "v2.0 AI 增强", "due": "2026-07-31", "keywords": ["日报", "自动", "推送"] }
        ],
        "metrics": ["coding_hours", "commit_count", "files_changed"]
      }
    }
  ]
}
```

**进度报告示例**：

```markdown
## 📊 项目进度周报 (2026-06-02 ~ 2026-06-08)

### Activity Collector
- **本周投入**: 18.5 小时（编码 12h / 调试 4h / 文档 2.5h）
- **里程碑进度**: v1.0 采集优化 ████████░░ 80%
- **关键成果**:
  - ✅ 完成进程过滤机制
  - ✅ 截图压缩优化上线
  - 🔄 数据生命周期管理（进行中）
- **下周计划**:
  - 完成数据归档功能
  - 开始 Phase 2 AI 分析增强

### 其他项目
- **项目B**: 本周 6 小时，进度 45%
- **项目C**: 本周 2 小时，进度 20%
```

### 2.3 AI 工具结果缓存

**现状**：每次查询都重新调用 AI，消耗 token。

**优化方案**：多级缓存策略

```typescript
// lib/cache/strategy.ts
interface CacheStrategy {
  // L1: 查询结果缓存（完全相同的查询）
  queryCache: {
    ttl: "1h";
    key: hash(prompt + timeRange + filters);
  };

  // L2: 中间数据缓存（时间线、聚合数据等）
  dataCache: {
    ttl: "5min";
    key: hash(query_type + date_range);
    invalidateOn: ["new_data"];  // 新数据写入时失效
  };

  // L3: AI 分析结果缓存（日报、周报等）
  analysisCache: {
    ttl: "24h";  // 日报缓存一天
    key: hash(report_type + date);
  };
}
```

**缓存实现**：

```typescript
// lib/cache/index.ts
class AnalysisCache {
  // 检查缓存
  async get<T>(key: string): Promise<T | null>;

  // 写入缓存
  async set<T>(key: string, value: T, ttl?: number): Promise<void>;

  // 失效缓存
  async invalidate(pattern: string): Promise<void>;

  // 缓存统计
  async stats(): Promise<CacheStats>;
}
```

**缓存命中率目标**：
- 查询缓存：> 60%（相同问题重复提问）
- 数据缓存：> 80%（5 分钟内重复查询）
- 分析缓存：> 90%（日报等定时报告）

### 2.4 跨会话上下文保持

**新增功能**：AI 记住之前的分析结论

```typescript
// lib/memory/session-memory.ts
interface SessionMemory {
  // 用户偏好
  preferences: {
    reportFormat: "concise" | "detailed";
    focusAreas: string[];
    ignoreApps: string[];
  };

  // 历史结论
  conclusions: {
    date: string;
    insights: string[];
    actionItems: string[];
  }[];

  // 项目知识
  projectKnowledge: {
    [project: string]: {
      techStack: string[];
      commonTasks: string[];
      painPoints: string[];
    };
  };
}
```

---

## Phase 2.5：前端智能看板（中期）

> 目标：从对话工具升级为智能项目管理平台

### 2.5.1 功能概述

前端不再只是 AI 对话入口，而是成为**智能项目管理中心**：

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Activity Intelligence                                                      │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │  [ Dashboard ]  [ Projects ]  [ Tasks ]  [ Timeline ]  [ Chat ]    │    │
│  └─────────────────────────────────────────────────────────────────────┘    │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │                                                                     │    │
│  │   📊 Today's Summary                    🎯 Active Projects          │    │
│  │   ┌─────────────────────────┐          ┌─────────────────────┐     │    │
│  │   │ Coding    4.5h ████░░  │          │ Activity Collector  │     │    │
│  │   │ Meetings  1.2h █░░░░░  │          │ ████████░░ 80%      │     │    │
│  │   │ Research  2.1h ██░░░░  │          │                     │     │    │
│  │   │ Focus     78%         │          │ Project B           │     │    │
│  │   └─────────────────────────┘          │ ████░░░░░░ 40%      │     │    │
│  │                                        └─────────────────────┘     │    │
│  │   📋 Today's Tasks                                                │    │
│  │   ┌─────────────────────────────────────────────────────────────┐  │    │
│  │   │ ☑ 完成进程过滤机制                    [Activity Collector]   │  │    │
│  │   │ ☑ 截图压缩优化                        [Activity Collector]   │  │    │
│  │   │ □ 数据生命周期管理                    [Activity Collector]   │  │    │
│  │   │ □ 代码审查 - PR #42                   [Project B]           │  │    │
│  │   └─────────────────────────────────────────────────────────────┘  │    │
│  │                                                                     │    │
│  └─────────────────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 2.5.2 数据模型扩展

**新增表结构**（Drizzle schema）：

```typescript
// lib/db/schema.ts 新增

// 项目表
export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),                    // 项目 ID
  name: text("name").notNull(),                   // 项目名称
  description: text("description"),               // 项目描述
  color: text("color").default("#3b82f6"),        // 标识颜色
  status: text("status").default("active"),       // active / paused / archived
  
  // 识别规则（JSON）
  identifiers: text("identifiers", { mode: "json" }).$type<{
    paths?: string[];           // 项目目录路径
    processes?: string[];       // 相关进程名
    titlePatterns?: string[];   // 窗口标题正则
    gitRepos?: string[];        // Git 仓库路径
  }>(),
  
  // 进度追踪配置（JSON）
  trackingConfig: text("tracking_config", { mode: "json" }).$type<{
    milestones?: { name: string; due: string; keywords: string[] }[];
    metrics?: string[];
  }>(),
  
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" }),
});

// 任务表
export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(),
  projectId: text("project_id").references(() => projects.id),
  title: text("title").notNull(),
  description: text("description"),
  status: text("status").default("todo"),         // todo / in_progress / done / cancelled
  priority: text("priority").default("medium"),   // low / medium / high / urgent
  dueDate: integer("due_date", { mode: "timestamp" }),
  
  // AI 分析字段
  source: text("source").default("manual"),       // manual / ai_detected / git_issue
  aiConfidence: real("ai_confidence"),            // AI 识别置信度
  detectedFrom: text("detected_from"),            // 检测来源（对话ID、提交等）
  
  // 关联
  parentTaskId: text("parent_task_id"),           // 父任务（支持子任务）
  tags: text("tags", { mode: "json" }).$type<string[]>(),
  
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" }),
  completedAt: integer("completed_at", { mode: "timestamp" }),
});

// 里程碑表
export const milestones = sqliteTable("milestones", {
  id: text("id").primaryKey(),
  projectId: text("project_id").references(() => projects.id),
  name: text("name").notNull(),
  description: text("description"),
  dueDate: integer("due_date", { mode: "timestamp" }),
  status: text("status").default("pending"),      // pending / in_progress / completed / overdue
  
  // 进度计算
  totalTasks: integer("total_tasks").default(0),
  completedTasks: integer("completed_tasks").default(0),
  
  createdAt: integer("created_at", { mode: "timestamp" }),
});

// 每日统计表（用于趋势图表）
export const dailyStats = sqliteTable("daily_stats", {
  id: text("id").primaryKey(),
  date: text("date").notNull(),                   // YYYY-MM-DD
  projectId: text("project_id").references(() => projects.id),
  
  // 时间统计（秒）
  codingTime: integer("coding_time").default(0),
  meetingTime: integer("meeting_time").default(0),
  browsingTime: integer("browsing_time").default(0),
  otherTime: integer("other_time").default(0),
  
  // 效率指标
  focusScore: real("focus_score"),                 // 0-100
  appSwitches: integer("app_switches").default(0),
  tasksCompleted: integer("tasks_completed").default(0),
  
  // AI 生成的摘要
  aiSummary: text("ai_summary"),
  keyAccomplishments: text("key_accomplishments", { mode: "json" }).$type<string[]>(),
});
```

### 2.5.3 页面设计

#### Dashboard 页面（主页）

**路由**: `/dashboard` 或 `/`

**布局**：

```
┌─────────────────────────────────────────────────────────────────┐
│  Header: 日期选择器 | 快捷操作 | 通知 | 用户头像               │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────────────────┐  ┌─────────────────────────────────┐  │
│  │  Today's Summary    │  │  Project Progress               │  │
│  │                     │  │                                 │  │
│  │  ⏱️ 总工作时长      │  │  [环形进度图]                    │  │
│  │     7h 48m          │  │                                 │  │
│  │                     │  │  Activity Collector  80%        │  │
│  │  🎯 专注度          │  │  Project B           40%        │  │
│  │     78/100          │  │  Project C           20%        │  │
│  │                     │  │                                 │  │
│  │  ✅ 完成任务        │  └─────────────────────────────────┘  │
│  │     5 项            │                                        │
│  │                     │  ┌─────────────────────────────────┐  │
│  │  📱 应用切换        │  │  Time Distribution              │  │
│  │     127 次          │  │                                 │  │
│  │                     │  │  [柱状图/饼图]                   │  │
│  └─────────────────────┘  │                                 │  │
│                           └─────────────────────────────────┘  │
│                                                                 │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │  Tasks for Today                                            ││
│  │                                                             ││
│  │  ☑ 完成进程过滤机制           [Activity Collector] [High]   ││
│  │  ☑ 截图压缩优化               [Activity Collector] [High]   ││
│  │  □ 数据生命周期管理           [Activity Collector] [Medium] ││
│  │  □ 代码审查 - PR #42          [Project B]          [Medium] ││
│  │  □ 更新文档                   [Activity Collector] [Low]    ││
│  │                                                             ││
│  │  [+ Add Task]                                               ││
│  └─────────────────────────────────────────────────────────────┘│
│                                                                 │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │  Recent Activity Timeline                                   ││
│  │                                                             ││
│  │  09:00 ─── VS Code ─────────── coding activity_collector    ││
│  │  10:30 ─── Chrome ──────────── browsing docs.nextjs.org     ││
│  │  11:00 ─── VS Code ─────────── coding activity-intelligence ││
│  │  12:00 ─── 微信 ────────────── [filtered]                   ││
│  │  ...                                                        ││
│  └─────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────┘
```

**组件**：

```typescript
// app/dashboard/page.tsx
export default function DashboardPage() {
  return (
    <div className="grid grid-cols-12 gap-4 p-4">
      {/* 左侧：今日概览 */}
      <div className="col-span-4 space-y-4">
        <TodaySummaryCard />
        <TaskListCard />
      </div>
      
      {/* 右侧：项目和图表 */}
      <div className="col-span-8 space-y-4">
        <ProjectProgressGrid />
        <TimeDistributionChart />
        <ActivityTimeline />
      </div>
    </div>
  );
}
```

#### Projects 页面

**路由**: `/projects`

**功能**：
- 项目列表（卡片/列表视图切换）
- 项目详情弹窗
- 添加/编辑项目
- 项目识别规则配置

**项目卡片设计**：

```
┌─────────────────────────────────────────────────────────────┐
│  🟢 Activity Collector                                      │
│                                                             │
│  Progress: ████████████░░░░░░░░░░ 60%                      │
│                                                             │
│  📅 Milestones                                              │
│  ├─ ✅ v1.0 采集优化     (2026-06-15)                      │
│  ├─ 🔄 v1.5 数据优化     (2026-06-30)                      │
│  └─ ⏳ v2.0 AI 增强      (2026-07-31)                      │
│                                                             │
│  📊 This Week                                               │
│  ├─ ⏱️ 12.5h 投入时间                                       │
│  ├─ ✅ 8 任务完成                                           │
│  └─ 📈 3 commits                                            │
│                                                             │
│  🎯 Active Tasks (3)                                        │
│  ├─ □ 数据生命周期管理                                      │
│  ├─ □ AI 缓存优化                                          │
│  └─ □ 推送系统设计                                          │
│                                                             │
│  [View Details]  [Edit]                                     │
└─────────────────────────────────────────────────────────────┘
```

#### Tasks 页面

**路由**: `/tasks`

**视图模式**：

1. **Todo List 视图**（默认）
2. **看板视图**（按状态分列）
3. **日历视图**（按截止日期）

**Todo List 视图**：

```
┌─────────────────────────────────────────────────────────────┐
│  Tasks                                    [Filter] [Sort]   │
│                                                             │
│  ┌─────────────────────────────────────────────────────────┐│
│  │  🔴 Urgent                                              ││
│  │  ┌─────────────────────────────────────────────────────┐││
│  │  │ □ 修复采集器内存泄漏        [Activity Collector]    │││
│  │  │   Due: Today | Detected from: error logs           │││
│  │  └─────────────────────────────────────────────────────┘││
│  ├─────────────────────────────────────────────────────────┤│
│  │  🟠 High                                                ││
│  │  ┌─────────────────────────────────────────────────────┐││
│  │  │ □ 数据生命周期管理          [Activity Collector]    │││
│  │  │   Due: 2026-06-15 | Subtasks: 2/5                  │││
│  │  │                                                     │││
│  │  │ □ 完成 API 文档             [Project B]            │││
│  │  │   Due: 2026-06-10 | From: Git Issue #23            │││
│  │  └─────────────────────────────────────────────────────┘││
│  ├─────────────────────────────────────────────────────────┤│
│  │  🟡 Medium                                              ││
│  │  ...                                                    ││
│  └─────────────────────────────────────────────────────────┘│
│                                                             │
│  [+ Add Task]                                               │
└─────────────────────────────────────────────────────────────┘
```

**看板视图**：

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Tasks - Board View                                [Filter] [Group By]     │
│                                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │  📋 Todo     │  │  🔄 In Prog  │  │  ✅ Done     │  │  ❌ Cancelled│   │
│  │              │  │              │  │              │  │              │   │
│  │ ┌──────────┐ │  │ ┌──────────┐ │  │ ┌──────────┐ │  │              │   │
│  │ │ 数据生命 │ │  │ │ AI 缓存  │ │  │ │ 进程过滤 │ │  │   (empty)    │   │
│  │ │ 周期管理 │ │  │ │ 优化     │ │  │ │ 机制     │ │  │              │   │
│  │ │          │ │  │ │          │ │  │ │          │ │  │              │   │
│  │ │ 🟡 Med   │ │  │ │ 🟠 High  │ │  │ │ ✅ 6/4   │ │  │              │   │
│  │ └──────────┘ │  │ └──────────┘ │  │ └──────────┘ │  │              │   │
│  │              │  │              │  │              │  │              │   │
│  │ ┌──────────┐ │  │ ┌──────────┐ │  │ ┌──────────┐ │  │              │   │
│  │ │ 推送系统 │ │  │ │          │ │  │ │ 截图压缩 │ │  │              │   │
│  │ │ 设计     │ │  │ │          │ │  │ │ 优化     │ │  │              │   │
│  │ │          │ │  │ │          │ │  │ │          │ │  │              │   │
│  │ │ 🟡 Med   │ │  │ │          │ │  │ │ ✅ 6/4   │ │  │              │   │
│  │ └──────────┘ │  │ └──────────┘ │  │ └──────────┘ │  │              │   │
│  │              │  │              │  │              │  │              │   │
│  │ [+ Add]      │  │              │  │              │  │              │   │
│  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
```

#### Timeline 页面

**路由**: `/timeline`

**功能**：可视化每日/每周时间分配

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Timeline                      [Day] [Week] [Month]    [< June 2026 >]     │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │  Week View: 2026-06-02 ~ 2026-06-08                                   ││
│  │                                                                         ││
│  │         Mon     Tue     Wed     Thu     Fri     Sat     Sun            ││
│  │  08:00  ┌───┐                                                  ▲       ││
│  │         │ C │                                                  │       ││
│  │  09:00  │ o │  ┌───┐                                          │       ││
│  │         │ d │  │ R │                                          │       ││
│  │  10:00  │ e │  │ e │  ┌───┐                                   │       ││
│  │         │   │  │ s │  │ C │                                   │       ││
│  │  11:00  │   │  │ e │  │ o │  ┌───┐                            ▼       ││
│  │         │   │  │ a │  │ d │  │ M │                                    ││
│  │  12:00  └───┘  │ r │  │ e │  │ e │  ┌───┐                            ││
│  │                 │ c │  │   │  │ e │  │   │                            ││
│  │  13:00          │ h │  │   │  │ t │  │   │                            ││
│  │                 └───┘  └───┘  │ i │  │   │                            ││
│  │  14:00                        │ n │  │   │                            ││
│  │                               │ g │  │   │                            ││
│  │  ...                          └───┘  └───┘                            ││
│  │                                                                         ││
│  │  Legend: [■ Coding] [■ Research] [■ Meeting] [■ Browsing] [■ Other]   ││
│  └─────────────────────────────────────────────────────────────────────────┘│
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │  Daily Focus Trend (Last 30 Days)                                      ││
│  │                                                                         ││
│  │  100│                                                                  ││
│  │   80│      ╭─╮   ╭─╮       ╭───╮                                      ││
│  │   60│  ╭──╮│ │╭─╮│ │╭─╮   │   │╭─╮                                    ││
│  │   40│  │  ││ ││ ││ ││ │╭─╮│   ││ │                                    ││
│  │   20│──┴──┴┴─┴┴─┴┴─┴┴─┴┴─┴┴───┴┴─┴──                                  ││
│  │     └─────────────────────────────────────                             ││
│  │       Jun 1                      Jun 30                                ││
│  └─────────────────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────────────────┘
```

### 2.5.4 AI 自动任务识别

**核心功能**：AI 自动从工作数据中识别任务

```typescript
// lib/ai/task-detector.ts

interface DetectedTask {
  title: string;
  description?: string;
  projectId?: string;
  priority: "low" | "medium" | "high" | "urgent";
  source: "commit" | "conversation" | "file_change" | "time_pattern";
  confidence: number;  // 0-1
  evidence: string[];  // 证据（截图、对话、提交等）
}

class TaskDetector {
  // 从 Git 提交中检测任务
  async detectFromCommits(repoPath: string, since: Date): Promise<DetectedTask[]>;
  
  // 从 AI 对话中检测任务
  async detectFromConversation(conversationId: string): Promise<DetectedTask[]>;
  
  // 从文件变更模式中检测任务
  async detectFromFilePatterns(files: string[]): Promise<DetectedTask[]>;
  
  // 从时间模式中检测任务（长时间专注 = 重要任务）
  async detectFromTimePatterns(events: RawEvent[]): Promise<DetectedTask[]>;
}
```

**自动识别规则**：

| 来源 | 规则 | 示例 |
|------|------|------|
| Git Commit | `feat:`, `fix:`, `refactor:` 前缀 | `feat: 添加进程过滤` → 任务 |
| 对话 | AI 对话中提到"需要"、"应该"、"计划" | "需要优化截图压缩" → 建议任务 |
| 文件变更 | 频繁修改同一模块 | 连续修改 `capture.py` → 相关任务 |
| 时间模式 | 长时间专注某项目 | 3小时编码 Activity Collector → 重要任务 |

### 2.5.5 任务操作 API

```typescript
// app/api/tasks/route.ts

// GET /api/tasks - 获取任务列表
// Query: ?status=todo&projectId=xxx&priority=high&dueBefore=2026-06-15
export async function GET(req: Request): Promise<Task[]>;

// POST /api/tasks - 创建任务
export async function POST(req: Request): Promise<Task>;

// PATCH /api/tasks/[id] - 更新任务
export async function PATCH(req: Request): Promise<Task>;

// DELETE /api/tasks/[id] - 删除任务
export async function DELETE(req: Request): Promise<void>;

// POST /api/tasks/batch - 批量操作
// Body: { ids: string[], action: "complete" | "delete" | "move", target?: string }
export async function batchAction(req: Request): Promise<void>;
```

```typescript
// app/api/projects/route.ts

// GET /api/projects - 获取项目列表
// Query: ?status=active&includeStats=true
export async function GET(req: Request): Promise<Project[]>;

// POST /api/projects - 创建项目
export async function POST(req: Request): Promise<Project>;

// GET /api/projects/[id]/progress - 获取项目进度
export async function getProgress(id: string): Promise<ProjectProgress>;

// POST /api/projects/[id]/detect - 触发 AI 任务检测
export async function triggerDetection(id: string): Promise<DetectedTask[]>;
```

```typescript
// app/api/stats/route.ts

// GET /api/stats/daily?date=2026-06-04 - 获取每日统计
export async function getDailyStats(date: string): Promise<DailyStats>;

// GET /api/stats/weekly?week=2026-W23 - 获取每周统计
export async function getWeeklyStats(week: string): Promise<WeeklyStats>;

// GET /api/stats/trend?days=30 - 获取趋势数据
export async function getTrend(days: number): Promise<TrendData>;
```

### 2.5.6 组件架构

```
components/
├── dashboard/
│   ├── today-summary.tsx          # 今日概览卡片
│   ├── task-list.tsx              # 任务列表（内联）
│   ├── project-progress.tsx       # 项目进度网格
│   ├── time-chart.tsx             # 时间分布图表
│   └── activity-timeline.tsx      # 活动时间线
│
├── projects/
│   ├── project-card.tsx           # 项目卡片
│   ├── project-form.tsx           # 项目表单
│   ├── milestone-list.tsx         # 里程碑列表
│   └── identifier-editor.tsx      # 识别规则编辑器
│
├── tasks/
│   ├── task-item.tsx              # 任务项
│   ├── task-form.tsx              # 任务表单
│   ├── task-board.tsx             # 看板视图
│   ├── task-calendar.tsx          # 日历视图
│   └── task-filters.tsx           # 过滤器
│
├── charts/
│   ├── focus-trend.tsx            # 专注度趋势
│   ├── time-distribution.tsx      # 时间分布
│   ├── project-comparison.tsx     # 项目对比
│   └── gantt-chart.tsx            # 甘特图（里程碑）
│
└── shared/
    ├── status-badge.tsx           # 状态标签
    ├── priority-indicator.tsx     # 优先级指示器
    └── progress-bar.tsx           # 进度条
```

### 2.5.7 实现计划

| 阶段 | 功能 | 工作量 |
|------|------|--------|
| **W1** | 数据库 schema + CRUD API | 2 天 |
| **W1** | Dashboard 页面布局 | 1 天 |
| **W2** | 项目管理页面 | 2 天 |
| **W2** | 任务 Todo List 视图 | 2 天 |
| **W3** | 看板视图 | 1 天 |
| **W3** | Timeline 页面 | 2 天 |
| **W4** | AI 任务自动检测 | 2 天 |
| **W4** | 图表组件 | 1 天 |
| **W5** | 联调测试 | 2 天 |

---

## Phase 3：推送与集成（远期）

> 目标：多端推送、AI 助手集成、项目管理闭环

### 3.1 多渠道推送系统

**架构设计**：

```
┌─────────────────────────────────────────────────────────┐
│  Push Manager                                           │
│                                                         │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐   │
│  │ Desktop │  │ Mobile  │  │ Webhook │  │ AI Bot  │   │
│  │ Notify  │  │ Push    │  │ (通用)  │  │ (专用)  │   │
│  └────┬────┘  └────┬────┘  └────┬────┘  └────┬────┘   │
│       │            │            │            │         │
│       └────────────┴────────────┴────────────┘         │
│                        │                                │
│               Push Dispatcher                          │
│                        │                                │
│              ┌─────────┴─────────┐                      │
│              │   Push Channels   │                      │
│              │                   │                      │
│              │  - Windows Toast  │                      │
│              │  - Bark (iOS)     │                      │
│              │  - Server酱       │                      │
│              │  - PushDeer       │                      │
│              │  - Telegram Bot   │                      │
│              │  - DingTalk Bot   │                      │
│              │  - Feishu Bot     │                      │
│              │  - 自定义 Webhook │                      │
│              └───────────────────┘                      │
└─────────────────────────────────────────────────────────┘
```

**推送配置**：

```json
// push-config.json
{
  "channels": [
    {
      "name": "desktop",
      "type": "windows_toast",
      "enabled": true,
      "events": ["daily_summary", "focus_alert", "break_reminder"]
    },
    {
      "name": "mobile",
      "type": "bark",
      "config": {
        "server": "https://api.day.app",
        "device_key": "YOUR_KEY"
      },
      "enabled": true,
      "events": ["daily_summary", "weekly_report"]
    },
    {
      "name": "ai_assistant",
      "type": "webhook",
      "config": {
        "url": "https://your-ai-assistant.com/api/ingest",
        "headers": { "Authorization": "Bearer xxx" }
      },
      "enabled": true,
      "events": ["daily_summary", "project_update"]
    }
  ],
  "schedule": {
    "daily_summary": "23:00",
    "weekly_report": "Sunday 20:00",
    "focus_alert": "realtime"
  }
}
```

### 3.2 AI 助手集成

**目标**：将日报自动同步到 AI 助手进行项目管理

**集成方案 A：MCP Server 模式**

```typescript
// 将 activity-intelligence 作为 MCP Server 暴露
// AI 助手可以通过 MCP 协议查询活动数据

export const mcpServer = {
  name: "activity-collector",
  tools: [
    {
      name: "get_daily_report",
      description: "获取指定日期的工作日报",
      inputSchema: { date: "string" }
    },
    {
      name: "get_project_progress",
      description: "获取项目进度报告",
      inputSchema: { project: "string", period: "string" }
    },
    {
      name: "get_focus_analysis",
      description: "获取专注度分析",
      inputSchema: { date: "string" }
    }
  ]
};
```

**集成方案 B：API 对接模式**

```typescript
// 每日自动推送到 AI 助手
async function syncToAIAssistant(report: DailyReport) {
  // 格式化为 AI 助手可理解的结构
  const payload = {
    type: "daily_standup",
    date: report.date,
    summary: report.summary,
    accomplishments: report.accomplishments,
    blockers: report.blockers,
    tomorrow_plan: report.suggestions,
    metrics: {
      coding_hours: report.metrics.codingTime,
      focus_score: report.metrics.focusScore,
      context_switches: report.metrics.appSwitches
    }
  };

  // 推送到 AI 助手
  await fetch(ASSISTANT_WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}
```

**集成方案 C：双向同步**

```
┌─────────────────┐         ┌─────────────────┐
│ Activity        │         │ AI Assistant    │
│ Collector       │         │ (Cursor/Claude) │
│                 │         │                 │
│  ┌───────────┐  │  日报   │  ┌───────────┐  │
│  │ Daily     │───────────┼─→│ Project   │  │
│  │ Summary   │  │         │  │ Manager   │  │
│  └───────────┘  │         │  └───────────┘  │
│                 │         │                 │
│  ┌───────────┐  │  指令   │  ┌───────────┐  │
│  │ Task      │←──────────┼──│ Task      │  │
│  │ Tracker   │  │         │  │ Creator   │  │
│  └───────────┘  │         │  └───────────┘  │
└─────────────────┘         └─────────────────┘
```

### 3.3 定时推送调度器

**新增模块**：`lib/scheduler/`

```typescript
// lib/scheduler/index.ts
class TaskScheduler {
  private jobs: Map<string, CronJob>;

  // 注册定时任务
  register(name: string, cron: string, handler: () => Promise<void>);

  // 启动调度器
  start();

  // 手动触发
  trigger(name: string);

  // 查看任务状态
  status(): JobStatus[];
}

// 预定义任务
const defaultJobs = {
  daily_summary: {
    cron: "0 23 * * *",      // 每天 23:00
    handler: generateDailySummary
  },
  weekly_report: {
    cron: "0 20 * * 0",      // 每周日 20:00
    handler: generateWeeklyReport
  },
  monthly_cleanup: {
    cron: "0 3 1 * *",       // 每月 1 号 03:00
    handler: cleanupOldData
  },
  realtime_sync: {
    cron: "*/5 * * * *",     // 每 5 分钟
    handler: syncToAssistant
  }
};
```

---

## 技术债务与基础设施

### 数据库优化

- [ ] 为 `raw_events` 表添加 `process_name` + `start_time` 复合索引
- [ ] 为 `frames` 表添加 `event_id` + `captured_at` 索引
- [ ] 考虑将历史数据迁移到单独的归档数据库
- [ ] 实现数据库自动备份机制

### 测试覆盖

- [ ] 采集端单元测试（当前 0%）
- [ ] AI 工具集成测试
- [ ] E2E 测试（采集 → 分析 → 推送全链路）

### 文档完善

- [ ] 用户使用手册
- [ ] API 文档（OpenAPI）
- [ ] 部署指南
- [ ] 贡献者指南

---

## 里程碑时间线

```
2026-06
├── W1-W2: Phase 1.1 进程过滤机制
├── W3: Phase 1.2 截图压缩优化
└── W4: Phase 1.3 数据生命周期管理

2026-07
├── W1: Phase 2.1 每日自动总结
├── W2: Phase 2.2 项目进度追踪
├── W3: Phase 2.3 AI 工具缓存
└── W4: Phase 2.4 上下文保持

2026-08
├── W1-W2: Phase 2.5.1-2 数据库 + Dashboard + 项目页面
├── W3: Phase 2.5.3-4 任务视图 + Timeline
├── W4: Phase 2.5.5-6 AI 任务检测 + 图表组件
└── W5: 联调测试

2026-09
├── W1: Phase 3.1 推送系统框架
├── W2: Phase 3.2 AI 助手集成
├── W3: Phase 3.3 定时调度器
└── W4: 测试、文档、发布 v2.0

2026-10+
└── 持续优化、新功能迭代
```

---

## 优先级排序

| 优先级 | 功能 | 理由 |
|--------|------|------|
| P0 | 进程过滤 | 降低噪音，提升数据质量 |
| P0 | 截图压缩 | 降低存储成本 |
| P1 | 每日自动总结 | 核心价值，减少手动操作 |
| P1 | AI 缓存 | 降低 API 成本 |
| P1 | **前端看板 + 任务管理** | 项目管理核心体验 |
| P2 | 项目进度追踪 | 提升洞察深度 |
| P2 | **AI 任务自动检测** | 减少手动录入 |
| P2 | 推送系统 | 便捷性提升 |
| P3 | AI 助手集成 | 生态打通 |

---

## 快速开始（Phase 1）

```bash
# 1. 配置进程过滤
# 编辑 activity_collector.config.json，添加 ignore_list

# 2. 启用截图压缩
# 修改 capture.py 中的 quality 和 scale_factor

# 3. 测试单次采集
ac run --once

# 4. 查看存储统计
ac stats
```

---

*此文档为活文档，随项目进展持续更新。*
