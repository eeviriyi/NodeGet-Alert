import { sendAlert } from './channels'
import { CONFIG_KEY, CONFIG_NAMESPACE, DEFAULT_CONFIG, STATE_NAMESPACE } from './defaults'
import type {
  AlertConfig,
  AlertMessage,
  AlertRules,
  AlertState,
  AlertType,
  ChannelConfig,
  DynamicSummary,
  MonitoredNode,
  StateKvRow,
} from './types'

declare function nodeget(method: string, params: Record<string, unknown>): Promise<{ result?: unknown }>

const DEFAULT_FIELDS = [
  'cpu_usage',
  'used_memory',
  'total_memory',
  'total_space',
  'available_space',
  'timestamp',
]

export default {
  async onCron(
    _params: unknown,
    env: {
      token?: string
      config?: AlertConfig
      config_namespace?: string
      config_key?: string
      state_namespace?: string
    },
  ) {
    const token = env.token
    if (!token) throw new Error('env.token is required')

    const config = await loadRuntimeConfig(token, env)
    if (!config?.enabled) return { ok: true, skipped: true }
    const stateNamespace = env.state_namespace ?? STATE_NAMESPACE

    const nodes = config.nodes.filter(node => node.enabled)
    if (!nodes.length) return { ok: true, checked: 0, alerts: 0, skipped: 'no enabled nodes' }

    const now = Date.now()
    const uuids = nodes.map(node => node.uuid)
    const rows = await dynamicSummaryMulti(token, uuids)
    const checks = buildAllChecks(nodes, rows, config, now)
    const oldStates = await readStates(token, stateNamespace, checks.map(check => check.key))
    const updates = evaluateChecks(checks, oldStates, config, now)
    let sent = 0

    for (const update of updates) {
      if (update.message) {
        await sendAlert(config.channels, update.message)
        sent += 1
      }
      await writeState(token, stateNamespace, update)
    }

    return { ok: true, checked: nodes.length, alerts: sent, states: updates.length }
  },

  async onCall(params: { config?: AlertConfig }, env: { config?: AlertConfig }) {
    return {
      ok: true,
      config: params.config ?? env.config ?? null,
      message: 'NodeGet-Alert worker is installed.',
    }
  },
}

async function loadRuntimeConfig(
  token: string,
  env: {
    config?: AlertConfig
    config_namespace?: string
    config_key?: string
  },
): Promise<AlertConfig> {
  const namespace = env.config_namespace ?? CONFIG_NAMESPACE
  const key = env.config_key ?? CONFIG_KEY
  try {
    const response = await nodeget('kv_get_value', { token, namespace, key })
    if (response.result && typeof response.result === 'object') {
      return normalizeConfig(response.result)
    }
  } catch (error) {
    if (!isKvMissing(error)) throw error
  }
  return normalizeConfig(env.config ?? DEFAULT_CONFIG)
}

function normalizeConfig(value: unknown): AlertConfig {
  const source = value && typeof value === 'object' ? (value as Partial<AlertConfig>) : {}
  return {
    enabled: typeof source.enabled === 'boolean' ? source.enabled : DEFAULT_CONFIG.enabled,
    cooldown_ms: numberOr(source.cooldown_ms, DEFAULT_CONFIG.cooldown_ms),
    rules: normalizeRules(source as Partial<AlertConfig> & Record<string, unknown>),
    channels: normalizeChannels(source as Partial<AlertConfig> & Record<string, unknown>),
    nodes: normalizeNodes(source.nodes),
  }
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function normalizeRules(source: Partial<AlertConfig> & Record<string, unknown>): AlertRules {
  const legacyThresholds =
    source.thresholds && typeof source.thresholds === 'object'
      ? (source.thresholds as Record<string, unknown>)
      : {}
  const rules =
    source.rules && typeof source.rules === 'object'
      ? (source.rules as Record<string, Record<string, unknown> | undefined>)
      : {}

  return {
    offline: {
      enabled: boolOr(rules.offline?.enabled, DEFAULT_CONFIG.rules.offline.enabled),
      threshold_ms: numberOr(
        rules.offline?.threshold_ms,
        numberOr(source.offline_ms, DEFAULT_CONFIG.rules.offline.threshold_ms),
      ),
    },
    cpu: {
      enabled: boolOr(rules.cpu?.enabled, DEFAULT_CONFIG.rules.cpu.enabled),
      threshold_pct: numberOr(
        rules.cpu?.threshold_pct,
        numberOr(legacyThresholds.cpu_pct, DEFAULT_CONFIG.rules.cpu.threshold_pct),
      ),
      duration_ms: numberOr(rules.cpu?.duration_ms, DEFAULT_CONFIG.rules.cpu.duration_ms),
    },
    memory: {
      enabled: boolOr(rules.memory?.enabled, DEFAULT_CONFIG.rules.memory.enabled),
      threshold_pct: numberOr(
        rules.memory?.threshold_pct,
        numberOr(legacyThresholds.memory_pct, DEFAULT_CONFIG.rules.memory.threshold_pct),
      ),
      duration_ms: numberOr(rules.memory?.duration_ms, DEFAULT_CONFIG.rules.memory.duration_ms),
    },
    disk: {
      enabled: boolOr(rules.disk?.enabled, DEFAULT_CONFIG.rules.disk.enabled),
      threshold_pct: numberOr(
        rules.disk?.threshold_pct,
        numberOr(legacyThresholds.disk_pct, DEFAULT_CONFIG.rules.disk.threshold_pct),
      ),
      duration_ms: numberOr(rules.disk?.duration_ms, DEFAULT_CONFIG.rules.disk.duration_ms),
    },
  }
}

function normalizeChannels(source: Partial<AlertConfig> & Record<string, unknown>): ChannelConfig[] {
  const input = Array.isArray(source.channels)
    ? source.channels
    : source.channel && typeof source.channel === 'object'
      ? [source.channel]
      : DEFAULT_CONFIG.channels
  const channels = input.map(normalizeChannel).filter(channel => channel != null)
  return channels.length ? channels : DEFAULT_CONFIG.channels
}

function normalizeChannel(value: unknown): ChannelConfig | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const source = value as Record<string, unknown>
  if (source.type === 'webhook') {
    return {
      type: 'webhook',
      enabled: boolOr(source.enabled, false),
      url: typeof source.url === 'string' ? source.url : '',
      secret: typeof source.secret === 'string' ? source.secret : '',
    }
  }
  return {
    type: 'telegram',
    enabled: boolOr(source.enabled, false),
    bot_token: typeof source.bot_token === 'string' ? source.bot_token : '',
    chat_id: typeof source.chat_id === 'string' ? source.chat_id : '',
  }
}

function normalizeNodes(value: unknown): MonitoredNode[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(item => item && typeof item === 'object')
    .map(item => {
      const source = item as Partial<MonitoredNode>
      return {
        uuid: typeof source.uuid === 'string' ? source.uuid : '',
        name: typeof source.name === 'string' ? source.name : undefined,
        enabled: typeof source.enabled === 'boolean' ? source.enabled : true,
        rules: normalizeNodeRules(source.rules),
      }
    })
    .filter(node => node.uuid)
}

function normalizeNodeRules(value: unknown): MonitoredNode['rules'] | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const source = value as Record<string, Record<string, unknown> | undefined>
  return {
    offline: normalizePartialOfflineRule(source.offline),
    cpu: normalizePartialPercentRule(source.cpu),
    memory: normalizePartialPercentRule(source.memory),
    disk: normalizePartialPercentRule(source.disk),
  }
}

function normalizePartialOfflineRule(value: Record<string, unknown> | undefined) {
  if (!value || typeof value !== 'object') return undefined
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : undefined,
    threshold_ms: typeof value.threshold_ms === 'number' ? value.threshold_ms : undefined,
  }
}

function normalizePartialPercentRule(value: Record<string, unknown> | undefined) {
  if (!value || typeof value !== 'object') return undefined
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : undefined,
    threshold_pct: typeof value.threshold_pct === 'number' ? value.threshold_pct : undefined,
    duration_ms: typeof value.duration_ms === 'number' ? value.duration_ms : undefined,
  }
}

async function dynamicSummaryMulti(token: string, uuids: string[]): Promise<DynamicSummary[]> {
  const response = await nodeget('agent_dynamic_summary_multi_last_query', {
    token,
    uuids,
    fields: DEFAULT_FIELDS,
  })
  return (response.result as DynamicSummary[] | undefined) ?? []
}

function buildAllChecks(
  nodes: MonitoredNode[],
  rows: DynamicSummary[],
  config: AlertConfig,
  now: number,
): AlertCheck[] {
  const byUuid = new Map(rows.map(row => [row.uuid, row]))
  return nodes.flatMap(node => buildChecks(node, byUuid.get(node.uuid) ?? { uuid: node.uuid }, config, now))
}

interface AlertCheck {
  key: string
  uuid: string
  name: string
  type: AlertType
  firing: boolean
  durationMs: number
  value?: number
  threshold?: number
  message: string
}

interface StateUpdate {
  key: string
  value: AlertState
  message?: AlertMessage
}

function buildChecks(
  node: MonitoredNode,
  row: DynamicSummary,
  config: AlertConfig,
  now: number,
): AlertCheck[] {
  const checks: AlertCheck[] = []
  const uuid = node.uuid
  const name = node.name?.trim() || uuid
  const rules = mergeRules(config.rules, node.rules)
  const ts = row.timestamp ?? 0
  const offlineSeconds = ts ? Math.round((now - ts) / 1000) : null

  if (rules.offline.enabled) {
    checks.push({
      key: stateKey(uuid, 'offline'),
      uuid,
      name,
      type: 'offline',
      firing: !ts || now - ts > rules.offline.threshold_ms,
      durationMs: 0,
      value: offlineSeconds ?? undefined,
      threshold: Math.round(rules.offline.threshold_ms / 1000),
      message: ts ? `最后上报于 ${offlineSeconds} 秒前` : '从未上报',
    })
  }

  const cpu = typeof row.cpu_usage === 'number' ? row.cpu_usage : undefined
  if (rules.cpu.enabled) {
    checks.push({
      key: stateKey(uuid, 'cpu'),
      uuid,
      name,
      type: 'cpu',
      firing: cpu != null && cpu >= rules.cpu.threshold_pct,
      durationMs: rules.cpu.duration_ms,
      value: cpu,
      threshold: rules.cpu.threshold_pct,
      message: cpu == null ? 'CPU 未知' : `CPU ${cpu.toFixed(1)}%`,
    })
  }

  const mem = percent(row.used_memory, row.total_memory)
  if (rules.memory.enabled) {
    checks.push({
      key: stateKey(uuid, 'memory'),
      uuid,
      name,
      type: 'memory',
      firing: mem != null && mem >= rules.memory.threshold_pct,
      durationMs: rules.memory.duration_ms,
      value: mem,
      threshold: rules.memory.threshold_pct,
      message: mem == null ? '内存未知' : `内存 ${mem.toFixed(1)}%`,
    })
  }

  const disk =
    row.total_space && row.available_space != null
      ? ((row.total_space - row.available_space) / row.total_space) * 100
      : undefined
  if (rules.disk.enabled) {
    checks.push({
      key: stateKey(uuid, 'disk'),
      uuid,
      name,
      type: 'disk',
      firing: disk != null && disk >= rules.disk.threshold_pct,
      durationMs: rules.disk.duration_ms,
      value: disk,
      threshold: rules.disk.threshold_pct,
      message: disk == null ? '磁盘未知' : `磁盘 ${disk.toFixed(1)}%`,
    })
  }

  return checks
}

function mergeRules(rules: AlertRules, overrides: MonitoredNode['rules'] | undefined): AlertRules {
  return {
    offline: { ...rules.offline, ...(overrides?.offline ?? {}) },
    cpu: { ...rules.cpu, ...(overrides?.cpu ?? {}) },
    memory: { ...rules.memory, ...(overrides?.memory ?? {}) },
    disk: { ...rules.disk, ...(overrides?.disk ?? {}) },
  }
}

function evaluateChecks(
  checks: AlertCheck[],
  oldStates: Map<string, AlertState>,
  config: AlertConfig,
  now: number,
): StateUpdate[] {
  const updates: StateUpdate[] = []

  for (const check of checks) {
    const old = oldStates.get(check.key) ?? null
    const wasFiring = old?.status === 'firing'

    if (check.firing) {
      const firstSeenAt = old?.status === 'pending' || wasFiring ? old.first_seen_at : now
      const ready = now - firstSeenAt >= check.durationMs
      if (!ready) {
        updates.push({
          key: check.key,
          value: {
            status: 'pending',
            first_seen_at: firstSeenAt,
            last_seen_at: now,
            last_sent_at: old?.last_sent_at ?? 0,
            last_value: check.value,
            message: check.message,
          },
        })
        continue
      }

      const shouldSend =
        !wasFiring || !old?.last_sent_at || now - old.last_sent_at >= config.cooldown_ms

      updates.push({
        key: check.key,
        message: shouldSend ? firingMessage(check, wasFiring) : undefined,
        value: {
          status: 'firing',
          first_seen_at: firstSeenAt,
          last_seen_at: now,
          last_sent_at: shouldSend ? now : old?.last_sent_at ?? 0,
          last_value: check.value,
          message: check.message,
        },
      })
      continue
    }

    updates.push({
      key: check.key,
      message: wasFiring ? resolvedMessage(check, old) : undefined,
      value: {
        status: 'ok',
        first_seen_at: old?.first_seen_at ?? now,
        last_seen_at: now,
        last_sent_at: wasFiring ? now : old?.last_sent_at ?? 0,
        last_value: check.value,
        message: check.message,
      },
    })
  }

  return updates
}

async function readStates(
  token: string,
  namespace: string,
  keys: string[],
): Promise<Map<string, AlertState>> {
  if (!keys.length) return new Map()
  const response = await nodeget('kv_get_multi_value', {
    token,
    namespace_key: keys.map(key => ({ namespace, key })),
  })
  const rows = (response.result as StateKvRow[] | undefined) ?? []
  const out = new Map<string, AlertState>()
  for (const row of rows) {
    if (row.value && isAlertState(row.value)) out.set(row.key, row.value)
  }
  return out
}

async function writeState(
  token: string,
  namespace: string,
  state: { key: string; value: AlertState },
): Promise<void> {
  await nodeget('kv_set_value', {
    token,
    namespace,
    key: state.key,
    value: state.value,
  })
}

function firingMessage(check: AlertCheck, repeated: boolean): AlertMessage {
  return {
    title: `${repeated ? 'NodeGet Alert 提醒' : 'NodeGet Alert'}：${check.name}`,
    text: [
      `节点：${check.name}`,
      `UUID：${check.uuid}`,
      `类型：${alertTypeLabel(check.type)}`,
      `状态：触发中`,
      `当前值：${formatValue(check.value, check.type)}`,
      `阈值：${formatValue(check.threshold, check.type)}`,
      `详情：${check.message}`,
    ].join('\n'),
    severity: check.type === 'offline' ? 'critical' : 'warning',
  }
}

function resolvedMessage(check: AlertCheck, old: AlertState): AlertMessage {
  return {
    title: `NodeGet Alert 恢复：${check.name}`,
    text: [
      `节点：${check.name}`,
      `UUID：${check.uuid}`,
      `类型：${alertTypeLabel(check.type)}`,
      `状态：已恢复`,
      `当前：${check.message}`,
      old.message ? `之前：${old.message}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    severity: 'resolved',
  }
}

function isAlertState(value: unknown): value is AlertState {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    (record.status === 'ok' || record.status === 'pending' || record.status === 'firing') &&
    typeof record.last_sent_at === 'number' &&
    typeof record.first_seen_at === 'number'
  )
}

function stateKey(uuid: string, type: AlertType): string {
  return `${uuid}:${type}`
}

function alertTypeLabel(type: AlertType): string {
  switch (type) {
    case 'offline':
      return '离线'
    case 'cpu':
      return 'CPU'
    case 'memory':
      return '内存'
    case 'disk':
      return '磁盘'
  }
}

function formatValue(value: number | undefined, type: AlertType): string {
  if (value == null || !Number.isFinite(value)) return '-'
  if (type === 'offline') return `${Math.round(value)}s`
  return `${value.toFixed(1)}%`
}

function percent(used?: number, total?: number): number | undefined {
  if (!used || !total) return undefined
  return (used / total) * 100
}

function isKvMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /not found|notfound|namespace .* not found|key .* not found|不存在/i.test(message)
}
