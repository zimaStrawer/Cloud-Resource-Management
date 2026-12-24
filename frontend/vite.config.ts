import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 开发和静态预览使用同一服务。保留原始 Host，供后端核对写请求来源。
const proxy = { '/api': { target: process.env.CRM_API_TARGET || 'http://127.0.0.1:8080' } }

export default defineConfig({
  plugins: [vue()],
  server: { proxy },
  preview: { proxy },
})
