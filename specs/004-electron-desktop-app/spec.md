# Feature Specification: Electron Windows 桌面客户端

**Feature Branch**: `004-electron-desktop-app`

**Created**: 2026-06-04

**Status**: Draft

**Input**: 用户描述："我准备使用 Electron 将当前项目做成一个 Windows 客户端，架构类似：main process 管理 collector.exe 和 Next.js 本地服务、托盘、窗口、开机启动、退出逻辑、用户数据目录；renderer 加载 http://127.0.0.1:<port>；collector.exe 为 Python 打包产物；web/ 为 Next.js standalone 构建产物"

## 背景

当前 Activity Collector 项目由两个独立组件组成：

1. **activity_collector** — Python 后端，负责采集用户活动数据（截图、窗口事件等），通过 CLI 运行
2. **activity-intelligence** — Next.js 前端，提供 AI 驱动的数据分析和对话界面，需要手动启动开发服务器

**问题**：
- 用户需要分别安装 Python 环境和 Node.js 环境
- 需要手动启动两个独立服务（collector 和 Next.js）
- 没有统一的入口，使用门槛高
- 无法开机自启，每次需要手动操作
- 没有系统托盘，无法在后台静默运行

**目标**：将两个组件打包为一个 Windows 桌面应用，用户双击即可使用，无需关心底层技术细节。

## Clarifications

### Session 2026-06-04

- Q: LLM API Key 配置方式？ → B: 应用内设置页面配置（用户在 Web 界面中输入 API Key）
- Q: 日志和错误报告策略？ → B: 文件日志 + Web 界面查看（设置页面中提供日志查看入口）
- Q: 应用升级时的数据迁移策略？ → A: 覆盖安装保留数据（新版本覆盖旧版本，用户数据目录不变）
- Q: 重复启动行为？ → A: 单实例模式（检测到已有实例时，激活已有窗口并退出新实例）
- Q: AI 功能不可用时的降级策略？ → B: 部分功能可用（采集功能正常，AI 对话功能显示错误提示，提示用户检查网络/API Key）

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 一键安装启动 (Priority: P1)

作为用户，我希望能下载一个安装包，安装后双击图标即可启动整个系统，无需手动配置 Python 或 Node.js 环境。

**Why this priority**: 这是桌面客户端的核心价值——消除环境配置门槛，让非技术用户也能使用。

**Independent Test**: 可以通过在一台干净的 Windows 机器上安装并启动应用，验证 collector 和 Web 界面均正常工作来测试。

**Acceptance Scenarios**:

1. **Given** 用户下载了安装包, **When** 双击运行安装程序, **Then** 应用成功安装到系统中，桌面出现快捷方式
2. **Given** 安装完成, **When** 用户双击桌面图标启动应用, **Then** 系统托盘出现应用图标，浏览器窗口自动打开 Web 界面
3. **Given** 应用已启动, **When** 用户在 Web 界面中提问, **Then** 能正常获取活动数据分析结果（说明 collector 和 Next.js 均在运行）

---

### User Story 2 - 后台静默运行 (Priority: P1)

作为用户，我希望应用能在后台持续采集数据，关闭窗口后不退出，通过托盘图标管理。

**Why this priority**: 活动采集是核心功能，需要长时间不间断运行。如果关闭窗口就退出，采集功能完全失效。

**Independent Test**: 可以通过关闭窗口后检查托盘图标是否存在、collector 进程是否在运行来测试。

**Acceptance Scenarios**:

1. **Given** 应用正在运行, **When** 用户关闭主窗口, **Then** 应用最小化到托盘，collector 继续在后台运行
2. **Given** 应用在托盘中运行, **When** 用户双击托盘图标, **Then** 重新打开主窗口，显示 Web 界面
3. **Given** 应用在托盘中运行, **When** 用户右键托盘图标, **Then** 显示菜单：打开窗口、查看状态、暂停采集、退出

---

### User Story 3 - 开机自动启动 (Priority: P2)

作为用户，我希望系统启动后应用自动运行，无需每次手动打开。

**Why this priority**: 活动采集需要全天候运行，开机自启确保数据完整性。

**Independent Test**: 可以通过启用开机自启后重启系统，验证应用是否自动启动来测试。

**Acceptance Scenarios**:

1. **Given** 用户在设置中启用开机自启, **When** 重启电脑, **Then** 应用自动启动并在托盘中显示图标
2. **Given** 用户在设置中禁用开机自启, **When** 重启电脑, **Then** 应用不会自动启动

---

### User Story 4 - 采集状态可视化 (Priority: P2)

作为用户，我希望直观地看到当前采集器的运行状态（运行中/已暂停/异常）。

**Why this priority**: 用户需要确认系统是否正常工作，异常时需要及时发现。

**Independent Test**: 可以通过暂停/恢复采集，观察托盘图标和 Web 界面中的状态变化来测试。

**Acceptance Scenarios**:

1. **Given** collector 正在运行, **When** 用户查看托盘图标, **Then** 图标显示"运行中"状态（如绿色指示）
2. **Given** 用户通过托盘菜单暂停采集, **When** 暂停生效, **Then** 托盘图标变为"已暂停"状态，collector 进程停止
3. **Given** collector 异常退出, **When** 应用检测到异常, **Then** 托盘图标显示"异常"状态，Web 界面提示用户查看日志

---

### User Story 5 - 一键更新 (Priority: P3)

作为用户，我希望应用能自动检测新版本并提示更新，无需手动下载安装。

**Why this priority**: 降低维护成本，确保用户始终使用最新版本。

**Independent Test**: 可以通过发布一个新版本，验证应用是否弹出更新提示来测试。

**Acceptance Scenarios**:

1. **Given** 有新版本可用, **When** 应用启动或定时检查, **Then** 弹出更新提示，用户可选择立即更新或稍后提醒
2. **Given** 用户选择立即更新, **When** 更新完成, **Then** 应用自动重启到新版本

---

### Edge Cases

- 当 Next.js 服务启动失败时，应用应如何处理？（显示错误提示，提供重试按钮）
- 当 collector.exe 崩溃时，应用应如何处理？（自动重启，托盘显示异常状态）
- 当端口被占用时，应用应如何处理？（自动尝试下一个可用端口）
- 当用户数据目录磁盘空间不足时，应用应如何提示？
- 当 Windows Defender 或杀毒软件拦截子进程时，应用应如何提示用户？
- 当系统休眠后恢复时，collector 是否需要自动恢复运行？
- 当用户未配置 API Key 时，Web 界面中的 AI 功能应如何处理？（显示配置引导提示，指向设置页面）
- 当日志文件过大时应如何处理？（自动轮转，保留最近 7 天日志）
- 当外部 LLM API 不可用时，采集功能继续运行，AI 功能显示错误提示（网络/API Key 相关引导）

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 应用 MUST 将 Python activity_collector 打包为独立的 collector.exe，无需用户安装 Python 环境
- **FR-002**: 应用 MUST 将 Next.js activity-intelligence 构建为 standalone 产物，无需用户安装 Node.js 环境
- **FR-003**: 应用 MUST 在启动时自动启动 collector.exe 子进程
- **FR-004**: 应用 MUST 在启动时自动启动 Next.js 本地服务（选择可用端口）
- **FR-005**: 应用 MUST 在主窗口中加载 Next.js 服务的地址（http://127.0.0.1:<port>）
- **FR-006**: 应用 MUST 提供系统托盘图标，支持右键菜单（打开窗口、查看状态、暂停/恢复采集、退出）
- **FR-007**: 关闭主窗口时，应用 MUST 最小化到托盘而非退出，子进程继续运行
- **FR-008**: 双击托盘图标 MUST 重新打开主窗口
- **FR-009**: 应用 MUST 支持开机自启配置（用户可启用/禁用）
- **FR-010**: 应用 MUST 管理用户数据目录（SQLite 数据库、截图文件等）的位置和生命周期
- **FR-011**: 应用 MUST 监控子进程状态，collector.exe 崩溃时自动重启（最多重试 3 次）
- **FR-012**: 应用 MUST 提供 Windows 安装包（.exe 安装程序）
- **FR-013**: 应用 MUST 在托盘菜单或主界面中显示 collector 运行状态
- **FR-014**: 应用 MUST 支持通过托盘菜单完全退出（停止所有子进程）
- **FR-015**: 应用 MUST 记住窗口大小和位置，下次启动时恢复
- **FR-016**: 应用 MUST 提供设置页面，允许用户配置 LLM API Key，配置保存在本地用户数据目录中
- **FR-017**: 应用 MUST 将主进程、collector、Next.js 的运行日志写入用户数据目录下的日志文件，并在 Web 界面设置页面中提供日志查看入口
- **FR-018**: 应用升级安装时 MUST 保留用户数据目录中的所有数据（数据库、截图、配置、日志），不覆盖用户数据
- **FR-019**: 应用 MUST 采用单实例模式，当检测到已有实例运行时，激活已有窗口并退出新实例
- **FR-020**: 当外部 LLM API 不可用时，应用 MUST 保持采集功能正常运行，AI 对话功能显示错误提示并引导用户检查网络连接或 API Key 配置

### Key Entities

- **应用实例 (App Instance)**: 运行中的桌面应用，包含主进程、renderer 进程、collector 子进程、Next.js 子进程
- **子进程 (Child Process)**: collector.exe 和 Next.js 服务，由主进程管理生命周期
- **用户数据目录 (User Data)**: 存储 SQLite 数据库、截图、配置文件、日志等的目录
- **应用配置 (App Config)**: 用户偏好设置，包括开机自启、窗口状态、端口配置等

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 用户从下载安装包到看到 Web 界面，整个过程不超过 3 分钟
- **SC-002**: 应用启动后 10 秒内，Web 界面可访问
- **SC-003**: 应用连续运行 24 小时无崩溃，collector 子进程稳定采集
- **SC-004**: 关闭窗口后，collector 继续正常采集，数据无丢失
- **SC-005**: 安装包大小不超过 200MB（包含 collector.exe 和 Next.js 产物）
- **SC-006**: 应用内存占用（主进程 + renderer）不超过 300MB
- **SC-007**: 90% 的用户无需查看文档即可完成安装和首次使用

## Assumptions

- 目标平台仅为 Windows 10/11，暂不支持 macOS 或 Linux
- 使用 Electron 框架构建桌面应用（用户明确指定）
- Python activity_collector 将使用 PyInstaller 打包为单文件 collector.exe
- Next.js activity-intelligence 将使用 standalone 输出模式构建
- 应用不需要内嵌 LLM 模型，AI 功能通过外部 API 提供
- 用户数据目录默认位于 %APPDATA%/activity-collector/
- 应用不实现自动更新机制（需要自建更新服务器，复杂度高），仅提供版本检查和手动下载提示
- 端口选择策略：从 13000 开始递增尝试，找到可用端口
- 安装包使用 NSIS 或 Electron Builder 默认打包方案
- 升级安装采用覆盖方式，用户数据目录（%APPDATA%/activity-collector/）不随安装目录变化，升级后数据自动保留
