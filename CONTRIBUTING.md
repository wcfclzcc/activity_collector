# 贡献指南

欢迎提交问题和改进。这个项目会处理个人活动数据，所以贡献时要优先保证隐私、可复现性和清晰的错误处理。

## 开发环境

要求：

- Windows 10/11
- Node.js 22+
- npm 10+
- Python 3.10+

安装依赖：

```bash
python -m venv .venv
. .venv/Scripts/activate
pip install -r requirements.txt
pip install -e .
npm run install:all
```

启动应用：

```bash
npm run dev
```

运行检查：

```bash
npm run check
npm run typecheck
npm run test:web
```

## Pull Request 要求

- 保持改动聚焦，避免把无关重构和功能改动混在一起。
- 行为变更尽量补测试。
- 不提交本地数据库、截图、日志、构建产物、Python 生成元数据或 API Key。
- 不用兜底逻辑掩盖真实错误；如果出现错误，请定位原因并修复。

## 隐私要求

不要在 issue、PR、截图或日志中包含真实个人活动数据。包括但不限于：

- 真实 SQLite 数据库
- 截图
- 浏览器历史和 URL
- 窗口标题
- LLM API Key
- 本地配置文件
