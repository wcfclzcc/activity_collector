# 安全政策

Activity Collector 是本地优先的桌面活动记录与分析工具。它可能处理窗口标题、应用名称、浏览器 URL、UI 元数据、截图、交互摘要、日志和 LLM 配置等敏感数据。

## 支持范围

在项目开始发布正式版本前，安全修复默认面向主分支。

## 报告安全问题

如果问题涉及隐私数据泄露、凭据处理、路径穿越、本地提权或远程代码执行，请不要直接创建公开 issue。

请通过 GitHub 的私密安全公告功能报告，或通过仓库维护者 GitHub 主页提供的联系方式沟通。

报告时请尽量包含：

- 受影响的提交或版本。
- 可复现步骤。
- 预期行为和实际行为。
- 是否可能暴露运行数据、截图、API Key 或本地文件。

## 敏感运行数据

不要提交或上传：

- `data/`、`apps/data/`、`captures/`、`logs/`
- `*.sqlite`、`*.sqlite-shm`、`*.sqlite-wal`
- `.env`、`.env.local`、任何包含 LLM API Key 的文件
- `llm.config.json`、`activity_collector.config.json`

发布前建议执行：

```bash
git status --short
git ls-files | rg '(data|captures|logs|egg-info|\.env|node_modules|dist|\.next|sqlite)' | rg -v '^apps/web/\.env\.example$'
```
