# Quickstart: 采集器配置设置页面

**Date**: 2026-06-04

## Overview

本文档提供采集器配置功能的快速开发指南。

## Prerequisites

- Node.js 18+
- Python 3.10+
- Windows 10/11

## Development Setup

### 1. 启动 Electron 应用

```bash
cd apps/desktop
npm install
npm run dev
```

### 2. 启动采集器

```bash
cd packages/collector
pip install -e .
python -m activity_collector.cli
```

### 3. 打开设置页面

在 Electron 应用中导航到设置页面，可以看到新增的"采集器配置"区域。

## Configuration Structure

配置分为 7 个分组：

1. **基础采集**: 轮询间隔
2. **截图**: 截图间隔、JPEG 质量、缩放比例、哈希阈值、缩略图尺寸
3. **UIA**: 启用开关、超时、最大节点数、内容区域比例
4. **交互**: 各类事件开关、最小间隔、批处理大小
5. **过滤**: 忽略进程名称/PID 列表
6. **路径**: 数据库、截图、日志路径
7. **LLM**: API 密钥、模型、温度等

## Testing

### 单元测试

```bash
cd apps/desktop
npm test
```

### E2E 测试

```bash
cd apps/desktop
npm run test:e2e
```

## Key Files

- `apps/web/components/settings/` - 配置 UI 组件
- `apps/desktop/src/main/ipc.ts` - IPC 处理器
- `packages/collector/activity_collector/config.py` - 采集器配置定义

## Troubleshooting

### 配置未生效

1. 检查采集器是否运行
2. 查看日志文件 `logs/collector.log`
3. 尝试重启采集器

### 配置文件损坏

删除 `%APPDATA%\Activity Intelligence\activity_collector.config.json`，采集器会使用默认配置重新创建。
