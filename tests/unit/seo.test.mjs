import { expect, it } from 'vitest'
import { join } from 'node:path'
import config from '../../site/.vitepress/config.mts'
import { SITE } from '../../site/.vitepress/meta.mjs'
import { listingMetadata } from '../../scripts/lib/share.mjs'
import { safeJsonLd, structuredData } from '../../scripts/lib/structured-data.mjs'
import { sitemapItems } from '../../scripts/lib/sitemap.mjs'
import { ROOT, loadAllBots } from '../../scripts/lib/load-bots.mjs'
import { summarizeBot } from '../../scripts/lib/bot-summary.mjs'
import { shelfData } from '../../site/.vitepress/data/bots.mjs'

it('首页可一键导入数量只数有导入链接的 Bot，标了不可用的不计入', () => {
  const real = shelfData().bots
  const unavailable = real.find((bot) => bot.slug === 'love-36-strategies')
  expect(unavailable?.templateUrl).toBeNull()
  const grok = real.filter((bot) => bot.templateUrl).length
  // 不写死数量：货架每上架一个 Bot 都会变，只核对没有导入链接的都是 OpenBot 或标了不可用的。
  expect(real.filter((bot) => !bot.templateUrl).every((bot) => bot.platform === 'OpenBot' || bot.originalTemplateUrl)).toBe(true)
  const page = { relativePath: 'index.md', title: '旧标题', frontmatter: { title: '旧标题' } }
  config.transformPageData(page)
  expect(page.description).toContain(`收录 ${grok} 个可一键导入的 Grok Bot 模板`)

  const fixtures = loadAllBots(join(ROOT, 'tests/fixtures/bots')).map((bot) => summarizeBot(bot))
  expect(fixtures.find((bot) => bot.slug === 'demo-unavailable')?.templateUrl).toBeNull()
  expect(fixtures.filter((bot) => bot.templateUrl)).toHaveLength(3)
})

it('三页标题和描述从传入数量算，其他页没有新文案', () => {
  const counts = { grok: 3, prompts: 11, skills: 17 }
  expect(listingMetadata('/', counts)).toMatchObject({
    title: 'Bot 直聘｜Grok Bot 模板、Prompt、Skills',
    shareTitle: 'Bot 直聘',
    description: expect.stringMatching(/3 个.*11 条.*17 个/),
  })
  expect(listingMetadata('/prompts/', counts)).toMatchObject({ title: '中文 Prompt 提示词库（11 条，带原文）' })
  expect(listingMetadata('/skills/', counts)).toMatchObject({ title: 'AI 技能包 Skills 合集（17 个，带安装命令）' })
  expect(listingMetadata('/prompts/', counts)).not.toHaveProperty('shareTitle')
  expect(listingMetadata('/skills/', counts)).not.toHaveProperty('shareTitle')
  expect(listingMetadata('/bots/example', counts)).toBeNull()
})

it.each(['index.md', 'prompts/index.md', 'skills/index.md'])('%s 的描述、OG/Twitter 同源，分享标题只有首页单写，JSON-LD 已进入 SSR head 数据', (relativePath) => {
  const page = { relativePath, title: '旧标题', frontmatter: { title: '旧标题' } }
  config.transformPageData(page)
  expect(page.titleTemplate).toBe(false)
  const head = page.frontmatter.head
  // 首页：网页标题带说明，分享卡片只写站名（聊天软件的链接预览不折行）；两库的分享标题仍和网页标题同源。
  const shareTitle = relativePath === 'index.md' ? SITE.name : page.title
  if (relativePath === 'index.md') expect(page.title).toBe('Bot 直聘｜Grok Bot 模板、Prompt、Skills')
  expect(head.filter(([, a]) => a.property === 'og:title')).toHaveLength(1)
  expect(head.filter(([, a]) => a.name === 'twitter:title')).toHaveLength(1)
  expect(head.find(([, a]) => a.property === 'og:title')[1].content).toBe(shareTitle)
  expect(head.find(([, a]) => a.name === 'twitter:title')[1].content).toBe(shareTitle)
  expect(head.find(([, a]) => a.property === 'og:description')[1].content).toBe(page.description)
  expect(head.find(([, a]) => a.name === 'twitter:description')[1].content).toBe(page.description)
  const graph = JSON.parse(head.find(([tag, a]) => tag === 'script' && a.type === 'application/ld+json')[2])
  expect(graph['@type']).toBe(relativePath === 'index.md' ? 'WebSite' : 'CollectionPage')
})

it('主页、库页和投稿只用公开数据，列表给真实项目地址', () => {
  const home = structuredData({ path: '/', description: '说明' })
  expect(home.publisher).toEqual({ '@type': 'Organization', name: SITE.name, url: `${SITE.url}/` })
  const collection = structuredData({ path: '/prompts/', title: '提示词库', items: [{ title: '测试', detailUrl: '/prompts/demo' }] })
  expect(collection.mainEntity).toEqual({
    '@type': 'ItemList', numberOfItems: 1,
    itemListElement: [{ '@type': 'ListItem', position: 1, item: { '@type': 'Thing', name: '测试', url: `${SITE.url}/prompts/demo` } }],
  })
  expect(structuredData({ path: '/submit', title: '投稿' })['@type']).toBe('WebPage')
})

it('详情图谱按类型、面包屑和来源生成；不把未声明授权误标为许可证', () => {
  const path = '/prompts/demo'
  const input = { kind: 'prompt', author: { name: '示例作者' }, source: { url: 'https://example.test/source' }, license: '未声明' }
  const prompt = structuredData({ path, title: '提示词', entry: input })
  expect(prompt['@context']).toBe('https://schema.org')
  expect(prompt['@graph'][0].itemListElement.map(({ item }) => item)).toEqual([`${SITE.url}/`, `${SITE.url}/prompts/`, `${SITE.url}${path}`])
  expect(prompt['@graph'][1]).toMatchObject({ '@type': 'CreativeWork', author: { name: '示例作者' }, isBasedOn: input.source.url })
  expect(prompt['@graph'][1]).not.toHaveProperty('license')
  const open = structuredData({ path, title: '提示词', entry: { ...input, license: 'MIT' } })
  expect(open['@graph'][1].license).toBe('https://spdx.org/licenses/MIT.html')
  for (const [type, params] of [
    ['SoftwareApplication', { bot: { name: '示例 Bot' } }],
    ['SoftwareApplication', { entry: { kind: 'skill', licenseUrl: 'https://example.test/license' } }],
    ['ProfilePage', { author: { name: '示例作者', github: 'https://example.test/profile' } }],
    ['ItemList', { squad: { members: [{ name: '甲', detailUrl: '/bots/demo' }, { name: '乙' }] } }],
  ]) {
    const [crumbs, main] = structuredData({ path: '/demo', title: '示例', ...params })['@graph']
    expect(crumbs['@type']).toBe('BreadcrumbList')
    expect(main['@type']).toBe(type)
    expect(main).not.toHaveProperty('offers')
    expect(main).not.toHaveProperty('aggregateRating')
    if (params.squad) {
      expect(main.numberOfItems).toBe(2)
      expect(main.itemListElement[1].item).not.toHaveProperty('url')
    }
  }
})

it('JSON-LD 中的文本不能截断 HTML script，解析仍还原同一值', () => {
  const value = { name: '</script><b>示例</b>' }
  const result = safeJsonLd(value)
  expect(result).not.toContain('<')
  expect(JSON.parse(result)).toEqual(value)
})

it('sitemap 上架/更新日期优先，作者取最新，缺失找源 Git 日期，列表用构建时间；不列 public/ 和 404', () => {
  const builtAt = new Date('2026-12-02T10:20:30Z')
  const author = { github: 'sample', name: '示例' }
  const bot = { slug: 'bot', addedAt: '2025-12-02', updatedAt: '2026-02-30', detailUrl: '/bots/bot', author }
  const squad = { slug: 'squad', addedAt: '2026-01-02', updatedAt: '2026-02-05', detailUrl: '/squads/squad', author }
  const prompts = [{ slug: 'demo', detailUrl: '/prompts/demo' }]
  const fileDate = (p) => p.endsWith('/prompts/demo.yaml') ? '2026-04-02' : null
  const entries = ['', 'prompts/', 'skills/', 'bots/bot', 'squads/squad', 'authors/sample', 'prompts/demo', 'submit', 'changelog', 'public/squad-skills/x/x/SKILL', '404']
  const map = sitemapItems(entries.map((url) => ({ url })), { shelf: { bots: [bot], squads: [squad] }, prompts, skills: [], builtAt, fileDate })
  expect(map.map(({ url }) => url)).toEqual(entries.slice(0, -2))
  expect(map.map(({ lastmod }) => lastmod)).toEqual([
    ...Array(3).fill(builtAt.toISOString()), '2025-12-02', '2026-02-05', '2026-02-05', '2026-04-02', builtAt.toISOString(), builtAt.toISOString(),
  ])
})
