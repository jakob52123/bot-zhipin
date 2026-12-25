import { defineLoader } from 'vitepress'
import { shelfData, shelfWatch } from './bots.mjs'

// 搜索面板只要专题的 slug、标题和一句话，不带编辑点评和推荐名单。
export default defineLoader({
  watch: shelfWatch(),
  load: () => shelfData().curation.collections.map(({ slug, title, blurb }) => ({ slug, title, blurb })),
})
