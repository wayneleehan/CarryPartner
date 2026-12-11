import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import Icons from 'unplugin-icons/vite'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  // GitHub Pages 部署時以 BASE_PATH=/CarryPartner/ 建置；本機與 Render 用預設 '/'
  base: process.env.BASE_PATH || '/',
  plugins: [vue(), Icons({ compiler: 'vue3' })],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    globals: false,
    passWithNoTests: true,
    setupFiles: ['./src/test/setup.ts'],
    // 讓 .env.local 的 VITE_API_MODE 不會進單元測試；空字串＝未設定，沿用 setup.ts 的 legacy VITE_USE_MOCK
    env: { VITE_API_MODE: '' },
    exclude: [...configDefaults.exclude, '**/*.supabase.spec.ts'],
  },
})
