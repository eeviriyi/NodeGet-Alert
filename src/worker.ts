import { sendAlert } from './channels'
import { normalizeConfig } from './config-normalize'
import { CONFIG_KEY, CONFIG_NAMESPACE, DEFAULT_CONFIG, STATE_NAMESPACE } from './defaults'
import { buildAllChecks, SUMMARY_FIELDS } from './rules'
import { evaluateChecks, isAlertState, type StateUpdate } from './state'
import type {
  AlertConfig,
  AlertMessage,
  AlertState,
  AlertType,
  ChannelConfig,
  DynamicSummary,
  NodeMetadata,
  StateKvRow,
} from './types'

declare function nodeget(method: string, params: Record<string, unknown>): Promise<{ result?: unknown }>
declare const __NODEGET_ALERT_HTML__: string

interface NodeGetResponse<T = unknown> {
  result?: T
  error?: { code?: number; message?: string }
}

const TEST_MESSAGE: AlertMessage = {
  title: 'NodeGet Alert 测试',
  text: '通知渠道配置可用。',
  severity: 'info',
}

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
    const activeUuids = await listAgentUuids(token)
    const activeUuidSet = new Set(activeUuids)
    const dynamicUuids = uuids.filter(uuid => activeUuidSet.has(uuid))
    const [rows, metadataRows] = await Promise.all([
      dynamicSummaryMulti(token, dynamicUuids),
      readNodeMetadata(token, uuids),
    ])
    const rowUuids = new Set(rows.map(row => row.uuid))
    const checkableNodes = nodes.filter(node => rowUuids.has(node.uuid))
    const skippedNoSummary = nodes
      .filter(node => !rowUuids.has(node.uuid))
      .map(node => ({ uuid: node.uuid, name: node.name ?? '' }))
    const checks = buildAllChecks(nodes, rows, metadataRows, config, now)
    const oldStates = await readStates(token, stateNamespace, checks.map(check => check.key))
    const updates = evaluateChecks(checks, oldStates, config, now)
    const staleStateUpdates = clearSkippedNodeStates(skippedNoSummary, config, now)
    let sent = 0
    const channelErrors: string[] = []

    for (const update of updates) {
      if (update.message) {
        const results = await sendAlert(config.channels, update.message)
        if (results.some(result => result.ok)) {
          markUpdateSent(update)
          sent += 1
        }
        channelErrors.push(
          ...results
            .filter(result => !result.ok)
            .map(result => `${result.type}: ${result.error ?? 'unknown error'}`),
        )
      }
    }
    await writeStates(token, stateNamespace, [...updates, ...staleStateUpdates])

    return {
      ok: channelErrors.length === 0,
      checked: nodes.length,
      monitored: checkableNodes.length,
      dynamic_candidates: dynamicUuids.length,
      skipped_no_summary: skippedNoSummary,
      alerts: sent,
      states: updates.length + staleStateUpdates.length,
      channel_errors: channelErrors,
    }
  },

  async onCall(params: { config?: AlertConfig }, env: { config?: AlertConfig }) {
    return {
      ok: true,
      config: params.config ?? env.config ?? null,
      message: 'NodeGet-Alert worker is installed.',
    }
  },

  async onRoute(request: Request) {
    if (request.method === 'POST') {
      return handleRoutePost(request)
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonResponse({ ok: false, error: 'method not allowed' }, 405)
    }

    if (request.method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
        },
      })
    }

    return new Response(__NODEGET_ALERT_HTML__, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      },
    })
  },
}

async function handleRoutePost(request: Request): Promise<Response> {
  let params: { action?: string; token?: string; channels?: ChannelConfig[] }
  try {
    params = (await request.json()) as { action?: string; token?: string; channels?: ChannelConfig[] }
  } catch {
    return jsonResponse({ ok: false, error: 'invalid json body' }, 400)
  }

  if (typeof params.token !== 'string' || !params.token) {
    return jsonResponse({ ok: false, error: 'missing token' }, 401)
  }

  try {
    await listAgentUuids(params.token)
  } catch {
    return jsonResponse({ ok: false, error: 'invalid token' }, 403)
  }

  if (params.action === 'test_channels') {
    const channels = Array.isArray(params.channels) ? params.channels : []
    const results = await sendAlert(channels, TEST_MESSAGE)
    return jsonResponse({
      ok: results.every(result => result.ok),
      results,
    })
  }

  return jsonResponse({ ok: false, error: 'unknown action' }, 400)
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

async function listAgentUuids(token: string): Promise<string[]> {
  const response = await nodeget('nodeget-server_list_all_agent_uuid', { token })
  assertNodegetOk(response, 'nodeget-server_list_all_agent_uuid')
  const result = response.result as { uuids?: unknown } | undefined
  return Array.isArray(result?.uuids) ? result.uuids.filter(isString) : []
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
    assertNodegetOk(response, 'kv_get_value')
    if (response.result && typeof response.result === 'object') {
      return normalizeConfig(response.result)
    }
  } catch (error) {
    if (!isKvMissing(error)) throw error
  }
  return normalizeConfig(env.config ?? DEFAULT_CONFIG)
}

async function dynamicSummaryMulti(token: string, uuids: string[]): Promise<DynamicSummary[]> {
  const response = await nodeget('agent_dynamic_summary_multi_last_query', {
    token,
    uuids,
    fields: SUMMARY_FIELDS,
  })
  assertNodegetOk(response, 'agent_dynamic_summary_multi_last_query')
  return (response.result as DynamicSummary[] | undefined) ?? []
}

async function readNodeMetadata(token: string, uuids: string[]): Promise<NodeMetadata[]> {
  if (!uuids.length) return []
  const response = await nodeget('kv_get_multi_value', {
    token,
    namespace_key: uuids.map(uuid => ({ namespace: uuid, key: 'metadata_expire_time' })),
  })
  assertNodegetOk(response, 'kv_get_multi_value metadata')
  const rows = (response.result as Array<{ namespace?: string; key?: string; value?: unknown }> | undefined) ?? []
  return rows
    .filter(row => row.key === 'metadata_expire_time' && typeof row.namespace === 'string')
    .map(row => ({
      uuid: row.namespace as string,
      expire_time: typeof row.value === 'string' ? row.value : '',
    }))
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
  assertNodegetOk(response, 'kv_get_multi_value states')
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
  const response = await nodeget('kv_set_value', {
    token,
    namespace,
    key: state.key,
    value: state.value,
  })
  assertNodegetOk(response, `kv_set_value ${namespace}/${state.key}`)
}

async function writeStates(
  token: string,
  namespace: string,
  states: Array<{ key: string; value: AlertState }>,
): Promise<void> {
  for (const state of states) {
    await writeState(token, namespace, state)
  }
}

function clearSkippedNodeStates(
  nodes: Array<{ uuid: string; name: string }>,
  config: AlertConfig,
  now: number,
): Array<{ key: string; value: AlertState }> {
  const types = enabledRuleTypes(config)
  return nodes.flatMap(node =>
    types.map(type => ({
      key: `${node.uuid}:${type}`,
      value: {
        status: 'ok',
        first_seen_at: now,
        last_seen_at: now,
        last_sent_at: 0,
        message: '未查询到最近上报数据，已跳过监控',
      },
    })),
  )
}

function enabledRuleTypes(config: AlertConfig): AlertType[] {
  return (['offline', 'cpu', 'memory', 'disk'] as const).filter(type => config.rules[type].enabled)
}

function isKvMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /not found|notfound|namespace .* not found|key .* not found|不存在/i.test(message)
}

function assertNodegetOk(response: NodeGetResponse, action: string): void {
  if (!response?.error) return
  const message = response.error.message ?? JSON.stringify(response.error)
  throw new Error(`${action} failed: ${message}`)
}

function markUpdateSent(update: StateUpdate): void {
  if (update.markSentAt == null) return
  update.value.last_sent_at = update.markSentAt
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}
