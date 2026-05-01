import { DEFAULT_CONFIG } from './defaults'
import type { AlertConfig, AlertRules, ChannelConfig, MonitoredNode } from './types'

export async function loadConfig(path: string): Promise<AlertConfig> {
  const file = Bun.file(path)
  const raw = await file.text()
  return parseConfig(JSON.parse(raw))
}

export function parseConfig(value: unknown): AlertConfig {
  if (!isRecord(value)) throw new Error('config must be an object')

  return {
    enabled: readBool(value.enabled, true),
    cooldown_ms: readPositiveNumber(value.cooldown_ms, 'cooldown_ms'),
    rules: parseRules(value),
    channels: parseChannels(value),
    nodes: parseNodes(value.nodes),
  }
}

function parseChannels(value: Record<string, unknown>): ChannelConfig[] {
  const input = Array.isArray(value.channels)
    ? value.channels
    : isRecord(value.channel)
      ? [value.channel]
      : DEFAULT_CONFIG.channels
  const channels = input.map(parseChannel)
  if (!channels.length) throw new Error('channels must not be empty')
  return channels
}

function parseChannel(value: unknown): ChannelConfig {
  if (!isRecord(value)) throw new Error('channel item must be an object')
  if (value.type === 'webhook') {
    if (typeof value.url !== 'string') {
      throw new Error('webhook channel url must be a string')
    }
    return {
      type: 'webhook',
      enabled: readBool(value.enabled, false),
      url: value.url,
      secret: typeof value.secret === 'string' ? value.secret : '',
    }
  }
  if (value.type !== 'telegram') throw new Error(`unsupported channel type: ${String(value.type)}`)
  if (typeof value.bot_token !== 'string') {
    throw new Error('telegram channel bot_token must be a string')
  }
  if (typeof value.chat_id !== 'string') {
    throw new Error('telegram channel chat_id must be a string')
  }
  return {
    type: 'telegram',
    enabled: readBool(value.enabled, false),
    bot_token: value.bot_token,
    chat_id: value.chat_id,
  }
}

function readBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function readPositiveNumber(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number`)
  }
  return value
}

function readOptionalPositiveNumber(value: unknown, name: string): number | undefined {
  if (value == null) return undefined
  return readPositiveNumber(value, name)
}

function readPercent(value: unknown, name: string): number {
  const n = readPositiveNumber(value, name)
  if (n > 100) throw new Error(`${name} must be <= 100`)
  return n
}

function parseNodes(value: unknown): AlertConfig['nodes'] {
  if (!Array.isArray(value)) return []
  return value
    .filter(isRecord)
    .map(item => ({
      uuid: typeof item.uuid === 'string' ? item.uuid : '',
      name: typeof item.name === 'string' ? item.name : undefined,
      enabled: readBool(item.enabled, false),
      rules: parseNodeRules(item.rules),
    }))
    .filter(item => item.uuid)
}

function parseRules(value: Record<string, unknown>): AlertRules {
  const rules = isRecord(value.rules) ? value.rules : {}
  const legacyThresholds = isRecord(value.thresholds) ? value.thresholds : {}
  return {
    offline: {
      enabled: readBool(readRule(rules.offline).enabled, DEFAULT_CONFIG.rules.offline.enabled),
      threshold_ms:
        readOptionalPositiveNumber(readRule(rules.offline).threshold_ms, 'rules.offline.threshold_ms') ??
        readOptionalPositiveNumber(value.offline_ms, 'offline_ms') ??
        DEFAULT_CONFIG.rules.offline.threshold_ms,
    },
    cpu: parsePercentRule(readRule(rules.cpu), legacyThresholds.cpu_pct, 'cpu'),
    memory: parsePercentRule(readRule(rules.memory), legacyThresholds.memory_pct, 'memory'),
    disk: parsePercentRule(readRule(rules.disk), legacyThresholds.disk_pct, 'disk'),
  }
}

function parsePercentRule(
  value: Record<string, unknown>,
  legacyThreshold: unknown,
  name: 'cpu' | 'memory' | 'disk',
): AlertRules[typeof name] {
  return {
    enabled: readBool(value.enabled, DEFAULT_CONFIG.rules[name].enabled),
    threshold_pct:
      readOptionalPercent(value.threshold_pct, `rules.${name}.threshold_pct`) ??
      readOptionalPercent(legacyThreshold, `thresholds.${name}_pct`) ??
      DEFAULT_CONFIG.rules[name].threshold_pct,
    duration_ms:
      readOptionalPositiveNumber(value.duration_ms, `rules.${name}.duration_ms`) ??
      DEFAULT_CONFIG.rules[name].duration_ms,
  }
}

function readOptionalPercent(value: unknown, name: string): number | undefined {
  if (value == null) return undefined
  return readPercent(value, name)
}

function parseNodeRules(value: unknown): MonitoredNode['rules'] | undefined {
  if (!isRecord(value)) return undefined
  return {
    offline: parsePartialOfflineRule(value.offline),
    cpu: parsePartialPercentRule(value.cpu, 'cpu'),
    memory: parsePartialPercentRule(value.memory, 'memory'),
    disk: parsePartialPercentRule(value.disk, 'disk'),
  }
}

function parsePartialOfflineRule(value: unknown) {
  if (!isRecord(value)) return undefined
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : undefined,
    threshold_ms: readOptionalPositiveNumber(value.threshold_ms, 'node.rules.offline.threshold_ms'),
  }
}

function parsePartialPercentRule(value: unknown, name: string) {
  if (!isRecord(value)) return undefined
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : undefined,
    threshold_pct: readOptionalPercent(value.threshold_pct, `node.rules.${name}.threshold_pct`),
    duration_ms: readOptionalPositiveNumber(value.duration_ms, `node.rules.${name}.duration_ms`),
  }
}

function readRule(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {}
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
