import { DurableObject } from 'cloudflare:workers'

const unavailable = () => new Response(null, { status: 503 })

// A single outbound connection from the Mac. Never queue or replay mutations.
export class MacService extends DurableObject {
  pending = new Map()

  constructor(ctx, env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  async fetch(request) {
    const url = new URL(request.url)
    const sockets = this.ctx.getWebSockets()
    if (url.pathname === '/api/_mac') {
      for (const socket of sockets) socket.close(1000, 'reconnected')
      const [client, server] = Object.values(new WebSocketPair())
      this.ctx.acceptWebSocket(server)
      return new Response(null, { status: 101, webSocket: client })
    }
    const socket = sockets.find(s => s.readyState === WebSocket.OPEN)
    if (!socket || this.pending.size >= 48) return unavailable()
    const id = crypto.randomUUID()
    const pending = { socket }
    const result = new Promise(resolve => { pending.resolve = resolve })
    this.pending.set(id, pending)
    const upload = url.pathname === '/api/component-images'
    pending.timer = setTimeout(() => this.end(id), upload ? 105000 : request.method === 'GET' ? 3500 : 6000)
    try {
      const message = { id, method: request.method, path: url.pathname + url.search,
        sharedAdmin:request.headers.get('X-Gouxu-Shared-Admin') === '1' }
      if (upload) {
        message.name = request.headers.get('X-File-Name')
        message.size = Number(request.headers.get('Content-Length'))
        if (!message.size || message.size > 100 * 1024 * 1024) {
          this.end(id)
          return Response.json({message:'请上传不超过 100 MiB 的镜像文件'}, {status:413})
        }
      } else if (request.body) {
        message.body = await request.text()
      }
      if (!this.pending.has(id)) return unavailable()
      socket.send(JSON.stringify(message))
      if (upload) {
        const prefix = new TextEncoder().encode(id)
        for await (const chunk of request.body) {
          if (!this.pending.has(id)) break
          const frame = new Uint8Array(prefix.length + chunk.length)
          frame.set(prefix)
          frame.set(chunk, prefix.length)
          socket.send(frame)
        }
      }
      return result
    } catch {
      this.end(id)
      return unavailable()
    }
  }

  webSocketMessage(socket, message) {
    const {id, status, body, stream} = JSON.parse(message)
    const pending = this.pending.get(id)
    if (!pending || pending.socket !== socket) return
    clearTimeout(pending.timer)
    if (stream) {
      if (!pending.controller) {
        const readable = new ReadableStream({
          start: controller => { pending.controller = controller },
          cancel: () => this.end(id),
        })
        pending.resolve(new Response(readable, { headers: { 'Content-Type': 'text/event-stream' } }))
        pending.expires = Date.now() + 60000
      }
      // Periodically reconnect so an expired browser session loses access.
      if (Date.now() >= pending.expires) return this.end(id)
      pending.controller.enqueue(new TextEncoder().encode(body))
      pending.timer = setTimeout(() => this.end(id), 12000)
    } else if (pending.controller || !status) {
      this.end(id)
    } else {
      this.pending.delete(id)
      pending.resolve(new Response(body, {status, headers:{'Content-Type':'application/json; charset=utf-8'}}))
    }
  }

  end(id) {
    const pending = this.pending.get(id)
    if (!pending) return
    this.pending.delete(id)
    clearTimeout(pending.timer)
    if (pending.controller) {
      try { pending.controller.close() } catch { /* already cancelled */ }
    } else pending.resolve(unavailable())
    if (pending.socket.readyState === WebSocket.OPEN) pending.socket.send(JSON.stringify({ id, cancel:true }))
  }

  webSocketClose(ws) {
    for (const [id, pending] of this.pending) if (pending.socket === ws) this.end(id)
    ws.close()
  }

  webSocketError(ws) { this.webSocketClose(ws) }
}
