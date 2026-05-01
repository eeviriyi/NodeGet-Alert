import type {
  AlertConfig,
  AlertRules,
  AlertType,
  DynamicSummary,
  MonitoredNode,
  NodeMetadata,
} from './types'

export const SUMMARY_FIELDS = [
  'cpu_usage',
  'used_memory',
  'total_memory',
  'total_space',
  'available_space',
]

export interface AlertCheck {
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

export function buildAllChecks(
  nodes: MonitoredNode[],
  rows: DynamicSummary[],
  metadataRows: NodeMetadata[],
  config: AlertConfig,
  now: number,
): AlertCheck[] {
  const byUuid = new Map(rows.map(row => [row.uuid, row]))
  const metadataByUuid = new Map(metadataRows.map(row => [row.uuid, row]))
  return nodes.flatMap(node =>
    buildChecks(
      node,
      byUuid.get(node.uuid) ?? { uuid: node.uuid },
      metadataByUuid.get(node.uuid),
      config,
      now,
    ),
  )
}

export function stateKey(uuid: string, type: AlertType): string {
  return `${uuid}:${type}`
}

function buildChecks(
  node: MonitoredNode,
  row: DynamicSummary,
  metadata: NodeMetadata | undefined,
  config: AlertConfig,
  now: number,
): AlertCheck[] {
  const checks: AlertCheck[] = []
  const uuid = node.uuid
  const name = node.name?.trim() || uuid
  const rules = mergeRules(config.rules, node.rules)
  const timestamp = row.timestamp ?? 0
  const offlineSeconds = timestamp ? Math.round((now - timestamp) / 1000) : null

  if (rules.offline.enabled) {
    checks.push({
      key: stateKey(uuid, 'offline'),
      uuid,
      name,
      type: 'offline',
      firing: !timestamp || now - timestamp > rules.offline.threshold_ms,
      durationMs: 0,
      value: offlineSeconds ?? undefined,
      threshold: Math.round(rules.offline.threshold_ms / 1000),
      message: timestamp ? `最后上报于 ${offlineSeconds} 秒前` : '未查询到最近上报数据',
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

  const memory = percent(row.used_memory, row.total_memory)
  if (rules.memory.enabled) {
    checks.push({
      key: stateKey(uuid, 'memory'),
      uuid,
      name,
      type: 'memory',
      firing: memory != null && memory >= rules.memory.threshold_pct,
      durationMs: rules.memory.duration_ms,
      value: memory,
      threshold: rules.memory.threshold_pct,
      message: memory == null ? '内存未知' : `内存 ${memory.toFixed(1)}%`,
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

  const expireAt = parseLocalDate(metadata?.expire_time)
  if (rules.expire.enabled && expireAt) {
    const remainingDays = Math.round((expireAt.getTime() - startOfLocalDay(now)) / 86400000)
    checks.push({
      key: stateKey(uuid, 'expire'),
      uuid,
      name,
      type: 'expire',
      firing: remainingDays <= rules.expire.warn_days,
      durationMs: 0,
      value: remainingDays,
      threshold: rules.expire.warn_days,
      message:
        remainingDays < 0
          ? `已过期 ${Math.abs(remainingDays)} 天，到期日 ${metadata?.expire_time}`
          : `剩余 ${remainingDays} 天，到期日 ${metadata?.expire_time}`,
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
    expire: { ...rules.expire, ...(overrides?.expire ?? {}) },
  }
}

function percent(used?: number, total?: number): number | undefined {
  if (used == null || total == null || total <= 0) return undefined
  return (used / total) * 100
}

function parseLocalDate(value: string | undefined): Date | undefined {
  if (!value) return undefined
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return undefined
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return undefined
  }
  date.setHours(0, 0, 0, 0)
  return date
}

function startOfLocalDay(timestamp: number): number {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}
