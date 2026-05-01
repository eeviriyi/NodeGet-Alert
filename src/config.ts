import type { AlertConfig, ChannelConfig } from './types'

export async function loadConfig(path: string): Promise<AlertConfig> {
  const file = Bun.file(path)
  const raw = await file.text()
  return parseConfig(JSON.parse(raw))
}

export function parseConfig(value: unknown): AlertConfig {
  if (!isRecord(value)) throw new Error('config must be an object')

  const thresholds = value.thresholds
  if (!isRecord(thresholds)) throw new Error('thresholds must be an object')

  const channel = value.channel
  if (!isRecord(channel)) throw new Error('channel must be an object')

  return {
    enabled: readBool(value.enabled, true),
    offline_ms: readPositiveNumber(value.offline_ms, 'offline_ms'),
    cooldown_ms: readPositiveNumber(value.cooldown_ms, 'cooldown_ms'),
    thresholds: {
      cpu_pct: readPercent(thresholds.cpu_pct, 'thresholds.cpu_pct'),
      memory_pct: readPercent(thresholds.memory_pct, 'thresholds.memory_pct'),
      disk_pct: readPercent(thresholds.disk_pct, 'thresholds.disk_pct'),
    },
    channel: parseChannel(channel),
    nodes: parseNodes(value.nodes),
  }
}

function parseChannel(value: unknown): ChannelConfig {
  if (!isRecord(value)) throw new Error('channel must be an object')
  if (value.type !== 'telegram') {
    throw new Error(`unsupported channel type: ${String(value.type)}`)
  }
  if (typeof value.bot_token !== 'string') {
    throw new Error('channel.bot_token must be a string')
  }
  if (typeof value.chat_id !== 'string') {
    throw new Error('channel.chat_id must be a string')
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
    }))
    .filter(item => item.uuid)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
