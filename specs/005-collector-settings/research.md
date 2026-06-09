# Research: 采集器配置设置页面

**Date**: 2026-06-04

## Research Tasks

### 1. 现有配置系统分析

**Decision**: 复用现有 Electron AppConfig 架构，扩展 collector 配置字段

**Rationale**: 
- 现有 `electron-app-fresh/src/shared/types.ts` 已定义 AppConfig 接口
- 现有 IPC 机制 `config.get/update` 已实现
- 保持架构一致性，降低维护成本

**Alternatives Considered**:
- 直接读写 Python 配置文件：放弃，因为 IPC 已有成熟机制
- 新建独立配置系统：放弃，增加复杂度

### 2. 配置热重载机制

**Decision**: 通过 IPC 发送配置更新请求，采集器监听配置文件变化

**Rationale**:
- 采集器已有 `Settings.from_env()` 方法支持配置加载
- 可以添加文件监听器或 IPC 消息触发配置重新加载
- 与现有架构兼容

**Alternatives Considered**:
- 采集器轮询配置文件：放弃，资源浪费
- 重启采集器进程：放弃，用户体验差

### 3. UI 布局方案

**Decision**: 使用可折叠面板（Accordion）组件

**Rationale**:
- 32+ 配置项需要清晰的分组展示
- 折叠面板可以同时显示多个分组，用户按需展开
- 与现有设置页面风格一致

**Alternatives Considered**:
- 标签页切换：放弃，不便于对比不同分组配置
- 单页滚动：放弃，页面过长影响可读性

### 4. 输入验证策略

**Decision**: 前端实时验证 + 后端保存时验证

**Rationale**:
- 前端验证提供即时反馈，提升用户体验
- 后端验证确保数据完整性，防止绕过前端
- 符合 FR-028 要求

**Alternatives Considered**:
- 仅前端验证：放弃，安全性不足
- 仅后端验证：放弃，用户体验差

### 5. 错误处理策略

**Decision**: 显示具体错误信息，提供修复建议

**Rationale**:
- 用户需要知道具体哪里出错
- 提供修复建议帮助用户快速解决问题
- 符合 Edge Cases 要求

**Alternatives Considered**:
- 显示通用错误信息：放弃，用户无法定位问题
- 静默忽略错误：放弃，配置可能未生效

### 6. 忽略列表管理

**Decision**: 使用可搜索的标签输入框

**Rationale**:
- 进程名称和 PID 需要灵活添加/删除
- 搜索功能帮助用户快速找到已添加的项
- 标签形式直观显示已添加的过滤项

**Alternatives Considered**:
- 简单文本框：放弃，不便于管理多个项
- 下拉选择：放弃，进程列表可能很长

## Summary

所有技术决策已确定，无需额外澄清。关键技术点：
1. 复用现有 Electron IPC 架构
2. 配置热重载通过文件监听或 IPC 消息触发
3. 折叠面板 UI 布局
4. 前后端双重验证
5. 具体错误信息 + 修复建议
6. 可搜索标签输入框管理忽略列表
