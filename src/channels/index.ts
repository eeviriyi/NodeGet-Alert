import type { AlertMessage, ChannelConfig } from '../types'
import { sendJson, sendRaw } from './http'
import { dingtalkUrl, feishuSignature } from './signing'

const SERVERCHAN_URL = 'https://sctapi.ftqq.com'
const PUSHPLUS_URL = 'https://www.pushplus.plus/send'

export interface ChannelSendResult {
  type: ChannelConfig['type']
  ok: boolean
  error?: string
}

export async function sendAlert(
  channels: ChannelConfig[],
  message: AlertMessage,
): Promise<ChannelSendResult[]> {
  const enabledChannels = channels.filter(channel => channel.enabled)
  const results = await Promise.allSettled(
    enabledChannels.map(async channel => {
      await sendToChannel(channel, message)
      return channel.type
    }),
  )

  return results.map((result, index) => {
    const channel = enabledChannels[index]
    if (!channel) return { type: 'webhook', ok: false, error: 'missing channel' }
    if (result.status === 'fulfilled') return { type: channel.type, ok: true }
    return {
      type: channel.type,
      ok: false,
      error: result.reason instanceof Error ? result.reason.message : String(result.reason),
    }
  })
}

async function sendToChannel(channel: ChannelConfig, message: AlertMessage): Promise<void> {
  if (!channel.enabled) return
  switch (channel.type) {
    case 'telegram':
      if (!channel.bot_token) throw new Error('telegram channel requires bot_token')
      if (!channel.chat_id) throw new Error('telegram channel requires chat_id')
      return sendJson(`https://api.telegram.org/bot${channel.bot_token}/sendMessage`, {
        chat_id: channel.chat_id,
        text: formatText(message),
      })
    case 'webhook':
      if (!channel.url) throw new Error('webhook channel requires url')
      return sendJson(
        channel.url,
        {
          title: message.title,
          text: message.text,
          severity: message.severity,
          message: formatText(message),
        },
        { 'x-nodeget-alert-secret': channel.secret },
      )
    case 'serverchan':
      if (!channel.send_key) throw new Error('serverchan channel requires send_key')
      return sendJson(`${SERVERCHAN_URL}/${channel.send_key}.send`, {
        title: message.title,
        desp: message.text,
      })
    case 'bark':
      if (!channel.server_url) throw new Error('bark channel requires server_url')
      if (!channel.device_key) throw new Error('bark channel requires device_key')
      return sendJson(`${trimEnd(channel.server_url, '/')}/${channel.device_key}`, {
        title: message.title,
        body: message.text,
        level: barkLevel(message.severity),
      })
    case 'pushplus':
      if (!channel.token) throw new Error('pushplus channel requires token')
      return sendJson(PUSHPLUS_URL, {
        token: channel.token,
        title: message.title,
        content: message.text.replace(/\n/g, '<br>'),
        template: 'html',
        topic: channel.topic || undefined,
      })
    case 'ntfy':
      if (!channel.server_url) throw new Error('ntfy channel requires server_url')
      if (!channel.topic) throw new Error('ntfy channel requires topic')
      return sendRaw(
        `${trimEnd(channel.server_url, '/')}/${encodeURIComponent(channel.topic)}`,
        message.text,
        {
          title: message.title,
          priority: ntfyPriority(message.severity),
          tags: ntfyTags(message.severity),
          authorization: channel.token ? `Bearer ${channel.token}` : undefined,
        },
      )
    case 'feishu':
      if (!channel.webhook_url) throw new Error('feishu channel requires webhook_url')
      return sendJson(channel.webhook_url, {
        msg_type: 'text',
        content: {
          text: formatText(message),
        },
        ...(channel.secret ? await feishuSignature(channel.secret) : {}),
      })
    case 'dingtalk':
      if (!channel.webhook_url) throw new Error('dingtalk channel requires webhook_url')
      return sendJson(await dingtalkUrl(channel.webhook_url, channel.secret), {
        msgtype: 'text',
        text: {
          content: formatText(message),
        },
      })
    case 'wecom':
      if (!channel.webhook_url) throw new Error('wecom channel requires webhook_url')
      return sendJson(channel.webhook_url, {
        msgtype: 'text',
        text: {
          content: formatText(message),
        },
      })
  }
}

function formatText(message: AlertMessage): string {
  return `[${message.severity.toUpperCase()}] ${message.title}\n${message.text}`
}

function trimEnd(value: string, char: string): string {
  let out = value
  while (out.endsWith(char)) out = out.slice(0, -1)
  return out
}

function barkLevel(severity: AlertMessage['severity']): string {
  return severity === 'critical' ? 'critical' : 'active'
}

function ntfyPriority(severity: AlertMessage['severity']): string {
  if (severity === 'critical') return '5'
  if (severity === 'warning') return '4'
  return '3'
}

function ntfyTags(severity: AlertMessage['severity']): string {
  if (severity === 'resolved') return 'white_check_mark'
  if (severity === 'critical') return 'rotating_light'
  if (severity === 'warning') return 'warning'
  return 'information_source'
}
