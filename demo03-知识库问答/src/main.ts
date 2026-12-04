import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './styles/base.css'

/**
 * 入口只有三件事：装 pinia、挂 App、引入样式。
 * 业务逻辑一律不进 main.ts —— 这样单测可以直接 import 模块，不用起整个应用。
 */
createApp(App).use(createPinia()).mount('#app')
