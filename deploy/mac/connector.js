import { readFileSync } from 'node:fs'
import WebSocket from 'ws'

const secret = file => readFileSync(file, 'utf8').trim()
const base = 'http://127.0.0.1:18746'
const routes = {
  GET: /^\/api\/(auth\/session|devices|chassis(\/stream)?|nodes\/[\w-]+\/diagnostics|components(\/[\w-]+)?|chains(\/[\w-]+)?)$/,
  POST: /^\/api\/(nodes\/power|component-images|components(\/[\w-]+\/(action|versions(\/[\w-]+\/activate)?))?|chains(\/[\w-]+\/action)?)$/,
  PATCH: /^\/api\/(components\/[\w-]+(\/versions\/[\w-]+)?|chains\/[\w-]+)$/,
}

// Only the local connector knows the C++ password and session.
async function login() {
  const response = await fetch(base + '/api/auth/login', {
    method:'POST', headers:{'Content-Type':'application/json'}, redirect:'error',
    body:JSON.stringify({username:'admin', password:secret('origin-password.txt')}),
    signal:AbortSignal.timeout(3500),
  })
  const cookie = response.headers.get('set-cookie')?.split(';')[0]
  await response.body.cancel()
  if (!response.ok || !cookie) throw Error('local sign-in unavailable')
  return cookie
}

let cookie
const tasks = new Map()
const socket = new WebSocket('wss://gouxu-cloud.pages.dev/api/_mac', {
  headers:{Authorization:'Bearer ' + secret('connector.token')},
  handshakeTimeout:15000, perMessageDeflate:false, maxPayload:4*1024*1024,
})
const send = data => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data)) }
let lastPong = Date.now()
socket.on('open', () => {
  console.log('Connected')
  lastPong = Date.now()
  setInterval(() => {
    if (Date.now() - lastPong > 35000) socket.terminate()
    else if (socket.readyState === WebSocket.OPEN) socket.send('ping')
  }, 15000)
})
socket.on('error', e => console.error(new Date().toISOString(), e.message))
socket.on('close', () => process.exit(1)) // launchd reconnects, including after sleep

async function run(task) {
  const { id, method, path, body, name } = task
  try {
    const url = new URL(path, base)
    if (url.origin !== base || !Object.hasOwn(routes, method) || !routes[method].test(url.pathname)) {
      return send({id,status:403,body:'{"message":"操作不可用"}'})
    }
    const headers = { 'Content-Type':'application/json' }
    if (task.sharedAdmin) headers['X-Gouxu-Shared-Admin'] = '1'
    if (name) {
      headers['Content-Type'] = 'application/octet-stream'
      headers['X-File-Name'] = name
    }
    const call = () => fetch(url, {method, headers, body, signal:task.controller.signal, redirect:'error'})
    headers.Cookie = await (cookie ??= login())
    let response = await call()
    if (response.status === 401 && method === 'GET') {
      await response.body.cancel()
      headers.Cookie = await (cookie = login())
      response = await call()
    }
    if (response.status === 401) cookie = undefined
    if (response.headers.get('content-type')?.startsWith('text/event-stream')) {
      for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
        send({id,stream:true,body:chunk})
      }
      send({id})
    } else send({id,status:response.status,body:await response.text()})
  } catch {
    if (!task.controller.signal.aborted) cookie = undefined
    send({id})
  } finally {
    clearTimeout(task.timer)
    tasks.delete(id)
  }
}

socket.on('message', (data,binary) => {
  if (binary) {
    const task = tasks.get(data.toString('ascii',0,36))
    if (!task?.receiving) return
    task.offset += data.copy(task.body,task.offset,36)
    if (task.offset === task.size) {
      task.receiving = false
      void run(task)
    }
    return
  }
  if (data.toString() === 'pong') { lastPong = Date.now(); return }
  const task = JSON.parse(data)
  const {id,cancel,size} = task
  if (cancel) {
    tasks.get(id)?.controller.abort()
    clearTimeout(tasks.get(id)?.timer)
    tasks.delete(id)
    return
  }
  task.controller = new AbortController()
  if (size) {
    if (!Number.isSafeInteger(size) || size < 1 || size > 100*1024*1024 ||
        task.path !== '/api/component-images' || [...tasks.values()].some(t=>t.size)) {
      return send({id,status:429,body:'{"message":"请稍后再上传"}'})
    }
    task.receiving = true
    task.offset = 0
    task.body = Buffer.alloc(size)
  }
  task.timer = setTimeout(() => { task.controller.abort(); tasks.delete(id) }, 110000)
  tasks.set(id,task)
  if (!size) void run(task)
})
