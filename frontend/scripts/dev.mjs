import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'vite'

// 只有本机联合启动才启用演示账号。自定义密码、数据目录或 HTTPS 配置均优先。
const port = process.env.CRM_PORT || '8080'
const demo = process.env.CRM_LOCAL_DEMO !== '0' && !process.env.CRM_ADMIN_PASSWORD &&
  !process.env.CRM_DATA_DIR && !process.env.CRM_INVENTORY_FILE && process.env.CRM_SECURE_COOKIE !== '1'
const demoPassword = demo ? 'admin123' : ''
const api = spawn('./build/cloud-api', [], {
  cwd: '../backend', stdio: ['ignore', 'pipe', 'inherit'],
  env: { ...process.env, CRM_LOCAL_DEMO_PASSWORD: demoPassword, CRM_SEED_EXAMPLES: process.env.CRM_SEED_EXAMPLES ?? (demo ? '1' : '0') },
})
delete process.env.CRM_ADMIN_PASSWORD
process.env.CRM_API_TARGET = 'http://127.0.0.1:' + port
let web
let closing = false
async function shutdown(code) {
  if (closing) return
  closing = true
  if (api.exitCode === null && !api.signalCode) api.kill()
  await web?.close()
  process.exitCode = code
}
process.once('SIGTERM', () => shutdown(0))
process.once('SIGINT', () => shutdown(0))
api.on('exit', code => shutdown(code ?? 1))

try {
  const ready = once(api.stdout, 'data')
  api.stdout.pipe(process.stdout, { end: false })
  await Promise.race([ready, once(api, 'exit')])
  if (!closing) {
    web = await createServer({
      server: { host: '127.0.0.1', port: 5173, strictPort: true },
      define: { 'import.meta.env.CRM_LOCAL_DEMO_PASSWORD': JSON.stringify(demoPassword) },
    })
    await web.listen()
    web.printUrls()
  }
} catch (error) {
  await shutdown(1)
  console.error(error)
}
