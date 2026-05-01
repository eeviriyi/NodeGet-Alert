import type { AlertMessage, ChannelConfig } from '../types'

export async function sendAlert(channel: ChannelConfig, message: AlertMessage): Promise<void> {
  if (!channel.enabled) return
  if (channel.type !== 'telegram') throw new Error(`unsupported channel type: ${channel.type}`)
  if (!channel.bot_token) throw new Error('telegram channel requires bot_token')
  if (!channel.chat_id) throw new Error('telegram channel requires chat_id')

  return sendJson(`https://api.telegram.org/bot${channel.bot_token}/sendMessage`, {
    chat_id: channel.chat_id,
    text: formatText(message),
  })
}

function formatText(message: AlertMessage): string {
  return `[${message.severity.toUpperCase()}] ${message.title}\n${message.text}`
}

async function sendJson(url: string, body: unknown): Promise<void> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`webhook failed: ${res.status} ${text}`)
  }
}
