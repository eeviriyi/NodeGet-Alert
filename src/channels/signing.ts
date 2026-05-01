export async function feishuSignature(secret: string): Promise<{ timestamp: string; sign: string }> {
  const timestamp = Math.floor(Date.now() / 1000).toString()
  return {
    timestamp,
    sign: await hmacSha256Base64('', `${timestamp}\n${secret}`),
  }
}

export async function dingtalkUrl(webhookUrl: string, secret?: string): Promise<string> {
  if (!secret) return webhookUrl
  const timestamp = Date.now().toString()
  const sign = await hmacSha256Base64(`${timestamp}\n${secret}`, secret)
  const url = new URL(webhookUrl)
  url.searchParams.set('timestamp', timestamp)
  url.searchParams.set('sign', sign)
  return url.toString()
}

async function hmacSha256Base64(message: string, secret: string): Promise<string> {
  const crypto = globalThis.crypto as Crypto | undefined
  if (!crypto || !('subtle' in crypto)) {
    throw new Error('HMAC signing requires Web Crypto')
  }
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message))
  return bytesToBase64(new Uint8Array(signature))
}

function bytesToBase64(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const first = bytes[i] ?? 0
    const second = bytes[i + 1] ?? 0
    const third = bytes[i + 2] ?? 0
    const triplet = (first << 16) | (second << 8) | third
    out += alphabet[(triplet >> 18) & 63]
    out += alphabet[(triplet >> 12) & 63]
    out += i + 1 < bytes.length ? alphabet[(triplet >> 6) & 63] : '='
    out += i + 2 < bytes.length ? alphabet[triplet & 63] : '='
  }
  return out
}
