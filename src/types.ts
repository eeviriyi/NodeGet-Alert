export type ChannelType = 'telegram'

export interface Thresholds {
  cpu_pct: number
  memory_pct: number
  disk_pct: number
}

export interface ChannelConfig {
  type: 'telegram'
  enabled: boolean
  bot_token: string
  chat_id?: string
}

export interface MonitoredNode {
  uuid: string
  name?: string
  enabled: boolean
}

export interface AlertConfig {
  enabled: boolean
  offline_ms: number
  cooldown_ms: number
  thresholds: Thresholds
  channel: ChannelConfig
  nodes: MonitoredNode[]
}

export interface AlertMessage {
  title: string
  text: string
  severity: 'info' | 'warning' | 'critical' | 'resolved'
}

export type AlertType = 'offline' | 'cpu' | 'memory' | 'disk'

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
  status: 'ok' | 'firing'
  last_sent_at: number
  first_seen_at: number
  last_value?: number
  message?: string
}

export interface StateKvRow {
  namespace: string
  key: string
  value: AlertState | null
}
