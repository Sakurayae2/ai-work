import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
// 设计 token 放在仓库根的 shared/ 里，作品集首页也引同一份 —— 改配色只改一个文件
import '../../shared/tokens.css'
import './styles/base.css'
import './styles/markdown.css'

createApp(App).use(createPinia()).mount('#app')
