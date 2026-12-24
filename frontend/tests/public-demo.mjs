import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import demo from '../src/api/public-demo.json' with {type:'json'}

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
    assert.equal(await username.inputValue(),demo.username)
    assert.equal(await password.inputValue(),demo.password)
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
    await page.getByText('使用演示账号',{exact:true}).click()
    await page.getByText('切换账号',{exact:true}).waitFor()
    await checkPrefill()
  }
  await submit.click()
  await page.waitForURL(path === '/login' ? '/' : path)
  await page.getByText('只读演示',{exact:true}).waitFor()
  if (path === '/login') {
    await page.locator('.chassis .identity').first().waitFor()
    // 直接请求，不依赖界面附加的只读请求头。
    const host = await page.request.get('/api/nodes/local/diagnostics')
    assert.equal(host.headers()['x-gouxu-mode'],'sample')
    assert.equal((await host.json()).observedAt,null)
    const write = await page.request.post('/api/chains',{data:{},headers:{Origin:baseURL}})
    assert.equal(write.status(),403)
    await page.goto('/chains/chain-2')
    await page.locator('.topology-node').first().waitFor()
    assert.ok(await page.getByRole('button',{name:'删除链路'}).isDisabled())
    await page.locator('.user').click()
    await page.getByText('退出登录',{exact:true}).click()
    await checkPrefill()
    assert.equal((await (await page.request.get('/api/auth/session')).json()).user,null)
  } else {
    await page.locator('.version-row').first().waitFor()
    await page.request.post('/api/auth/logout',{data:{},headers:{Origin:baseURL}})
  }
  await page.context().close()
}

try {
  await checkLogin('/login',{width:1440,height:900})
  await checkLogin('/components/cmp-1',{width:375,height:812})
  assert.deepEqual(errors,[])
  console.log('已验证分享页预填、切换账号、点击登录、只读访问、退出和手机宽度下的详情链接')
} finally {
  await browser.close()
}
