// JSON-LD 只用公开页面的数据；不猜价格、评分、许可证或作者实体类别。
import { SITE } from '../../site/.vitepress/meta.mjs'
import { fullName } from './bot-name.mjs'
import { absoluteUrl } from './share.mjs'

const context = 'https://schema.org'
const home = absoluteUrl('/')
const library = {
  '/prompts/': 'Prompt',
  '/skills/': 'Skills',
}

function breadcrumbs(url, name, parent) {
  const trail = [{ name: SITE.name, item: home }]
  if (parent) trail.push({ name: library[parent], item: absoluteUrl(parent) })
  trail.push({ name, item: url })
  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, index) => ({ '@type': 'ListItem', position: index + 1, ...item })),
  }
}

function itemList(items) {
  return {
    '@type': 'ItemList', numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({ '@type': 'ListItem', position: index + 1, item })),
  }
}
const work = (row) => ({ '@type': 'Thing', name: row.title, url: absoluteUrl(row.detailUrl) })
const member = (row) => ({
  '@type': 'SoftwareApplication', name: fullName(row),
  ...(row.detailUrl && { url: absoluteUrl(row.detailUrl) }),
  ...(row.does && { description: row.does }),
})

function byline(author) {
  if (!author?.name) return {}
  const url = author.link ?? author.url
  // 作者可能是个人也可能是机构；只有署名和主页时不判定类别。
  return { author: { name: author.name, ...(url && { url }) } }
}

function entrySource(entry) {
  // 有 SPDX 标识但未填许可证原文链接时，用 SPDX 对应文档；「未声明」「保留所有权利」不能当授权。
  const license = entry.licenseUrl || (/^[A-Za-z0-9.-]+$/.test(entry.license ?? '') ? `https://spdx.org/licenses/${entry.license}.html` : null)
  return {
    ...byline(entry.author),
    ...(license && { license }),
    ...(entry.source?.url && { isBasedOn: entry.source.url }),
    ...(entry.copyright && { copyrightNotice: entry.copyright }),
  }
}

export function structuredData({ path, title, description, bot, squad, author, entry, items = [] }) {
  const url = absoluteUrl(path)
  if (path === '/') return {
    '@context': context, '@type': 'WebSite', name: SITE.name, url, description, inLanguage: 'zh-CN',
    publisher: { '@type': 'Organization', name: SITE.name, url },
  }
  if (Object.hasOwn(library, path)) return {
    '@context': context, '@type': 'CollectionPage', name: title, url, description, mainEntity: itemList(items.map(work)),
  }
  const base = { name: title, url, description }
  let entity, parent
  if (bot) {
    entity = { '@type': 'SoftwareApplication', ...base, name: fullName(bot), ...byline(bot.author) }
  } else if (squad) {
    entity = { ...itemList((squad.members ?? []).map(member)), ...base }
  } else if (entry) {
    parent = entry.kind === 'prompt' ? '/prompts/' : '/skills/'
    entity = { '@type': entry.kind === 'prompt' ? 'CreativeWork' : 'SoftwareApplication', ...base, ...entrySource(entry) }
  } else if (author) {
    entity = {
      '@type': 'ProfilePage', ...base,
      mainEntity: { name: author.name, ...(author.github && { url: author.github }) },
    }
  } else return { '@context': context, '@type': 'WebPage', ...base }
  return { '@context': context, '@graph': [breadcrumbs(url, entity.name, parent), entity] }
}

// JSON 里的 < 必须变成转义序列，不能让 HTML 解析器把用户文字当作 </script>。
export const safeJsonLd = (data) => JSON.stringify(data).replaceAll('<', '\\u003c')
