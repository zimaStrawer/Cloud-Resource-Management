<script setup lang="ts">
import {
  Button as TButton, Checkbox as TCheckbox, Form as TForm, FormItem as TFormItem,
  Input as TInput, type FormProps,
} from 'tdesign-vue-next'
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { isAxiosError } from 'axios'
import { LockOnIcon, UserIcon } from 'tdesign-icons-vue-next'
import { login, sessionUnavailable } from '../api/auth'
import sharedAdmin from '../api/shared-admin.json'
import { destination } from '../router'

// Input 的 id 默认落在外层 div，将表单 label 关联到实际输入框。
function vControlId(element: HTMLElement, { value }: {value: string}) {
  const input = element.querySelector('input')
  if (input) input.id = value
}
const route = useRoute()
const router = useRouter()
const accountKey = 'crm.savedAccount'
// 分享站点只预填共享业务账号。本地联合开发的口令仅在回环地址使用。
const sharedSite = location.origin === 'https://gouxu-cloud.pages.dev'
const sharedLogin = sharedSite && route.query.manual !== '1'
const localPassword = import.meta.env.DEV && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  ? import.meta.env.CRM_LOCAL_DEMO_PASSWORD || '' : ''
const form = reactive(sharedLogin ? { ...sharedAdmin } : { username: localPassword ? 'admin' : '', password: localPassword })
const manualLogin = !sharedLogin && !localPassword
if (manualLogin) {
  try { form.username = localStorage.getItem(accountKey) || '' } catch { /* 隐私模式下可照常登录 */ }
}
const remember = ref(manualLogin && !!form.username)
const busy = ref(false)
const error = ref(sessionUnavailable.value ? '暂时无法连接服务，请确认后端已启动后重试' : '')
const rules: FormProps['rules'] = {
  username: [{ required: true, message: '请输入账号' }, { pattern: /\S/, message: '请输入账号' }],
  password: [{ required: true, message: '请输入密码' }],
}

const submit: FormProps['onSubmit'] = async ({ validateResult }) => {
  // TDesign 表单完成校验后再提交，记住账号只保存用户名。
  if (busy.value || validateResult !== true) return
  busy.value = true
  error.value = ''
  try {
    await login(form.username, form.password)
    if (manualLogin) {
      try {
        if (remember.value) localStorage.setItem(accountKey, form.username.trim())
        else localStorage.removeItem(accountKey)
      } catch { /* 浏览器禁用存储不影响会话 */ }
    }
    await router.replace(destination(route.query.redirect))
  } catch (e) {
    error.value = (isAxiosError(e) && e.response?.data?.message) || '暂时无法连接服务，请稍后重试'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="login-page">
    <section class="login-panel" aria-labelledby="login-title">
      <header class="login-brand"><img src="../assets/brand-cn.png" alt="构序云" /><span>云资源管理平台</span></header>
      <div class="login-form">
        <h1 id="login-title">账号登录</h1>
        <t-form :data="form" :rules="rules" label-align="top" :required-mark="false" @submit="submit">
          <t-form-item label="账号" name="username" for="account">
            <t-input v-control-id="'account'" v-model="form.username" name="username" :autocomplete="sharedLogin ? 'off' : 'username'"
              placeholder="请输入账号" size="large" :readonly="sharedLogin" :clearable="!sharedLogin" @change="error = ''">
              <template #prefix-icon><UserIcon /></template>
            </t-input>
          </t-form-item>
          <t-form-item label="密码" name="password" for="password">
            <t-input v-control-id="'password'" v-model="form.password" name="password" type="password" :readonly="sharedLogin"
              :autocomplete="sharedLogin ? 'off' : 'current-password'"
              placeholder="请输入密码" size="large" @change="error = ''">
              <template #prefix-icon><LockOnIcon /></template>
            </t-input>
          </t-form-item>
          <div class="login-options">
            <span v-if="sharedLogin" class="muted">共享管理员已预填，修改对所有人可见</span>
            <span v-else-if="localPassword" class="muted">本地演示账号已预填，可直接登录</span>
            <t-checkbox v-else v-model="remember">记住账号</t-checkbox>
            <RouterLink v-if="sharedSite" :to="{ name:'login', query:{ ...route.query, manual:sharedLogin ? '1' : undefined } }">
              {{ sharedLogin ? '切换账号' : '使用共享管理员' }}
            </RouterLink>
          </div>
          <div class="login-error" role="alert">{{ error }}</div>
          <t-button type="submit" theme="primary" size="large" :loading="busy" block>{{ busy ? '登录中' : '登录' }}</t-button>
        </t-form>
      </div>
    </section>
    <div class="login-image" aria-hidden="true"></div>
  </main>
</template>

<style scoped>
.login-page { display:grid; grid-template-columns:max(44%, 480px) 1fr; min-height:100dvh; margin:0; height:auto; padding:0; color:#192735; }
.login-panel { display:grid; grid-template-rows:1fr auto 1.12fr; padding:0 clamp(32px,4vw,80px); }
.login-brand { align-self:start; display:flex; align-items:center; gap:16px; margin-block:clamp(32px,5vh,56px) 48px; }
.login-brand img { width:110px; height:auto; }
.login-brand span { border-left:1px solid var(--td-component-stroke); padding-left:16px; font-size:16px; color:#465568; }
.login-form { width:min(100%,368px); margin:0 auto; }
.login-form h1 { font-size:28px; line-height:1.4; margin:0 0 36px; }
.login-form :deep(.t-form__label) { font-weight:500; margin-bottom:8px; }
.login-form :deep(.t-form__item) { margin-bottom:24px; }
.login-form :deep(.t-input__prefix) { color:var(--td-text-color-secondary); }
.login-options { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; font-size:14px; }
.login-options a { color:var(--td-brand-color); text-decoration:none; }
.login-options a:hover { text-decoration:underline; }
.login-error { color:var(--td-error-color); font-size:14px; min-height:32px; margin-top:8px; }
.login-image { background:linear-gradient(140deg, #001e4940, transparent 65%),url(../assets/login-center.png) 84% center / cover no-repeat; }
@media (max-width:800px) {
  .login-page { grid-template-columns:1fr; }
  .login-image { display:none; }
  .login-panel { padding:0 28px 40px; }
  .login-brand { justify-self:center; gap:12px; }
  .login-brand span { font-size:14px; padding-left:12px; }
}
</style>
