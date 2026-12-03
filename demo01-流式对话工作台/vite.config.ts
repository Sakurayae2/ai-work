import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  base: './',          // ← 以后部署到 GitHub Pages 子路径也不会白屏
  build: {
    // 显式要求构建前清空 dist：默认逻辑在部分环境下没清干净，
    // 旧 hash 文件会留在产物里，整站体积无声变大（实测堆到 5 倍）
    emptyOutDir: true,
  },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    // shared/tokens.css 在工程目录外面（仓库根的 shared/），
    // dev server 默认只允许访问 root，这里放开一级
    fs: { allow: ['..'] },
  },
})
