import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import YAML from 'yaml'
import { INDEXNOW_KEY_FILE, PER_REQUEST_MS, TIME_BUDGET_MS, isProductionPush, sitemapUrls, submitIndexNow } from '../../scripts/indexnow.mjs'

const siteUrl = 'https://site.example.invalid'
const endpoint = 'https://index.example.invalid/indexnow'
const sha = 'f'.repeat(40)
const stale = 'e'.repeat(40)
const key = 'a'.repeat(32) // 合成测试值，不读取或打印实际公开校验值。
const entry = `${siteUrl}/bots/example`
const xml = (...urls) => `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((loc) => `<url><loc>${loc}</loc><lastmod>2026-12-02</lastmod></url>`).join('')}</urlset>`
const opts = { siteUrl, endpoint, sha, key, deployBudgetMs: 100, timeBudgetMs: 400_000, intervalMs: 10 }
const clock = () => {
  let t = 0
  return { now: () => t, sleep: async (ms) => { t += ms } }
}
// 可以在外面读、也可以被并发请求按「开始时刻 + 时限」推进的假时钟。
const sharedClock = () => {
  const state = { t: 0 }
  return { state, now: () => state.t, sleep: async (ms) => { state.t += ms } }
}
// 把 AbortSignal.timeout 的毫秒数记下来，假端点据此把时钟推到自己被址断的时刻。
const spyTimeouts = () => {
  const timeouts = []
  const spy = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => { timeouts.push(ms); return AbortSignal.abort() })
  return { timeouts, spy }
}

it('脚本总预算给工作流 15 分钟留出作业准备与警告输出的余量', () => {
  expect(TIME_BUDGET_MS).toBe(900_000 - 60_000)
  expect(PER_REQUEST_MS).toBe(25_000)
})

it('只有本站 main push 能触发，workflow 无 PR 或手动入口、没有写权限，失败不阻断', () => {
  const vars = { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main', GITHUB_REPOSITORY: 'jakob52123/bot-zhipin', GITHUB_SHA: sha }
  expect(isProductionPush(vars)).toBe(true)
  for (const patch of [
    { GITHUB_ACTIONS: 'false' }, { GITHUB_EVENT_NAME: 'pull_request' }, { GITHUB_REF: 'refs/heads/preview' },
    { GITHUB_REPOSITORY: 'other/bot-zhipin' }, { GITHUB_SHA: 'main' },
  ]) expect(isProductionPush({ ...vars, ...patch })).toBe(false)
  const yml = YAML.parse(readFileSync(new URL('../../.github/workflows/indexnow.yml', import.meta.url), 'utf8'))
  expect(yml.on).toEqual({ push: { branches: ['main'] } })
  expect(yml.permissions).toEqual({ contents: 'read' })
  expect(yml.jobs.indexnow.if).toBe("github.repository == 'jakob52123/bot-zhipin'")
  expect(yml.jobs.indexnow.steps.at(-1)).toMatchObject({ 'continue-on-error': true, run: 'node scripts/indexnow.mjs' })
})

it('只交同站、去重的规范地址，不收伪装 HTML 或误生的 public/ 页', () => {
  expect(sitemapUrls(xml(`${siteUrl}/`, entry, entry, 'https://other.invalid/', `${siteUrl}/public/test`, `${siteUrl}/x?q=1&amp;v=2`), siteUrl)).toEqual([`${siteUrl}/`, entry])
  expect(() => sitemapUrls(`<div><loc>${entry}</loc></div>`, siteUrl)).toThrow(/不是 urlset/)
  expect(() => sitemapUrls(xml('https://other.invalid/'), siteUrl)).toThrow(/无可提交/)
})

function fake({ markers = [sha], file = key, urls = [entry], response = 202, pushes = [{ status: response }] } = {}) {
  let index = 0
  let pushed = 0
  return vi.fn(async (target, { method } = {}) => {
    const url = new URL(target)
    if (method === 'POST') {
      const step = pushes[Math.min(pushed++, pushes.length - 1)]
      if (step.status === 0) throw new TypeError('fetch failed')
      return new Response(step.body ?? null, { status: step.status })
    }
    expect(url.origin).toBe(siteUrl)
    expect(url.searchParams.has('_indexnow')).toBe(true)
    if (url.pathname === '/api-data/build.json') return Response.json({ commit: markers[Math.min(index++, markers.length - 1)] })
    if (url.pathname === '/sitemap.xml') return new Response(xml(...urls))
    if (url.pathname === `/${INDEXNOW_KEY_FILE}`) return new Response(file)
    throw new Error('unexpected URL')
  })
}

it('旧部署和中途切版都不推；正式提交、验证文件和 sitemap 齐了才向假地址 POST', async () => {
  const fetchImpl = fake({ markers: [stale, sha, stale, sha, sha] })
  expect(await submitIndexNow(opts, { fetchImpl, ...clock() })).toBe(1)
  const pushes = fetchImpl.mock.calls.filter(([_, cfg]) => cfg.method === 'POST')
  expect(pushes).toHaveLength(1)
  const [[url, config]] = pushes
  expect(url).toBe(endpoint)
  expect(JSON.parse(config.body)).toEqual({ host: 'site.example.invalid', key, keyLocation: `${siteUrl}/${INDEXNOW_KEY_FILE}`, urlList: [entry] })
  expect(config.redirect).toBe('error')
})

it.each([{ markers: [stale] }, { file: 'old-key' }])('部署标记或校验文件不对超时，不发 POST', async (pending) => {
  const fetchImpl = fake(pending)
  await expect(submitIndexNow(opts, { fetchImpl, ...clock() })).rejects.toThrow(/等待正式部署超时/)
  expect(fetchImpl.mock.calls.some(([_, cfg]) => cfg.method === 'POST')).toBe(false)
})

const ep = (name) => `https://${name}.example.invalid/indexnow`
const posts = (fetchImpl) => fetchImpl.mock.calls.filter(([, cfg]) => cfg.method === 'POST')
const capture = () => { const lines = []; return { lines, logger: { log: (line) => lines.push(String(line)) } } }

it('首家端点即收，日志写明是哪家；请求头显式带 UA、Content-Type 不变', async () => {
  const [a, b] = [ep('primary'), ep('fallback')]
  const fetchImpl = fake({ pushes: [{ status: 200 }] })
  const { lines, logger } = capture()
  expect(await submitIndexNow({ ...opts, endpoint: undefined, endpoints: [a, b] }, { fetchImpl, logger, ...clock() })).toBe(1)
  expect(posts(fetchImpl).map(([url]) => url)).toEqual([a])
  const [, config] = posts(fetchImpl)[0]
  expect(config.headers['User-Agent']).toMatch(/^bot-zhipin-indexnow\/1 \(\+https:\/\/bot\.jiachengbo\.com\)$/)
  expect(config.headers['Content-Type']).toBe('application/json; charset=utf-8')
  expect(lines.some((line) => line.includes(a) && line.includes('接收'))).toBe(true)
  expect(lines.some((line) => line.includes('→ 200') && line.includes('User-Agent'))).toBe(true)
})

it('首家 403 隔一会儿重试，第三次通过就不再换家', async () => {
  const [a, b] = [ep('primary'), ep('fallback')]
  const fetchImpl = fake({ pushes: [{ status: 403, body: 'Forbidden: key not valid' }, { status: 403 }, { status: 200 }] })
  const { lines, logger } = capture()
  expect(await submitIndexNow({ ...opts, endpoint: undefined, endpoints: [a, b] }, { fetchImpl, logger, ...clock() })).toBe(1)
  expect(posts(fetchImpl).map(([url]) => url)).toEqual([a, a, a])
  expect(lines.filter((line) => line.includes('30 秒后重试'))).toHaveLength(2)
  expect(lines.some((line) => line.includes('Forbidden: key not valid'))).toBe(true)
})

it('首家全 403 换下一家，任一家 200 即成功', async () => {
  const [a, b, c] = [ep('primary'), ep('bing'), ep('yandex')]
  const fetchImpl = fake({ pushes: [{ status: 403 }, { status: 403 }, { status: 403 }, { status: 200 }] })
  const { lines, logger } = capture()
  expect(await submitIndexNow({ ...opts, endpoint: undefined, endpoints: [a, b, c] }, { fetchImpl, logger, ...clock() })).toBe(1)
  expect(posts(fetchImpl).map(([url]) => url)).toEqual([a, a, a, b])
  expect(lines.some((line) => line.includes(b) && line.includes('接收'))).toBe(true)
})

it('网络错误和 5xx 也重试，202 算成功', async () => {
  const [a, b] = [ep('primary'), ep('bing')]
  const fetchImpl = fake({ pushes: [{ status: 0 }, { status: 503 }, { status: 202 }] })
  const { lines, logger } = capture()
  expect(await submitIndexNow({ ...opts, endpoint: undefined, endpoints: [a, b] }, { fetchImpl, logger, ...clock() })).toBe(1)
  expect(posts(fetchImpl).map(([url]) => url)).toEqual([a, a, a])
  expect(lines.some((line) => line.includes('网络错误（TypeError）'))).toBe(true)
})

it('不可重试的状态（如 400）直接换下一家，不在同一家空耗', async () => {
  const [a, b] = [ep('primary'), ep('bing')]
  const fetchImpl = fake({ pushes: [{ status: 400 }, { status: 202 }] })
  const { logger } = capture()
  expect(await submitIndexNow({ ...opts, endpoint: undefined, endpoints: [a, b] }, { fetchImpl, logger, ...clock() })).toBe(1)
  expect(posts(fetchImpl).map(([url]) => url)).toEqual([a, b])
})

it('三家都失败才抛错，日志里三家都有', async () => {
  const [a, b, c] = [ep('primary'), ep('bing'), ep('yandex')]
  const fetchImpl = fake({ pushes: [{ status: 403 }] })
  const { lines, logger } = capture()
  await expect(submitIndexNow({ ...opts, endpoint: undefined, endpoints: [a, b, c] }, { fetchImpl, logger, ...clock() })).rejects.toThrow(`IndexNow HTTP 403：${c}`)
  expect(posts(fetchImpl).map(([url]) => url)).toEqual([a, a, a, b, b, b, c, c, c])
  for (const url of [a, b, c]) expect(lines.some((line) => line.includes(url))).toBe(true)
})

it('响应体只记前 500 字且去掉换行', async () => {
  const fetchImpl = fake({ pushes: [{ status: 403, body: `${'x'.repeat(800)}\n\n第二行` }] })
  const { lines, logger } = capture()
  await expect(submitIndexNow({ ...opts, endpoint: undefined, endpoints: [ep('one')] }, { fetchImpl, logger, ...clock() })).rejects.toThrow('IndexNow HTTP 403')
  const logged = lines.find((line) => line.includes('响应：'))
  expect(logged).not.toMatch(/[\r\n]/)
  expect(logged.slice(logged.indexOf('响应：') + 3)).toBe('x'.repeat(500))
})

it('慢 GET 只能拖到部署截止点：请求时限按剩余时间缩短，不越过总预算', async () => {
  const { state, now, sleep } = sharedClock()
  const { timeouts, spy } = spyTimeouts()
  const fetchImpl = vi.fn(async (target) => {
    const started = state.t
    state.t = Math.max(state.t, started + timeouts.at(-1)) // 响应慢到被时限址断
    const url = new URL(target)
    if (url.pathname === '/api-data/build.json') return Response.json({ commit: sha })
    if (url.pathname === '/sitemap.xml') return new Response(xml(entry))
    if (url.pathname === `/${INDEXNOW_KEY_FILE}`) return new Response(key)
    throw new Error('unexpected URL')
  })
  try {
    await expect(submitIndexNow({ siteUrl, endpoint, sha, key, deployBudgetMs: 30_000, timeBudgetMs: 100_000, intervalMs: 10 },
      { fetchImpl, now, sleep, logger: capture().logger })).rejects.toThrow(/等待正式部署超时/)
    expect(state.t).toBeLessThanOrEqual(30_000)
    expect(timeouts.every((ms) => ms <= PER_REQUEST_MS)).toBe(true)
    expect(Math.min(...timeouts)).toBeLessThan(PER_REQUEST_MS)
    expect(fetchImpl.mock.calls.some(([, cfg]) => cfg.method === 'POST')).toBe(false)
  } finally { spy.mockRestore() }
})

it('慢 POST 用满总预算就报推送超时：重试间隔也按剩余时间缩，不拖过 15 分钟', async () => {
  const { state, now, sleep } = sharedClock()
  const { timeouts, spy } = spyTimeouts()
  const [a, b, c] = [ep('primary'), ep('bing'), ep('yandex')]
  const fetchImpl = vi.fn(async (target, { method } = {}) => {
    const started = state.t
    const url = new URL(target)
    if (method === 'POST') {
      state.t = Math.max(state.t, started + timeouts.at(-1))
      return new Response('slow', { status: 503 })
    }
    if (url.pathname === '/api-data/build.json') return Response.json({ commit: sha })
    if (url.pathname === '/sitemap.xml') return new Response(xml(entry))
    if (url.pathname === `/${INDEXNOW_KEY_FILE}`) return new Response(key)
    throw new Error('unexpected URL')
  })
  const { lines, logger } = capture()
  try {
    await expect(submitIndexNow({ siteUrl, sha, key, endpoints: [a, b, c], timeBudgetMs: 63_000, deployBudgetMs: 20_000, intervalMs: 10 },
      { fetchImpl, now, sleep, logger })).rejects.toThrow('IndexNow 推送超时（时间预算用尽）')
    expect(state.t).toBeLessThanOrEqual(63_000)
    expect(posts(fetchImpl).length).toBe(2) // 只剩 8 秒时第二次 POST 的时限被缩短，之后不再发
    expect(timeouts.at(-1)).toBe(8_000)
    expect(lines.some((line) => line.includes('30 秒后重试'))).toBe(true)
  } finally { spy.mockRestore() }
})

it('遇到协议非成功状态报错给只记日志的入口；批量按协议至多一万条', async () => {
  await expect(submitIndexNow(opts, { fetchImpl: fake({ response: 429 }), ...clock() })).rejects.toThrow('IndexNow HTTP 429')
  const fetchImpl = fake({ urls: Array.from({ length: 10_001 }, (_, i) => `${siteUrl}/bots/item-${i}`), response: 200 })
  expect(await submitIndexNow(opts, { fetchImpl, ...clock() })).toBe(10_001)
  expect(fetchImpl.mock.calls.filter(([_, cfg]) => cfg.method === 'POST').map(([_, cfg]) => JSON.parse(cfg.body).urlList.length)).toEqual([10_000, 1])
})
