// 由 GitHub Actions 在正式 main 推送之后运行；不在 build 或 PR 预览里联网。
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { SITE } from '../site/.vitepress/meta.mjs'

export const INDEXNOW_KEY_FILE = 'bot-zhipin-indexnow.txt'
export const isProductionPush = (env) => env.GITHUB_ACTIONS === 'true' && env.GITHUB_EVENT_NAME === 'push' &&
  env.GITHUB_REF === `refs/heads/${SITE.branch}` && env.GITHUB_REPOSITORY === new URL(SITE.repo).pathname.slice(1) &&
  /^[a-f\d]{40}$/.test(env.GITHUB_SHA ?? '')

const XML = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
export function sitemapUrls(xml, origin) {
  if (!/^\s*(?:<\?xml[^>]*\?>\s*)?<urlset\b[^>]*>[\s\S]*<\/urlset>\s*$/.test(xml)) throw new Error('正式 sitemap 不是 urlset')
  const urls = new Set()
  for (const [, group] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = /<loc>([^<]+)<\/loc>/.exec(group)?.[1]
    if (!loc) continue
    try {
      const url = new URL(loc.trim().replace(/&(amp|lt|gt|quot|apos);/g, (_, symbol) => XML[symbol]))
      if (url.origin === origin && !url.username && !url.password && !url.search && !url.hash && !url.pathname.startsWith('/public/')) urls.add(url.href)
    } catch { /* 只提交同站的规范绝对地址。 */ }
  }
  if (!urls.size) throw new Error('正式 sitemap 无可提交地址')
  return [...urls]
}

export async function submitIndexNow({ siteUrl, sha, key, endpoint = 'https://api.indexnow.org/indexnow',
  timeoutMs = 480_000, intervalMs = 15_000 }, { fetchImpl = fetch, now = Date.now,
  sleep = (ms) => new Promise((resolveDelay) => setTimeout(resolveDelay, ms)) } = {}) {
  if (!/^[a-f\d]{32}$/.test(key)) throw new Error('IndexNow 公开校验文件格式错误')
  const origin = new URL(siteUrl).origin
  const get = (path) => {
    const url = new URL(path, origin)
    url.searchParams.set('_indexnow', randomUUID())
    return Promise.resolve().then(() => fetchImpl(url, {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(25_000),
    })).catch(() => undefined)
  }
  const deployedCommit = async () => {
    try {
      const marker = await get('/api-data/build.json')
      return marker?.status === 200 ? (await marker.json())?.commit : undefined
    } catch { return undefined }
  }
  const deadline = now() + timeoutMs
  let urls
  while (now() < deadline) {
    if (await deployedCommit() === sha) {
      const [map, verification] = await Promise.all([get('/sitemap.xml'), get(`/${INDEXNOW_KEY_FILE}`)])
      if (map?.status === 200 && verification?.status === 200 && (await verification.text()).trim() === key) {
        urls = sitemapUrls(await map.text(), origin)
        // 如果抓 sitemap 时刚好切了部署，这份地址不归当前作业提交。
        if (await deployedCommit() === sha) break
        urls = undefined
      }
    }
    const remaining = deadline - now()
    if (remaining > 0) await sleep(Math.min(remaining, intervalMs))
  }
  if (!urls) throw new Error('等待正式部署超时：提交标记、sitemap 或验证文件未就绪')
  const host = new URL(origin).hostname
  const keyLocation = new URL(`/${INDEXNOW_KEY_FILE}`, origin).href
  for (let i = 0; i < urls.length; i += 10_000) {
    const response = await fetchImpl(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host, key, keyLocation, urlList: urls.slice(i, i + 10_000) }),
      redirect: 'error', signal: AbortSignal.timeout(25_000),
    })
    if (response.status !== 200 && response.status !== 202) throw new Error(`IndexNow HTTP ${response.status}`)
  }
  return urls.length
}

async function main(env = process.env) {
  if (!isProductionPush(env)) {
    console.log('IndexNow 跳过：不是本站正式 main 推送。')
    return
  }
  try {
    const key = (await readFile(new URL(`../site/public/${INDEXNOW_KEY_FILE}`, import.meta.url), 'utf8')).trim()
    const count = await submitIndexNow({ siteUrl: SITE.url, sha: env.GITHUB_SHA, key })
    console.log(`IndexNow 已接收 ${count} 个地址；收录结果以搜索引擎为准。`)
  } catch (error) {
    // 网络错误可能包含请求正文，日志只打印本脚本的受控原因，不回显请求或公开校验值。
    const message = error instanceof Error ? error.message : ''
    const reason = /^(?:IndexNow HTTP \d{3}|IndexNow 公开校验文件格式错误|等待正式部署超时：提交标记、sitemap 或验证文件未就绪|正式 sitemap (?:不是 urlset|无可提交地址))$/.test(message)
      ? message : '读取正式构建产物或推送时发生错误'
    console.warn(`⚠ IndexNow 未提交完成：${reason}。不影响正式部署，下一次部署将重试。`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main()
