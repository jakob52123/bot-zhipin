import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import YAML from 'yaml'
import { INDEXNOW_KEY_FILE, isProductionPush, sitemapUrls, submitIndexNow } from '../../scripts/indexnow.mjs'

const siteUrl = 'https://site.example.invalid'
const endpoint = 'https://index.example.invalid/indexnow'
const sha = 'f'.repeat(40)
const stale = 'e'.repeat(40)
const key = 'a'.repeat(32) // 合成测试值，不读取或打印实际公开校验值。
const entry = `${siteUrl}/bots/example`
const xml = (...urls) => `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((loc) => `<url><loc>${loc}</loc><lastmod>2026-12-02</lastmod></url>`).join('')}</urlset>`
const opts = { siteUrl, endpoint, sha, key, timeoutMs: 100, intervalMs: 10 }
const clock = () => {
  let t = 0
  return { now: () => t, sleep: async (ms) => { t += ms } }
}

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

function fake({ markers = [sha], file = key, urls = [entry], response = 202 } = {}) {
  let index = 0
  return vi.fn(async (target, { method } = {}) => {
    const url = new URL(target)
    if (method === 'POST') return new Response(null, { status: response })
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

it('遇到协议非成功状态报错给只记日志的入口；批量按协议至多一万条', async () => {
  await expect(submitIndexNow(opts, { fetchImpl: fake({ response: 429 }), ...clock() })).rejects.toThrow('IndexNow HTTP 429')
  const fetchImpl = fake({ urls: Array.from({ length: 10_001 }, (_, i) => `${siteUrl}/bots/item-${i}`), response: 200 })
  expect(await submitIndexNow(opts, { fetchImpl, ...clock() })).toBe(10_001)
  expect(fetchImpl.mock.calls.filter(([_, cfg]) => cfg.method === 'POST').map(([_, cfg]) => JSON.parse(cfg.body).urlList.length)).toEqual([10_000, 1])
})
