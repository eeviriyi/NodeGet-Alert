const SEND_TIMEOUT_MS = 15000

export async function sendJson(
  url: string,
  body: unknown,
  extraHeaders: Record<string, string | undefined> = {},
): Promise<void> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  await send(url, JSON.stringify(body), headers, extraHeaders)
}

export async function sendRaw(
  url: string,
  body: string,
  extraHeaders: Record<string, string | undefined> = {},
): Promise<void> {
  await send(url, body, {}, extraHeaders)
}

async function send(
  url: string,
  body: string,
  baseHeaders: Record<string, string>,
  extraHeaders: Record<string, string | undefined>,
): Promise<void> {
  const headers = { ...baseHeaders }
  for (const [key, value] of Object.entries(extraHeaders)) {
    if (value) headers[key] = value
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS)
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body,
    signal: controller.signal,
  }).finally(() => clearTimeout(timeout))
  if (res.ok) return
  const text = await res.text().catch(() => '')
  throw new Error(`webhook failed: ${res.status} ${text}`)
}
