// 由 GitHub Actions 在正式 main 推送之后运行；不在 build 或 PR 预览里联网。
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { SITE } from '../site/.vitepress/meta.mjs'

export const INDEXNOW_KEY_FILE = 'bot-zhipin-indexnow.txt'
// 三家都收同一份 IndexNow 协议请求，按顺序作退路；任一家回 200/202 就算已通知。
export const INDEXNOW_ENDPOINTS = [
  'https://api.indexnow.org/indexnow',
  'https://www.bing.com/indexnow',
  'https://yandex.com/indexnow',
]
// 显式声明自己是谁，不靠运行环境的默认 UA：端点侧和日志里都能直接认出是本站在推，
// 也免得不同运行环境默认 UA 不一。没有证据表明哪个默认 UA 被端点拒过。
export const INDEXNOW_USER_AGENT = 'bot-zhipin-indexnow/1 (+https://bot.jiachengbo.com)'
const MAX_BODY_LOG = 500
const RETRY_STATUS = new Set([403, 422, 429])
// 单次请求最长等多久；实际时限还要看离阶段截止点还剩多少，只会更短。
export const PER_REQUEST_MS = 25_000
// 脚本自己用的总时间预算，部署等待、每次 GET/POST、重试间隔都收在这一个截止时间之内。
// 工作流 timeout-minutes 是 15 分钟（900 秒），留 60 秒给作业准备（checkout、setup-node）
// 和最后那行警告的输出，所以脚本最多只用 840 秒。
export const TIME_BUDGET_MS = 840_000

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

export async function submitIndexNow({ siteUrl, sha, key, endpoint, endpoints = endpoint ? [endpoint] : INDEXNOW_ENDPOINTS,
  timeBudgetMs = TIME_BUDGET_MS, deployBudgetMs = 420_000, perRequestMs = PER_REQUEST_MS,
  intervalMs = 15_000, retryDelayMs = 30_000, maxRetries = 2 }, { fetchImpl = fetch, now = Date.now,
  sleep = (ms) => new Promise((resolveDelay) => setTimeout(resolveDelay, ms)), logger = console } = {}) {
  if (!/^[a-f\d]{32}$/.test(key)) throw new Error('IndexNow 公开校验文件格式错误')
  const origin = new URL(siteUrl).origin
  const startedAt = now()
  // 一个总的截止时间，部署等待和推送共用；部署阶段另有自己的上限，也受总预算约束。
  const deadline = startedAt + timeBudgetMs
  const deployDeadline = Math.min(startedAt + deployBudgetMs, deadline)
  const left = (until) => until - now()
  // 请求时限取「单次上限」与「离该阶段截止点还剩多少」的小值，慢响应最多拖到截止点为止。
  const call = async (input, init, until) => {
    const remaining = left(until)
    if (remaining <= 0) return { skipped: true }
    const timeout = Math.max(1, Math.min(perRequestMs, Math.floor(remaining)))
    try {
      return { response: await fetchImpl(input, { ...init, signal: AbortSignal.timeout(timeout) }) }
    } catch (error) {
      return { error }
    }
  }
  const cacheBust = (path) => {
    const url = new URL(path, origin)
    url.searchParams.set('_indexnow', randomUUID())
    return url
  }
  const getOptions = { cache: 'no-store', redirect: 'error' }
  const deployedCommit = async (until) => {
    const { response } = await call(cacheBust('/api-data/build.json'), getOptions, until)
    if (response?.status !== 200) return undefined
    try { return (await response.json())?.commit } catch { return undefined }
  }
  let urls
  while (left(deployDeadline) > 0) {
    if (await deployedCommit(deployDeadline) === sha) {
      const [map, verification] = await Promise.all([
        call(cacheBust('/sitemap.xml'), getOptions, deployDeadline),
        call(cacheBust(`/${INDEXNOW_KEY_FILE}`), getOptions, deployDeadline),
      ])
      if (map.response?.status === 200 && verification.response?.status === 200 &&
        (await verification.response.text().catch(() => '')).trim() === key) {
        urls = sitemapUrls(await map.response.text(), origin)
        // 如果抓 sitemap 时刚好切了部署，这份地址不归当前作业提交。
        if (await deployedCommit(deployDeadline) === sha) break
      }
      urls = undefined
    }
    const remaining = left(deployDeadline)
    if (remaining > 0) await sleep(Math.min(remaining, intervalMs))
  }
  if (!urls) throw new Error('等待正式部署超时：提交标记、sitemap 或验证文件未就绪')

  // 每次 POST 都记端点、状态、响应体前 500 字和请求头里的 UA，事后能看出是哪家、为什么拒。
  const post = async (url, body) => {
    const { response, error, skipped } = await call(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'User-Agent': INDEXNOW_USER_AGENT },
      body, redirect: 'error',
    }, deadline)
    if (skipped) return { skipped: true }
    if (error) {
      // 网络错误只留错误类型，免把请求体带进日志。
      return { status: 0, name: error instanceof Error ? error.name : 'Error', detail: '' }
    }
    let detail = ''
    try { detail = await response.text() } catch { /* 没有正文也不影响按状态判断。 */ }
    return { status: response.status, name: '', detail: detail.replace(/\s+/g, ' ').trim().slice(0, MAX_BODY_LOG) }
  }

  const host = new URL(origin).hostname
  const keyLocation = new URL(`/${INDEXNOW_KEY_FILE}`, origin).href
  const targets = endpoints.map((value) => new URL(value).href)
  let preferred = 0
  let submitted = 0
  for (let i = 0; i < urls.length; i += 10_000) {
    const batch = urls.slice(i, i + 10_000)
    const body = JSON.stringify({ host, key, keyLocation, urlList: batch })
    const label = urls.length > 10_000 ? `第 ${i / 10_000 + 1} 批 ${batch.length} 个地址` : `${batch.length} 个地址`
    let failure = 'IndexNow 推送超时（时间预算用尽）'
    let delivered = false
    for (let step = 0; step < targets.length && !delivered; step += 1) {
      const picked = (preferred + step) % targets.length
      const url = targets[picked]
      for (let attempt = 1; attempt <= maxRetries + 1; attempt += 1) {
        if (left(deadline) <= 0) break
        const { status, name, detail, skipped } = await post(url, body)
        if (skipped) break
        logger.log(`IndexNow POST ${url} → ${status || `网络错误（${name}）`}；User-Agent: ${INDEXNOW_USER_AGENT}；响应：${detail || '（空）'}`)
        if (status === 200 || status === 202) {
          preferred = picked
          delivered = true
          logger.log(`IndexNow 已由 ${url} 接收：${label}。`)
          break
        }
        failure = status ? `IndexNow HTTP ${status}：${url}` : `IndexNow 网络错误：${url}`
        const retryable = status === 0 || RETRY_STATUS.has(status) || status >= 500
        if (!retryable || attempt > maxRetries) break
        // 重试间隔也从同一个截止时间出，剩多少等多少，不硬等满 30 秒。
        const pause = Math.min(retryDelayMs, left(deadline))
        if (pause <= 0) break
        logger.log(`IndexNow ${url} 未成功（${status ? `HTTP ${status}` : '网络错误'}），${pause % 1000 ? (pause / 1000).toFixed(1) : pause / 1000} 秒后重试（第 ${attempt} 次）。`)
        await sleep(pause)
      }
    }
    // 时间用尽导致的未送达要报成超时，别把最后一个 HTTP 状态当原因。
    if (!delivered) throw new Error(left(deadline) <= 0 ? 'IndexNow 推送超时（时间预算用尽）' : failure)
    submitted += batch.length
    if (left(deadline) <= 0 && i + 10_000 < urls.length) throw new Error('IndexNow 推送超时（时间预算用尽）')
  }
  return submitted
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
    const reason = /^(?:IndexNow HTTP \d{3}：https?:\/\/\S+|IndexNow 网络错误：https?:\/\/\S+|IndexNow 推送超时（时间预算用尽）|IndexNow 公开校验文件格式错误|等待正式部署超时：提交标记、sitemap 或验证文件未就绪|正式 sitemap (?:不是 urlset|无可提交地址))$/.test(message)
      ? message : '读取正式构建产物或推送时发生错误'
    console.warn(`⚠ IndexNow 未提交完成：${reason}。不影响正式部署，下一次部署将重试。`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main()
