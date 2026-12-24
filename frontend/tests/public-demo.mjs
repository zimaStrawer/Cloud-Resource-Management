import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import sharedAdmin from '../src/api/shared-admin.json' with {type:'json'}

const baseURL = 'https://gouxu-cloud.pages.dev'
const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL || 'chrome',args:['--no-proxy-server']})
const errors = []

async function checkLogin(path, viewport) {
  const page = await browser.newPage({baseURL,viewport,locale:'zh-CN'})
  page.on('pageerror',error=>errors.push(error.message))
  const username = page.locator('input[name=username]')
  const password = page.locator('input[name=password]')
  const submit = page.locator('.login-form button[type=submit]')
  async function checkPrefill() {
    await submit.waitFor()
    assert.equal(await username.inputValue(),sharedAdmin.username)
    assert.equal(await password.inputValue(),sharedAdmin.password)
    assert.equal(await password.getAttribute('type'),'password')
    assert.equal(await password.isEditable(),false)
  }
  await page.goto(path)
  await checkPrefill()
  if (path === '/login') {
    await page.evaluate(()=>localStorage.setItem('crm.savedAccount','remembered'))
    await page.reload()
    await checkPrefill()
    await page.getByText('切换账号',{exact:true}).click()
    await page.getByText('记住账号',{exact:true}).waitFor()
    assert.equal(await username.inputValue(),'remembered')
    assert.equal(await password.inputValue(),'')
    assert.ok(await password.isEditable())
    await page.getByText('使用共享管理员',{exact:true}).click()
    await page.getByText('切换账号',{exact:true}).waitFor()
    await checkPrefill()
  }
  await submit.click()
  await page.waitForURL(path.startsWith('/login') ? '/' : path)
  await page.locator('.user').filter({hasText:'共享管理员'}).waitFor()
  await page.reload()
  await page.locator('.user').filter({hasText:'共享管理员'}).waitFor()
  if (path.startsWith('/login')) {
    await page.locator('.chassis .identity').first().waitFor()
    await page.locator('.inventory-toolbar .batch').waitFor()
    const host = await page.request.get('/api/nodes/local/diagnostics')
    assert.equal(host.headers()['x-gouxu-mode'],'restricted')
    assert.equal((await host.json()).observedAt,null)
    const catalog = await page.request.get('/api/components')
    assert.equal(catalog.headers()['x-gouxu-mode'],'live')
    const blocked = await page.request.post('/api/chains',{data:{},headers:{Origin:baseURL,'X-Gouxu-Read-Only':'1'}})
    assert.equal(blocked.status(),409)
    await page.goto('/components')
    await page.locator('.asset-name').first().waitFor()
    await page.getByRole('button',{name:'新建组件',exact:true}).click()
    await page.waitForURL('/components/new')
    await page.waitForSelector('.create-form')
    await page.waitForSelector('.create-footer button:not(:disabled):has-text("保存草稿")')
    assert.ok(await page.getByRole('button',{name:'注册组件'}).isEnabled())
    await page.goto('/chains/chain-2')
    await page.locator('.topology-node').first().waitFor()
    assert.ok(await page.getByRole('button',{name:'删除链路'}).isEnabled())
    await page.locator('.user').click()
    await page.getByText('退出登录',{exact:true}).click()
    await checkPrefill()
    assert.equal((await (await page.request.get('/api/auth/session')).json()).user,null)
    assert.equal((await page.request.get('/api/components')).status(),401)
  } else {
    await page.locator('.version-row').first().waitFor()
    await page.request.post('/api/auth/logout',{data:{},headers:{Origin:baseURL}})
  }
  await page.context().close()
}

try {
  await checkLogin('/login',{width:1440,height:900})
  await checkLogin('/login?admin=1',{width:1280,height:800})
  await checkLogin('/components/cmp-1',{width:375,height:812})
  assert.deepEqual(errors,[])
  console.log('已验证共享管理员预填、登录、刷新、新建组件入口、链路操作权限、主机隔离、退出和手机详情链接')
} finally {
  await browser.close()
}
