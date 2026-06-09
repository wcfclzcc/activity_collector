# IPC Contracts: 采集器配置设置

**Date**: 2026-06-04

## Overview

本文档定义了采集器配置功能的 IPC 接口契约。配置变更通过 IPC 发送给采集器，由采集器统一写入配置文件。

## IPC Channels

### collector:getConfig

获取当前采集器配置。

**Request**: 无参数

**Response**:
```typescript
{
  success: boolean;
  data?: CollectorConfig;
  error?: string;
}
```

### collector:updateConfig

更新采集器配置。采集器接收配置后写入文件并触发热重载。

**Request**:
```typescript
{
  section: 'capture' | 'uia' | 'interaction' | 'filter' | 'path' | 'llm';
  config: Partial<CaptureConfig | UiaConfig | InteractionConfig | FilterConfig | PathConfig | LlmConfig>;
}
```

**Response**:
```typescript
{
  success: boolean;
  requiresRestart?: boolean;  // 路径配置需要重启
  error?: string;
}
```

### collector:resetConfig

重置配置到默认值。

**Request**:
```typescript
{
  section?: 'all' | 'capture' | 'uia' | 'interaction' | 'filter' | 'path' | 'llm';
}
```

**Response**:
```typescript
{
  success: boolean;
  error?: string;
}
```

### collector:validateConfig

验证配置值是否有效。

**Request**:
```typescript
{
  section: string;
  key: string;
  value: any;
}
```

**Response**:
```typescript
{
  valid: boolean;
  error?: string;
  clampedValue?: any;  // 如果值超出范围，返回限制后的值
}
```

## Data Types

### CollectorConfig
参见 data-model.md 中的完整定义。

### FilterConfig
```typescript
{
  ignore_pids: number[];
  ignore_process_names: string[];
}
```

### PathConfig
```typescript
{
  storage_root: string;
  db_path: string;        // derived: <storage_root>/data/activity.sqlite
  capture_root: string;   // derived: <storage_root>/captures
  log_path: string;       // derived: <storage_root>/logs/collector.log
}
```

## Error Codes

| Code | Description |
|------|-------------|
| INVALID_VALUE | 配置值超出有效范围 |
| INVALID_FORMAT | 配置值格式错误 |
| FILE_WRITE_ERROR | 配置文件写入失败 |
| COLLECTOR_NOT_RUNNING | 采集器未运行 |
| RESTART_REQUIRED | 需要重启采集器 |

## Usage Examples

### 获取配置
```typescript
const result = await window.electronAPI.invoke('collector:getConfig');
if (result.success) {
  console.log(result.data);
}
```

### 更新截图配置
```typescript
const result = await window.electronAPI.invoke('collector:updateConfig', {
  section: 'capture',
  config: { interval_sec: 120, jpeg_quality: 90 }
});
if (result.success && result.requiresRestart) {
  alert('请重启采集器以使路径配置生效');
}
```
