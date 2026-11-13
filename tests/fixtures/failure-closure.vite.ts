import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'

// 仅离线fixture替换API和权限；不加载主应用或认证配置，禁止真实业务网络。
const fixtureApi = fileURLToPath(new URL('./failure-closure-api.ts', import.meta.url))
export default defineConfig({
  plugins: [vue()],
  optimizeDeps: { entries: ['tests/fixtures/failure-closure.html'] },
  resolve: {
    alias: [
      { find: '@/api/order/failure-closure', replacement: fixtureApi },
      { find: '@/directives/permission/hasPermi', replacement: fixtureApi }
    ]
  },
  server: { host: '127.0.0.1', port: 5179, strictPort: true }
})
