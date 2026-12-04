import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  // 相对路径：部署到 GitHub Pages 的 /ai-work/d2/ 子路径也不会白屏
  base: './',
  build: {
    emptyOutDir: true,
  },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    // shared/tokens.css 在工程目录外面（仓库根的 shared/），dev server 默认只允许访问 root
    fs: { allow: ['..'] },
  },
})
