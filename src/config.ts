import { isRecord, normalizeConfig } from './config-normalize'
import type { AlertConfig, AlertRules, ChannelConfig, MonitoredNode } from './types'

export async function loadConfig(path: string): Promise<AlertConfig> {
  const file = Bun.file(path)
  const raw = await file.text()
  return parseConfig(JSON.parse(raw))
}

export function parseConfig(value: unknown): AlertConfig {
  if (!isRecord(value)) throw new Error('config must be an object')
  const config = normalizeConfig(value)

  readPositiveNumber(config.cooldown_ms, 'cooldown_ms')
  validateRules(config.rules)
  validateChannels(config.channels)
  validateNodes(config.nodes)
  return config
}

function validateChannels(channels: ChannelConfig[]): void {
  if (!channels.length) throw new Error('channels must not be empty')
  for (const channel of channels) {
    if (!channel.enabled) continue
    switch (channel.type) {
      case 'telegram':
        if (!channel.bot_token) throw new Error('enabled telegram channel requires bot_token')
        if (!channel.chat_id) throw new Error('enabled telegram channel requires chat_id')
        break
      case 'webhook':
        if (!channel.url) throw new Error('enabled webhook channel requires url')
        break
      case 'serverchan':
        if (!channel.send_key) throw new Error('enabled serverchan channel requires send_key')
        break
      case 'bark':
        if (!channel.server_url) throw new Error('enabled bark channel requires server_url')
        if (!channel.device_key) throw new Error('enabled bark channel requires device_key')
        break
      case 'pushplus':
        if (!channel.token) throw new Error('enabled pushplus channel requires token')
        break
      case 'ntfy':
        if (!channel.server_url) throw new Error('enabled ntfy channel requires server_url')
        if (!channel.topic) throw new Error('enabled ntfy channel requires topic')
        break
      case 'feishu':
      case 'dingtalk':
      case 'wecom':
        if (!channel.webhook_url) {
          throw new Error(`enabled ${channel.type} channel requires webhook_url`)
        }
        break
    }
  }
}

function readPositiveNumber(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number`)
  }
  return value
}

function validateRules(rules: AlertRules): void {
  readPositiveNumber(rules.offline.threshold_ms, 'rules.offline.threshold_ms')
  validatePercentRule(rules.cpu, 'cpu')
  validatePercentRule(rules.memory, 'memory')
  validatePercentRule(rules.disk, 'disk')
  readNonNegativeNumber(rules.expire.warn_days, 'rules.expire.warn_days')
}

function validatePercentRule(rule: AlertRules['cpu'], name: 'cpu' | 'memory' | 'disk'): void {
  readPositiveNumber(rule.threshold_pct, `rules.${name}.threshold_pct`)
  if (rule.threshold_pct > 100) throw new Error(`rules.${name}.threshold_pct must be <= 100`)
  readNonNegativeNumber(rule.duration_ms, `rules.${name}.duration_ms`)
}

function readNonNegativeNumber(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`${name} must be a non-negative number`)
  }
  return value
}

function validateNodes(nodes: MonitoredNode[]): void {
  for (const node of nodes) {
    if (!node.uuid) throw new Error('node uuid is required')
    if (!node.rules) continue
    if (node.rules.offline?.threshold_ms != null) {
      readPositiveNumber(node.rules.offline.threshold_ms, 'node.rules.offline.threshold_ms')
    }
    for (const name of ['cpu', 'memory', 'disk'] as const) {
      const rule = node.rules[name]
      if (!rule) continue
      if (rule.threshold_pct != null) {
        readPositiveNumber(rule.threshold_pct, `node.rules.${name}.threshold_pct`)
        if (rule.threshold_pct > 100) throw new Error(`node.rules.${name}.threshold_pct must be <= 100`)
      }
      if (rule.duration_ms != null) {
        readNonNegativeNumber(rule.duration_ms, `node.rules.${name}.duration_ms`)
      }
    }
    if (node.rules.expire?.warn_days != null) {
      readNonNegativeNumber(node.rules.expire.warn_days, 'node.rules.expire.warn_days')
    }
  }
}
