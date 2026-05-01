import type { AlertMessage, ChannelConfig } from '../types'

export async function sendAlert(channels: ChannelConfig[], message: AlertMessage): Promise<void> {
  for (const channel of channels) {
    await sendToChannel(channel, message)
  }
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
        channel.secret,
      )
  }
}

function formatText(message: AlertMessage): string {
  return `[${message.severity.toUpperCase()}] ${message.title}\n${message.text}`
}

async function sendJson(url: string, body: unknown, secret?: string): Promise<void> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (secret) headers['x-nodeget-alert-secret'] = secret
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`webhook failed: ${res.status} ${text}`)
  }
}
