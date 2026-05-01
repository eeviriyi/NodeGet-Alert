interface JsonRpcResponse<T> {
  id: string
  result?: T
  error?: { code: number; message: string; data?: unknown }
}

export class NodeGetRpcClient {
  private url: string
  private ws?: WebSocket
  private seq = 0
  private pending = new Map<string, {
    resolve: (value: unknown) => void
    reject: (reason: unknown) => void
  }>()

  constructor(url: string) {
    this.url = url
  }

  async connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return

    const ws = new WebSocket(this.url)
    this.ws = ws

    ws.addEventListener('message', event => {
      const response = JSON.parse(String(event.data)) as JsonRpcResponse<unknown>
      const item = this.pending.get(response.id)
      if (!item) return
      this.pending.delete(response.id)
      if (response.error) {
        item.reject(new Error(`${response.error.code}: ${response.error.message}`))
      } else {
        item.resolve(response.result)
      }
    })

    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('open', () => resolve(), { once: true })
      ws.addEventListener('error', () => reject(new Error(`failed to connect ${this.url}`)), {
        once: true,
      })
    })
  }

  async call<T>(method: string, params: Record<string, unknown>): Promise<T> {
    await this.connect()
    const ws = this.ws
    if (!ws || ws.readyState !== WebSocket.OPEN) throw new Error('websocket is not open')

    const id = `nodeget-alert-${++this.seq}`
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params })
    const result = new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: value => resolve(value as T),
        reject,
      })
    })
    ws.send(payload)
    return result
  }

  close(): void {
    this.ws?.close()
  }
}
