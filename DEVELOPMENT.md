# 开发文档

## 环境

需要：

- Bun >= 1.3
- Node.js >= 22

安装依赖：

```bash
bun install
```

## 本地检查

```bash
bun run check
```

## 构建

```bash
bun run build
```

构建产物：

```text
dist/nodeget-alert.zip
dist/nodeget-alert-v0.1.0.zip
```

`nodeget-alert.zip` 方便用户下载，`nodeget-alert-v*.zip` 方便发布时确认版本。

## 项目结构

```text
src/             Worker、CLI、配置解析和通知发送
extension/       Dashboard 扩展包源码
examples/        示例配置
scripts/         构建脚本
dist/            构建产物
```

## GitHub Actions

`.github/workflows/package.yml` 会自动构建扩展包。

- push 到 `dev`：构建并上传测试 artifact，供测试用户下载
- push 到 `main`：构建并上传 artifact
- pull request：构建检查
- 手动运行：构建并上传 artifact
- 推送 `v*` tag：构建并发布 GitHub Release

推荐工作流：

1. 日常开发提交到 `dev`。
2. push `dev` 后，从 GitHub Actions 的 `Package` 运行里下载 `nodeget-alert` artifact。
3. 在测试环境上传扩展包并观察 Worker 运行结果。
4. 测试通过后再合并到 `main`。
5. 需要正式发布时，更新 `package.json` 版本并推送 `v*` tag。

`dev` 分支不会自动创建 GitHub Release。只有 `v*` tag 会发布正式 Release。

版本号只需要改 `package.json`。构建脚本会把 `package.json` 的版本写入扩展包里的 `app.json`，并生成带版本号的 zip。

发布示例：

```bash
git tag v0.1.0
git push origin v0.1.0
```

CI 会检查 tag 和 `package.json` 版本是否一致。例如 `package.json` 是 `0.1.0` 时，tag 必须是 `v0.1.0`。

Release 会包含：

```text
nodeget-alert.zip
nodeget-alert-v0.1.0.zip
```

## CLI 测试

CLI 主要用于本地或无 Dashboard 的测试：

```bash
bun run src/cli.ts install --backend ws://127.0.0.1:3000/ --token KEY:SECRET --config ./examples/telegram.json
bun run src/cli.ts run-once --backend ws://127.0.0.1:3000/ --token KEY:SECRET
bun run src/cli.ts result --backend ws://127.0.0.1:3000/ --token KEY:SECRET
bun run src/cli.ts test-webhook --config ./examples/telegram.json
```

普通用户优先使用 Dashboard 扩展包，不需要 CLI。
