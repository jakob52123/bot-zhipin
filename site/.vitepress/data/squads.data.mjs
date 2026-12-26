import { defineLoader } from 'vitepress'
import { listSquads, shelfWatch } from './bots.mjs'

// 小队列表数据：首页、搜索和球池用。导入字段只在小队详情页的路由参数里。
export default defineLoader({
  watch: shelfWatch(),
  load: () => listSquads(),
})
