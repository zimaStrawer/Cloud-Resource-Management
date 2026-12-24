import { shallowRef } from 'vue'
import { http } from './http'

interface User { username: string; displayName: string; sharedAdmin?: boolean }
export const currentUser = shallowRef<User | null>()
export const sessionUnavailable = shallowRef(false)

export async function restoreSession() {
  // 浏览器自动携带 HttpOnly Cookie。前端只保留本次页面渲染所需的用户资料。
  try {
    const { data } = await http.get<{ user: User | null }>('/auth/session')
    currentUser.value = data.user
    sessionUnavailable.value = false
  } catch {
    sessionUnavailable.value = true
    currentUser.value = null
  }
}

export async function login(username: string, password: string) {
  const { data } = await http.post<User>('/auth/login', { username: username.trim(), password })
  currentUser.value = data
  sessionUnavailable.value = false
}

export async function logout() {
  await http.post('/auth/logout', {})
  currentUser.value = null
}
