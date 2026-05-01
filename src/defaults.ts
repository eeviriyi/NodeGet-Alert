import type { AlertConfig } from './types'

export const CONFIG_NAMESPACE = 'nodeget-alert'
export const CONFIG_KEY = 'config'
export const STATE_NAMESPACE = 'nodeget-alert-state'
export const DEFAULT_CRON = '0 * * * * *'

export const DEFAULT_CONFIG: AlertConfig = {
  enabled: false,
  offline_ms: 180000,
  cooldown_ms: 1800000,
  thresholds: {
    cpu_pct: 90,
    memory_pct: 90,
    disk_pct: 90,
  },
  channel: {
    type: 'telegram',
    enabled: false,
    bot_token: '',
    chat_id: '',
  },
  nodes: [],
}
