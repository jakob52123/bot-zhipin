// 为 VitePress 的 sitemap 条目补日期，不打开页面的可见「最后更新」功能。
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { buildAuthors } from './authors.mjs'
import { BOTS_DIR, ROOT } from './load-bots.mjs'
import { SQUADS_DIR } from './load-squads.mjs'
import { PROMPTS_DIR, SKILLS_DIR } from './load-prompts-skills.mjs'
import { SEO_LISTINGS } from './share.mjs'

const dateOnly = /^\d{4}-\d{2}-\d{2}$/
function normalizedDate(value) {
  if (typeof value !== 'string' || !dateOnly.test(value)) return null
  const date = new Date(value)
  return Number.isFinite(+date) && date.toISOString().startsWith(value) ? value : null
}
const itemDate = (item) => normalizedDate(item.updatedAt) ?? normalizedDate(item.addedAt)

function gitDate(file) {
  // 代码包与离线构建不一定带 .git；不联网、不读取 mtime 冒充历史。
  try {
    return normalizedDate(execFileSync('git', ['log', '-1', '--format=%cs', '--', file], {
      cwd: ROOT, encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'],
    }).trim())
  } catch { return null }
}

export function sitemapItems(items, { shelf, prompts, skills, builtAt, fileDate = gitDate }) {
  const sources = new Map()
  const groups = [
    [shelf.bots, (slug) => join(BOTS_DIR, slug, 'bot.yaml')],
    [shelf.squads, (slug) => join(SQUADS_DIR, slug, 'squad.yaml')],
    [prompts, (slug) => join(PROMPTS_DIR, `${slug}.yaml`)],
    [skills, (slug) => join(SKILLS_DIR, `${slug}.yaml`)],
  ]
  for (const [rows, source] of groups) for (const row of rows) {
    sources.set(row.detailUrl, itemDate(row) ?? normalizedDate(fileDate(source(row.slug))))
  }
  for (const author of buildAuthors(shelf)) {
    const dates = [...author.bots, ...author.squads].map((row) => sources.get(row.detailUrl)).filter(Boolean).sort()
    sources.set(author.page, dates.at(-1) ?? normalizedDate(fileDate('site/authors/[login].md')))
  }
  const listingDate = builtAt.toISOString()
  return items.flatMap((item) => {
    const path = `/${item.url.replace(/^\/+/, '')}`
    if (path === '/404' || path.startsWith('/public/')) return []
    const lastmod = SEO_LISTINGS.includes(path) || path === '/changelog' ? listingDate
      : sources.has(path) ? sources.get(path) || listingDate
      : normalizedDate(fileDate(`site${path.endsWith('/') ? `${path}index` : path}.md`)) ?? listingDate
    return [{ ...item, lastmod }]
  })
}
