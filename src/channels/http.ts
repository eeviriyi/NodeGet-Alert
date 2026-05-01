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

  const res = await fetchWithOptionalTimeout(url, headers, body)
  if (res.ok) return
  const text = await res.text().catch(() => '')
  throw new Error(`webhook failed: ${res.status} ${text}`)
}

async function fetchWithOptionalTimeout(
  url: string,
  headers: Record<string, string>,
  body: string,
): Promise<Response> {
  if (typeof AbortController !== 'function') {
    return softTimeout(fetch(url, { method: 'POST', headers, body }))
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS)
  return fetch(url, {
    method: 'POST',
    headers,
    body,
    signal: controller.signal,
  }).finally(() => clearTimeout(timeout))
}

function softTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error(`request timeout after ${SEND_TIMEOUT_MS}ms`)),
      SEND_TIMEOUT_MS,
    )
    promise.then(
      value => {
        clearTimeout(timeout)
        resolve(value)
      },
      error => {
        clearTimeout(timeout)
        reject(error)
      },
    )
  })
}
