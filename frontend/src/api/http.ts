import axios from 'axios'
import { ref } from 'vue'

export const http = axios.create({ baseURL: '/api', timeout: 8000 })
export const sampleMode = ref(false)

// 保持样例页面只读，避免重连时把针对样例的操作提交到真实数据库。
http.interceptors.request.use(config => {
  if (sampleMode.value) config.headers.set('X-Gouxu-Read-Only', '1')
  return config
})
http.interceptors.response.use(response => {
  if (response.headers['x-gouxu-mode'] === 'sample') sampleMode.value = true
  return response
}, error => {
  if (error.response?.headers['x-gouxu-mode'] === 'sample') sampleMode.value = true
  return Promise.reject(error)
})
