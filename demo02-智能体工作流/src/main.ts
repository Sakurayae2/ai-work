import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './styles/base.css'

/**
 * 入口只有三件事：装 pinia、挂 App、引入样式。
 * 不在 main.ts 里写业务逻辑 —— 这样测试可以直接 import 组件/store，不用起整个应用。
 */
createApp(App).use(createPinia()).mount('#app')
