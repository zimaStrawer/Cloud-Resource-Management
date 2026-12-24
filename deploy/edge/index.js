import { sample } from './sample.js'
import demoLogin from '../../frontend/src/api/public-demo.json' with {type:'json'}
export { MacService } from './bridge.js'

const user = {username:'admin',displayName:'ZimaStraw'}
const guest = {username:demoLogin.username,displayName:'演示访客',demo:true}
const age = 8 * 60 * 60
const cookie = (value,seconds) => 'crm_web=' + value + '; Path=/api; Max-Age=' + seconds + '; Secure; HttpOnly; SameSite=Lax'
const json = (data,status=200,extra={}) => Response.json(data,{status,headers:{'Cache-Control':'no-store',...extra}})
const error = (message,status) => json({message},status)
const digest = text => crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
async function matches(value,secret) {
  if (!secret || typeof value !== 'string' || value.length > 256) return false
  return crypto.subtle.timingSafeEqual(await digest(value),await digest(secret))
}

async function serve(request,env) {
  const url = new URL(request.url)
  const {pathname:path} = url
  const {method,headers} = request
  if (url.origin !== env.SITE) return error('请从正式站点访问',403)
  const mac = env.MAC.get(env.MAC.idFromName('gouxu-cloud'))
  if (path === '/api/_mac') {
    if (method !== 'GET' || headers.get('Upgrade')?.toLowerCase() !== 'websocket' ||
        !env.CONNECTOR_TOKEN || !await matches(headers.get('Authorization'),'Bearer '+env.CONNECTOR_TOKEN)) {
      return error('禁止访问',403)
    }
    return mac.fetch(request)
  }
  if (!['GET','POST','PATCH'].includes(method)) return error('请求方法不支持',405)
  const write = method !== 'GET'
  const upload = path === '/api/component-images'
  if (write) {
    if (headers.get('Origin') !== env.SITE) return error('不接受跨站请求',403)
    if (headers.get('Content-Type')?.split(';')[0].trim() !== (upload?'application/octet-stream':'application/json')) {
      return error('请求类型不支持',415)
    }
    const size = Number(headers.get('Content-Length'))
    if (!upload && (size > 1048576 || (request.body && !size))) return error('请求长度无效',413)
  }
  const db = env.SESSIONS
  // The full token, including the demo prefix, must match the stored session digest.
  const token = headers.get('Cookie')?.match(/(?:^|;\s*)crm_web=((?:demo\.)?[a-f0-9-]{36})(?:;|$)/)?.[1]
  const key = token && await digest(token)
  if (path === '/api/auth/login' && method === 'POST') {
    const body = await request.json().catch(()=>null)
    const demo = body?.username === demoLogin.username && body.password === demoLogin.password
    const ip = headers.get('CF-Connecting-IP') || 'unknown'
    const limit = await env.LOGIN_LIMIT.limit({key:demo ? 'demo:'+ip : ip})
    if (!limit.success) return error('尝试次数过多，请稍后再登录',429)
    if (!demo && (body?.username !== user.username || !await matches(body.password,env.ADMIN_PASSWORD))) {
      return error('账号或密码错误',401)
    }
    const id = (demo ? 'demo.' : '') + crypto.randomUUID()
    await db.batch([
      db.prepare('DELETE FROM sessions WHERE expires<=? OR id=?').bind(Date.now(),key || null),
      db.prepare('INSERT INTO sessions (id,expires) VALUES (?,?)').bind(await digest(id),Date.now()+age*1000),
    ])
    return json(demo ? guest : user,200,{'Set-Cookie':cookie(id,age)})
  }
  if (path === '/api/auth/logout' && method === 'POST') {
    if (key) await db.prepare('DELETE FROM sessions WHERE id=?').bind(key).run()
    return json({ok:true},200,{'Set-Cookie':cookie('',0)})
  }
  const active = key && await db.prepare('SELECT 1 FROM sessions WHERE id=? AND expires>?').bind(key,Date.now()).first()
  const demo = token?.startsWith('demo.')
  if (path === '/api/auth/session' && method === 'GET') return json({user:active ? (demo ? guest : user) : null})
  if (!active) return error('请重新登录',401)

  const probe = path === '/api/_ready' && method === 'GET'
  // Public sessions never reach the Mac, even without the UI's read-only header.
  if (demo) {
    if (write) return error('演示账号仅可查看样例数据',403)
    if (probe) return json({live:false})
    return sampleResponse(url)
  }
  const readOnly = headers.get('X-Gouxu-Read-Only') === '1'
  if (readOnly && write) return error('当前为只读样例，暂时无法保存',409)
  let response
  try {
    if (probe || !readOnly) response = await mac.fetch(probe ? new URL('/api/auth/session',env.SITE).href : request)
  } catch { /* the connector may be reconnecting */ }
  if (probe) return json({live:!!response?.ok})
  if (response && response.status !== 503) {
    const result = new Response(response.body,response)
    result.headers.set('Cache-Control','no-store')
    result.headers.set('X-Gouxu-Mode','live')
    return result
  }
  if (write) return json({message:'主服务连接中断，请恢复后核对操作结果，避免重复提交'},503,{'X-Gouxu-Mode':'sample'})
  return sampleResponse(url)
}

function sampleResponse(url) {
  // EventSource stops reconnecting on 204. The client will poll /chassis for samples.
  if (url.pathname === '/api/chassis/stream') return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}})
  const data = sample(url)
  return json(data ?? {message:'只读样例中没有该记录'},data ? 200 : 404,{'X-Gouxu-Mode':'sample'})
}

export default {
  async fetch(request,env) {
    try { return await serve(request,env) }
    catch (e) {
      console.error('API failure',e.name)
      return error('服务暂不可用，请稍后重试',503)
    }
  },
}
