import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
// 仅供维护窗口进行端到端演练。短暂停止本机的专用连接器，所有访客将看到只读样例。
if (!process.argv.includes('--test-outage')) {
  throw Error('本测试会中断线上实时连接。维护窗口内可用 --test-outage 显式启动。')
}
const addr = 'https://gouxu-cloud.pages.dev'
const home = homedir()+'/Library/Application Support/GouxuCloud'
const password=readFileSync(home+'/admin-password.txt','utf8').trim()
const domain='gui/'+process.getuid(), name='com.gouxu.cloud.connector'
const agent=homedir()+'/Library/LaunchAgents/'+name+'.plist'
const browser=await chromium.launch({channel:'chrome',args:['--no-proxy-server']})
const page=await browser.newPage({baseURL:addr,locale:'zh-CN',viewport:{width:1440,height:900}})
const errors=[]
let down=false
const service=(...args)=>execFileSync('launchctl',args,{stdio:'ignore'})
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function resume(){
  if (!down)return
  for(let i=0;i<8;i++) {
    try { service('bootstrap',domain,agent); down=false; return }
    catch { await pause(1000) }
  }
  throw Error('connector restart failed')
}
page.setDefaultTimeout(19000)
page.on('pageerror',err=>errors.push(err.message))
page.on('response',r=>{if (new URL(r.url()).pathname.startsWith('/api/'))console.log(new URL(r.url()).pathname,r.status(),r.headers()['x-gouxu-mode']||'')})
const show=selector=>page.locator(selector).first().waitFor()
async function signIn() {
  await page.goto('/login?manual=1')
  await page.locator('input[name=username]').fill('admin')
  await page.locator('input[name=password]').fill(password)
  await page.locator('.login-form button[type=submit]').click()
  await show('.chassis .identity')
}
async function signOut() {
  await page.locator('.user').click()
  await page.getByText('退出登录',{exact:true}).click()
  await show('.login-form')
}
try {
  await signIn()
  await show('.inventory-toolbar .batch')
  const table = page.locator('.table-viewport')
  const first = Number(await table.getAttribute('data-at'))
  await page.waitForFunction(at=>Number(document.querySelector('.table-viewport')?.dataset.at)>at,first)
  console.log('live page ready')
  service('bootout',domain+'/'+name)
  down=true
  await show('.sample-mode')
  console.log('switched after live interruption')
  const response=await page.request.post('/api/chains',{data:{},headers:{Origin:addr}})
  assert.equal(response.status(),503)
  await signOut()
  await signIn()
  await show('.sample-mode')
  console.log('new login with Mac offline OK')
  for(const [path,selector] of [['/?node=CH-01-01','.node-drawer .diagnostics'],['/monitor','.live-summary'],['/components','.asset-name'],['/components/cmp-1','.version-row'],['/chains','.chain-card'],['/chains/chain-2','.topology-node']]){
    await page.goto(path)
    await show(selector)
    await show('.sample-mode')
    console.log('sample page ready',path)
  }
  assert(await page.getByRole('button',{name:'删除链路'}).isDisabled())
  await resume()
  await page.locator('.sample-mode').waitFor({state:'hidden',timeout:47000})
  await show('.topology-node')
  assert(await page.getByRole('button',{name:'删除链路'}).isEnabled())
  console.log('auto recovery OK')
  await page.goto('/')
  await show('.inventory-toolbar .batch')
  await signOut()
  assert.deepEqual(errors,[])
} catch(e) {console.log('test failed',page.url(),errors); throw e}
finally {await resume();await browser.close()}
