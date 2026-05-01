import { DEFAULT_CONFIG } from './defaults'
import type { AlertConfig, AlertRules, ChannelConfig, MonitoredNode } from './types'

export function normalizeConfig(value: unknown): AlertConfig {
  const source = isRecord(value) ? value : {}
  return {
    enabled: boolOr(source.enabled, DEFAULT_CONFIG.enabled),
    cooldown_ms: numberOr(source.cooldown_ms, DEFAULT_CONFIG.cooldown_ms),
    rules: normalizeRules(source),
    channels: normalizeChannels(source),
    nodes: normalizeNodes(source.nodes),
  }
}

export function normalizeRules(source: Record<string, unknown>): AlertRules {
  const legacyThresholds = isRecord(source.thresholds) ? source.thresholds : {}
  const rules = isRecord(source.rules) ? source.rules : {}

  return {
    offline: {
      enabled: boolOr(readRule(rules.offline).enabled, DEFAULT_CONFIG.rules.offline.enabled),
      threshold_ms: numberOr(
        readRule(rules.offline).threshold_ms,
        numberOr(source.offline_ms, DEFAULT_CONFIG.rules.offline.threshold_ms),
      ),
    },
    cpu: normalizePercentRule('cpu', readRule(rules.cpu), legacyThresholds.cpu_pct),
    memory: normalizePercentRule('memory', readRule(rules.memory), legacyThresholds.memory_pct),
    disk: normalizePercentRule('disk', readRule(rules.disk), legacyThresholds.disk_pct),
    expire: {
      enabled: boolOr(readRule(rules.expire).enabled, DEFAULT_CONFIG.rules.expire.enabled),
      warn_days: numberOr(
        readRule(rules.expire).warn_days,
        DEFAULT_CONFIG.rules.expire.warn_days,
      ),
    },
  }
}

export function normalizeChannels(source: Record<string, unknown>): ChannelConfig[] {
  const input = Array.isArray(source.channels)
    ? source.channels
    : isRecord(source.channel)
      ? [source.channel]
      : DEFAULT_CONFIG.channels
  const channels = input.map(normalizeChannel).filter(channel => channel != null)
  return channels.length ? channels : DEFAULT_CONFIG.channels
}

export function normalizeNodes(value: unknown): MonitoredNode[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(isRecord)
    .map(item => ({
      uuid: typeof item.uuid === 'string' ? item.uuid : '',
      name: typeof item.name === 'string' ? item.name : undefined,
      enabled: boolOr(item.enabled, true),
      rules: normalizeNodeRules(item.rules),
    }))
    .filter(node => node.uuid)
}

export function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizePercentRule(
  name: 'cpu' | 'memory' | 'disk',
  rule: Record<string, unknown>,
  legacyThreshold: unknown,
): AlertRules[typeof name] {
  return {
    enabled: boolOr(rule.enabled, DEFAULT_CONFIG.rules[name].enabled),
    threshold_pct: numberOr(
      rule.threshold_pct,
      numberOr(legacyThreshold, DEFAULT_CONFIG.rules[name].threshold_pct),
    ),
    duration_ms: numberOr(rule.duration_ms, DEFAULT_CONFIG.rules[name].duration_ms),
  }
}

function normalizeChannel(value: unknown): ChannelConfig | undefined {
  if (!isRecord(value)) return undefined
  const enabled = boolOr(value.enabled, false)
  switch (value.type) {
    case 'telegram':
      return {
        type: 'telegram',
        enabled,
        bot_token: stringOrEmpty(value.bot_token),
        chat_id: stringOrEmpty(value.chat_id),
      }
    case 'webhook':
      return {
        type: 'webhook',
        enabled,
        url: stringOrEmpty(value.url),
        secret: stringOrEmpty(value.secret),
      }
    case 'serverchan':
      return {
        type: 'serverchan',
        enabled,
        send_key: stringOrEmpty(value.send_key),
      }
    case 'bark':
      return {
        type: 'bark',
        enabled,
        server_url: stringOr(value.server_url, 'https://api.day.app'),
        device_key: stringOrEmpty(value.device_key),
      }
    case 'pushplus':
      return {
        type: 'pushplus',
        enabled,
        token: stringOrEmpty(value.token),
        topic: stringOrEmpty(value.topic),
      }
    case 'ntfy':
      return {
        type: 'ntfy',
        enabled,
        server_url: stringOr(value.server_url, 'https://ntfy.sh'),
        topic: stringOrEmpty(value.topic),
        token: stringOrEmpty(value.token),
      }
    case 'feishu':
    case 'dingtalk':
      return {
        type: value.type,
        enabled,
        webhook_url: stringOrEmpty(value.webhook_url),
        secret: stringOrEmpty(value.secret),
      }
    case 'wecom':
      return {
        type: 'wecom',
        enabled,
        webhook_url: stringOrEmpty(value.webhook_url),
      }
    default:
      return undefined
  }
}

function stringOrEmpty(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function stringOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && value ? value : fallback
}

function normalizeNodeRules(value: unknown): MonitoredNode['rules'] | undefined {
  if (!isRecord(value)) return undefined
  return {
    offline: normalizePartialOfflineRule(value.offline),
    cpu: normalizePartialPercentRule(value.cpu),
    memory: normalizePartialPercentRule(value.memory),
    disk: normalizePartialPercentRule(value.disk),
    expire: normalizePartialExpireRule(value.expire),
  }
}

function normalizePartialOfflineRule(value: unknown) {
  if (!isRecord(value)) return undefined
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : undefined,
    threshold_ms: typeof value.threshold_ms === 'number' ? value.threshold_ms : undefined,
  }
}

function normalizePartialPercentRule(value: unknown) {
  if (!isRecord(value)) return undefined
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : undefined,
    threshold_pct: typeof value.threshold_pct === 'number' ? value.threshold_pct : undefined,
    duration_ms: typeof value.duration_ms === 'number' ? value.duration_ms : undefined,
  }
}

function normalizePartialExpireRule(value: unknown) {
  if (!isRecord(value)) return undefined
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : undefined,
    warn_days: typeof value.warn_days === 'number' ? value.warn_days : undefined,
  }
}

function readRule(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {}
}
