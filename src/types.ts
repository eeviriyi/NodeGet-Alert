export type ChannelType = 'telegram' | 'webhook'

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

export interface AlertRules {
  offline: OfflineRule
  cpu: PercentRule
  memory: PercentRule
  disk: PercentRule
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

export type ChannelConfig = TelegramChannelConfig | WebhookChannelConfig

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

export type AlertType = 'offline' | 'cpu' | 'memory' | 'disk'

export type PartialAlertRules = {
  offline?: Partial<OfflineRule>
  cpu?: Partial<PercentRule>
  memory?: Partial<PercentRule>
  disk?: Partial<PercentRule>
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
