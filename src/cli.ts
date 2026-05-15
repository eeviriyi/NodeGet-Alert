#!/usr/bin/env bun

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { sendAlert } from './channels'
import { loadConfig } from './config'
import { CONFIG_KEY, CONFIG_NAMESPACE, DEFAULT_CRON, STATE_NAMESPACE } from './defaults'
import { NodeGetRpcClient } from './nodeget-rpc'
import packageJson from '../package.json' with { type: 'json' }
import type { AlertConfig, AlertMessage } from './types'

type Command =
  | 'install'
  | 'update'
  | 'uninstall'
  | 'run-once'
  | 'result'
  | 'test-webhook'
  | 'help'

const command = (process.argv[2] ?? 'help') as Command
const args = parseArgs(process.argv.slice(3))
const WORKER_NAME = 'nodeget-alert'
const CRONTAB_NAME = 'nodeget-alert'

try {
  switch (command) {
    case 'install':
    case 'update':
      await installOrUpdate(command)
      break
    case 'uninstall':
      await uninstall()
      break
    case 'run-once':
      await runOnce()
      break
    case 'result':
      await result()
      break
    case 'test-webhook':
      await testWebhook()
      break
    default:
      printHelp()
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}

async function installOrUpdate(mode: 'install' | 'update'): Promise<void> {
  const backend = requireArg('backend')
  const token = requireArg('token')
  const configPath = requireArg('config')
  const cron = args.get('cron') ?? DEFAULT_CRON
  const config = await loadConfig(configPath)
  const workerSource = await buildWorkerSource()
  const workerBase64 = Buffer.from(workerSource, 'utf8').toString('base64')

  const rpc = new NodeGetRpcClient(backend)
  try {
    await rpc.connect()
    await ensureKvNamespace(rpc, token, CONFIG_NAMESPACE)
    await ensureKvNamespace(rpc, token, STATE_NAMESPACE)
    await setConfig(rpc, token, config)
    await upsertWorker(rpc, token, workerBase64, config, mode)
    await upsertCrontab(rpc, token, cron, mode)

    console.log(`${mode} complete`)
    console.log(`backend: ${backend}`)
    console.log(`worker: ${WORKER_NAME}`)
    console.log(`crontab: ${CRONTAB_NAME} (${cron})`)
    console.log(`channels: ${config.channels.filter(channel => channel.enabled).length} enabled`)
  } finally {
    rpc.close()
  }
}

async function uninstall(): Promise<void> {
  const backend = requireArg('backend')
  const token = requireArg('token')
  const rpc = new NodeGetRpcClient(backend)
  try {
    await rpc.connect()
    await ignoreNotFound(() => rpc.call('crontab_delete', { token, name: CRONTAB_NAME }))
    await ignoreNotFound(() => rpc.call('js-worker_delete', { token, name: WORKER_NAME }))
    await ignoreNotFound(() =>
      rpc.call('kv_delete_key', { token, namespace: CONFIG_NAMESPACE, key: CONFIG_KEY }),
    )
    console.log('uninstall complete')
    console.log(`worker removed: ${WORKER_NAME}`)
    console.log(`crontab removed: ${CRONTAB_NAME}`)
  } finally {
    rpc.close()
  }
}

async function runOnce(): Promise<void> {
  const backend = requireArg('backend')
  const token = requireArg('token')
  const rpc = new NodeGetRpcClient(backend)
  try {
    await rpc.connect()
    const result = await rpc.call('js-worker_run', {
      token,
      js_script_name: WORKER_NAME,
      run_type: 'cron',
      params: { source: 'nodeget-alert-run-once' },
      compile_mode: 'source',
    })
    console.log('run queued')
    console.log(JSON.stringify(result, null, 2))
  } finally {
    rpc.close()
  }
}

async function result(): Promise<void> {
  const backend = requireArg('backend')
  const token = requireArg('token')
  const rpc = new NodeGetRpcClient(backend)
  try {
    await rpc.connect()
    const rows = await rpc.call('js-result_query', {
      token,
      query: {
        condition: [{ js_worker_name: WORKER_NAME }, 'last'],
      },
    })
    console.log(JSON.stringify(rows, null, 2))
  } finally {
    rpc.close()
  }
}

async function testWebhook(): Promise<void> {
  const config = await loadConfig(requireArg('config'))
  const message: AlertMessage = {
    title: 'NodeGet-Alert test',
    text: 'Webhook configuration is reachable.',
    severity: 'info',
  }
  await sendAlert(config.channels, message)
  console.log(`sent test message to ${config.channels.filter(channel => channel.enabled).length} enabled channel(s)`)
}

function parseArgs(items: string[]): Map<string, string> {
  const out = new Map<string, string>()
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    if (!item?.startsWith('--')) continue
    const key = item.slice(2)
    const value = items[i + 1]
    if (!value || value.startsWith('--')) throw new Error(`missing value for --${key}`)
    out.set(key, value)
    i += 1
  }
  return out
}

async function buildWorkerSource(): Promise<string> {
  const root = new URL('..', import.meta.url).pathname
  const html = (await readFile(join(root, 'extension/resources/index.html'), 'utf8')).replaceAll(
    '__NODEGET_ALERT_VERSION__',
    packageJson.version,
  )
  const result = await Bun.build({
    entrypoints: [new URL('./worker.ts', import.meta.url).pathname],
    target: 'browser',
    format: 'esm',
    minify: false,
    write: false,
    define: {
      __NODEGET_ALERT_HTML__: JSON.stringify(html),
    },
  })
  if (!result.success) {
    const message = result.logs.map(log => log.message).join('\n')
    throw new Error(`failed to build worker:\n${message}`)
  }
  const output = result.outputs[0]
  if (!output) throw new Error('worker build produced no output')
  return output.text()
}

async function ensureKvNamespace(
  rpc: NodeGetRpcClient,
  token: string,
  namespace: string,
): Promise<void> {
  try {
    await rpc.call('kv_create', { token, namespace })
  } catch (error) {
    if (!isAlreadyExists(error)) throw error
  }
}

async function setConfig(
  rpc: NodeGetRpcClient,
  token: string,
  config: AlertConfig,
): Promise<void> {
  await rpc.call('kv_set_value', {
    token,
    namespace: CONFIG_NAMESPACE,
    key: CONFIG_KEY,
    value: config,
  })
}

async function upsertWorker(
  rpc: NodeGetRpcClient,
  token: string,
  workerBase64: string,
  config: AlertConfig,
  mode: 'install' | 'update',
): Promise<void> {
  const params = {
    token,
    name: WORKER_NAME,
    description: 'NodeGet alerting worker',
    js_script_base64: workerBase64,
    route_name: null,
    runtime_clean_time: 300000,
    env: {
      token,
      config,
      config_namespace: CONFIG_NAMESPACE,
      config_key: CONFIG_KEY,
      state_namespace: STATE_NAMESPACE,
    },
  }

  if (mode === 'update') {
    try {
      await rpc.call('js-worker_update', params)
      return
    } catch (error) {
      if (!isNotFound(error)) throw error
    }
  }

  try {
    await rpc.call('js-worker_create', params)
  } catch (error) {
    if (!isAlreadyExists(error)) throw error
    await rpc.call('js-worker_update', params)
  }
}

async function upsertCrontab(
  rpc: NodeGetRpcClient,
  token: string,
  cron: string,
  mode: 'install' | 'update',
): Promise<void> {
  const params = {
    token,
    name: CRONTAB_NAME,
    cron_expression: cron,
    cron_type: {
      server: {
        js_worker: [
          WORKER_NAME,
          {
            source: 'nodeget-alert-cron',
          },
        ],
      },
    },
  }

  if (mode === 'update') {
    try {
      await rpc.call('crontab_edit', params)
      return
    } catch (error) {
      if (!isNotFound(error)) throw error
    }
  }

  try {
    await rpc.call('crontab_create', params)
  } catch (error) {
    if (!isAlreadyExists(error)) throw error
    await rpc.call('crontab_edit', params)
  }
}

async function ignoreNotFound(fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn()
  } catch (error) {
    if (!isNotFound(error)) throw error
  }
}

function isAlreadyExists(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase()
  return msg.includes('already') || msg.includes('exist') || msg.includes('unique')
}

function isNotFound(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase()
  return msg.includes('not found') || msg.includes('notfound') || msg.includes('不存在')
}

function requireArg(name: string): string {
  const value = args.get(name)
  if (!value) throw new Error(`missing --${name}`)
  return value
}

function printHelp(): void {
  console.log(`NodeGet-Alert

Commands:
  install       upload worker, write config, and create crontab
  update        update worker and config
  uninstall     remove worker, crontab, and config
  run-once      trigger the installed worker once
  result        print the latest worker result
  test-webhook  send a test webhook message

Examples:
  bun run src/cli.ts install --backend ws://127.0.0.1:3000/ --token KEY:SECRET --config ./examples/telegram.json
  bun run src/cli.ts update --backend ws://127.0.0.1:3000/ --token KEY:SECRET --config ./examples/telegram.json --cron "0 * * * * *"
  bun run src/cli.ts uninstall --backend ws://127.0.0.1:3000/ --token KEY:SECRET
  bun run src/cli.ts run-once --backend ws://127.0.0.1:3000/ --token KEY:SECRET
  bun run src/cli.ts result --backend ws://127.0.0.1:3000/ --token KEY:SECRET
  bun run src/cli.ts test-webhook --config ./examples/telegram.json
`)
}
