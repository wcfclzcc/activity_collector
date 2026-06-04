# API Contracts: Activity Intelligence

**Date**: 2026-06-02
**Feature**: 003-activity-intelligence-js

## 概述

本模块提供以下 HTTP API 接口：
1. Chat API - 发送问题并获取流式响应
2. History API - 查询历史对话
3. Screenshots API - 访问截图文件

## 1. Chat API

### POST /api/chat

发送用户问题，启动 Agent 分析，返回流式响应。

**Request**:

```typescript
// Content-Type: application/json
{
  id: string;           // 对话 ID (UUID)
  message: {
    id: string;         // 消息 ID (UUID)
    role: "user";
    parts: [
      {
        type: "text";
        text: string;   // 用户问题
      }
    ];
  };
  selectedChatModel: string;  // 模型名称
}
```

**Response** (SSE Stream):

```
data: {"type":"thinking","content":"正在解析时间范围..."}

data: {"type":"tool_call","toolName":"resolveTimeRange","input":{"question":"生成今天的日报"}}

data: {"type":"tool_result","toolName":"resolveTimeRange","output":{"range_id":"range_1","explicit":true,...}}

data: {"type":"tool_call","toolName":"getTimeline","input":{"range_id":"range_1","limit":80}}

data: {"type":"tool_result","toolName":"getTimeline","output":{"segments":[...]}}

data: {"type":"answer","content":"## 今日日报\n\n### 主要工作\n\n..."}

data: [DONE]
```

**Error Response**:

```typescript
// 非流式错误响应
{
  error: string;
  details?: string;
}
```

---

## 2. History API

### GET /api/history

获取历史对话列表。

**Request**:

```
GET /api/history?limit=20&offset=0
```

**Query Parameters**:
- `limit` (optional): 返回数量，默认 20
- `offset` (optional): 偏移量，默认 0

**Response**:

```typescript
{
  conversations: [
    {
      id: string;
      question: string;
      answer: string | null;  // 预览（前 200 字符）
      status: "pending" | "completed" | "failed";
      toolCallsCount: number;
      createdAt: string;      // ISO 8601
    }
  ];
  total: number;
  hasMore: boolean;
}
```

### GET /api/history/[id]

获取单个对话的详细信息。

**Request**:

```
GET /api/history/{conversationId}
```

**Response**:

```typescript
{
  conversation: {
    id: string;
    question: string;
    answer: string | null;
    intent: string | null;
    timeRangeStart: string | null;
    timeRangeEnd: string | null;
    toolCallsCount: number;
    status: "pending" | "completed" | "failed";
    createdAt: string;
    updatedAt: string | null;
  };
  messages: [
    {
      id: string;
      role: "user" | "assistant" | "tool";
      type: "thinking" | "tool_call" | "tool_result" | "answer";
      content: string;
      toolName: string | null;
      toolInput: Record<string, unknown> | null;
      toolOutput: Record<string, unknown> | null;
      createdAt: string;
    }
  ];
}
```

### DELETE /api/history/[id]

删除单个对话。

**Request**:

```
DELETE /api/history/{conversationId}
```

**Response**:

```typescript
{
  success: boolean;
}
```

---

## 3. Screenshots API

### GET /api/screenshots/[...path]

访问截图文件。支持缩略图和原图。

**Request**:

```
GET /api/screenshots/{path}
```

**Path Parameters**:
- `path`: 截图文件的相对路径（相对于 captures/ 目录）

**Response**:

- 成功: 返回图片文件（Content-Type: image/png 或 image/jpeg）
- 失败: 返回 404 错误

**Examples**:

```
GET /api/screenshots/2026-06-01/thumb_001.png
GET /api/screenshots/2026-06-01/key_001.png
```

---

## 错误处理

所有 API 遵循统一的错误响应格式：

```typescript
{
  error: string;        // 错误类型
  message: string;      // 用户友好的错误信息
  details?: unknown;    // 详细错误信息（仅开发环境）
}
```

### 常见错误码

| HTTP Status | Error Type | 说明 |
|-------------|------------|------|
| 400 | INVALID_REQUEST | 请求参数错误 |
| 404 | NOT_FOUND | 资源不存在 |
| 500 | INTERNAL_ERROR | 服务器内部错误 |
| 503 | SERVICE_UNAVAILABLE | 服务不可用（如 LLM 调用失败） |

---

## 认证

当前版本不需要认证（个人工具）。未来可扩展为：
- API Key 认证
- OAuth2 认证
- Session 认证
