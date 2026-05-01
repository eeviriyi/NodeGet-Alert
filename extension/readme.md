# NodeGet Alert

这是一个 NodeGet Dashboard 告警扩展，用来监控节点离线、CPU、内存和磁盘阈值，并发送通知。

## 使用

安装前请先在 KV 页面创建两个命名空间：

- `nodeget-alert`
- `nodeget-alert-state`

然后打开扩展页面，勾选要监控的节点，填写通知渠道参数，点“发送测试”确认可用，再点“保存配置”。

只有被勾选的节点会触发告警。告警消息会优先显示节点名称，没有名称时显示 UUID。

规则支持全局默认值，也支持对单个节点单独覆盖。CPU、内存和磁盘规则会在持续超过阈值后触发，减少瞬时抖动带来的误报。

通知渠道支持 Telegram 和通用 Webhook，可以同时启用多个渠道。

配置保存到：

```text
nodeget-alert/config
```

告警状态保存到：

```text
nodeget-alert-state/{uuid}:{alert_type}
```

反馈问题时，可以在扩展页面点击“导出调试信息”，把生成的脱敏 JSON 附到 Issue。

需要确认安装是否正常时，可以点击“开始自检”。自检会检查配置、状态、Worker 运行结果、Cron 和通知渠道；通知渠道检查会发送一条测试消息。
