import type { AlertConfig } from './types'

export const CONFIG_NAMESPACE = 'nodeget-alert'
export const CONFIG_KEY = 'config'
export const STATE_NAMESPACE = 'nodeget-alert-state'
export const DEFAULT_CRON = '0 * * * * *'

export const DEFAULT_CONFIG: AlertConfig = {
  enabled: false,
  cooldown_ms: 1800000,
  rules: {
    offline: {
      enabled: true,
      threshold_ms: 180000,
    },
    cpu: {
      enabled: true,
      threshold_pct: 90,
      duration_ms: 300000,
    },
    memory: {
      enabled: true,
      threshold_pct: 90,
      duration_ms: 300000,
    },
    disk: {
      enabled: true,
      threshold_pct: 90,
      duration_ms: 300000,
    },
  },
  channels: [
    {
      type: 'telegram',
      enabled: false,
      bot_token: '',
      chat_id: '',
    },
    {
      type: 'webhook',
      enabled: false,
      url: '',
      secret: '',
    },
  ],
  nodes: [],
}
