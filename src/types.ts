export type ChannelType =
  | 'telegram'
  | 'webhook'
  | 'serverchan'
  | 'bark'
  | 'pushplus'
  | 'ntfy'
  | 'feishu'
  | 'dingtalk'
  | 'wecom'

export interface RuleBase {
  enabled: boolean
}

export interface OfflineRule extends RuleBase {
  threshold_ms: number
}

export interface PercentRule extends RuleBase {
  threshold_pct: number
  duration_ms: number
}

export interface ExpireRule extends RuleBase {
  warn_days: number
}

export interface AlertRules {
  offline: OfflineRule
  cpu: PercentRule
  memory: PercentRule
  disk: PercentRule
  expire: ExpireRule
}

export interface TelegramChannelConfig {
  type: 'telegram'
  enabled: boolean
  bot_token: string
  chat_id?: string
}

export interface WebhookChannelConfig {
  type: 'webhook'
  enabled: boolean
  url: string
  secret?: string
}

export interface ServerChanChannelConfig {
  type: 'serverchan'
  enabled: boolean
  send_key: string
}

export interface BarkChannelConfig {
  type: 'bark'
  enabled: boolean
  server_url: string
  device_key: string
}

export interface PushPlusChannelConfig {
  type: 'pushplus'
  enabled: boolean
  token: string
  topic?: string
}

export interface NtfyChannelConfig {
  type: 'ntfy'
  enabled: boolean
  server_url: string
  topic: string
  token?: string
}

export interface SignedWebhookChannelConfig {
  type: 'feishu' | 'dingtalk'
  enabled: boolean
  webhook_url: string
  secret?: string
}

export interface WeComChannelConfig {
  type: 'wecom'
  enabled: boolean
  webhook_url: string
}

export type ChannelConfig =
  | TelegramChannelConfig
  | WebhookChannelConfig
  | ServerChanChannelConfig
  | BarkChannelConfig
  | PushPlusChannelConfig
  | NtfyChannelConfig
  | SignedWebhookChannelConfig
  | WeComChannelConfig

export interface MonitoredNode {
  uuid: string
  name?: string
  enabled: boolean
  rules?: PartialAlertRules
}

export interface AlertConfig {
  enabled: boolean
  cooldown_ms: number
  rules: AlertRules
  channels: ChannelConfig[]
  nodes: MonitoredNode[]
}

export interface AlertMessage {
  title: string
  text: string
  severity: 'info' | 'warning' | 'critical' | 'resolved'
}

export type AlertType = 'offline' | 'cpu' | 'memory' | 'disk' | 'expire'

export type PartialAlertRules = {
  offline?: Partial<OfflineRule>
  cpu?: Partial<PercentRule>
  memory?: Partial<PercentRule>
  disk?: Partial<PercentRule>
  expire?: Partial<ExpireRule>
}

export interface DynamicSummary {
  uuid: string
  timestamp?: number
  cpu_usage?: number
  used_memory?: number
  total_memory?: number
  available_memory?: number
  total_space?: number
  available_space?: number
}

export interface AlertState {
  status: 'ok' | 'pending' | 'firing'
  last_sent_at: number
  first_seen_at: number
  last_seen_at?: number
  last_value?: number
  message?: string
}

export interface StateKvRow {
  namespace: string
  key: string
  value: AlertState | null
}

export interface NodeMetadata {
  uuid: string
  expire_time?: string
}
