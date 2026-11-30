// OpenBot 小队。
// 示例数据复制到临时目录再加料，单独构建一份网站：别的用例数到的队数、Bot 数、谁戴没戴都不变。
import { test as base, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { SITE, SQUAD_COPY } from '../../site/.vitepress/meta.mjs'

const squad = 'dev-team', five = 'dev-team-five', old = 'demo-squad'
const roles = ['dev-lead', 'dev-architect', 'dev-coder', 'dev-review', 'dev-front']
const bare = 'dev-review'
const names = { 'dev-lead': '示例总管', 'dev-architect': '示例架构师', 'dev-coder': '示例程序员', 'dev-review': '示例验收员', 'dev-front': '示例前端' }
const engines = ['示例模型 A', '示例模型 B', '示例模型 C', '示例模型 C', '示例模型 A']
const tryout = '做一个示例页面：能发、能看。'
// 戴墨镜的货架 Bot：一只画脸的，一只本来用位图的；demo-weekly-digest 不戴，留作对照。
const geometric = 'demo-external', raster = 'demo-prd-reviewer', plain = 'demo-weekly-digest'

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', txt: 'text/plain', md: 'text/markdown', xml: 'application/xml' }
/** 只读的静态服务：地址不带 .html（和线上一样），没有的是 404。vitepress preview 不认别的产物目录，所以自己起一个。 */
async function serve(dist) {
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
    for (const [file, status] of [[path, 200], [`${path}.html`, 200], [`${path}/index.html`, 200], ['/404.html', 404]]) {
      const at = join(dist, normalize(file))
      if (!at.startsWith(dist) || !statSync(at, { throwIfNoEntry: false })?.isFile()) continue
      response.writeHead(status, { 'content-type': `${TYPES[extname(at).slice(1)] ?? 'application/octet-stream'}; charset=utf-8` })
      response.end(await readFile(at))
      return
    }
    response.writeHead(404).end()
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((done) => { server.close(done); server.closeAllConnections() }) }
}
// 一个 worker 只构建一次。
const test = base.extend({
  site: [async ({}, use) => {
    const temp = await mkdtemp(join(tmpdir(), 'dev-team-'))
    const data = (path) => join(temp, 'data', path)
    for (const dir of ['bots', 'squads', 'curation']) await cp(`tests/fixtures/${dir}`, data(dir), { recursive: true })
    for (const slug of [squad, five]) await cp('tests/fixtures/dev-team', data(`squads/${slug}`), { recursive: true })
    const edit = async (path, change) => writeFile(data(path), change(await readFile(data(path), 'utf8')))
    for (const slug of [geometric, raster]) await edit(`bots/${slug}/bot.yaml`, (yaml) => `${yaml.trimEnd()}\nwear: 墨镜\n`)
    await edit(`squads/${five}/squad.yaml`, (yaml) => yaml
      .replace(`slug: ${squad}\n`, `slug: ${five}\n`).replace('示例·开发小队', '示例·全戴小队')
      .replace("color: '#9159fe'\n", "color: '#9159fe'\n    wear: 墨镜\n"))
    const env = { ...process.env, BOTS_DIR: data('bots'), PROMPTS_DIR: 'prompts', SKILLS_DIR: 'skills' }
    const dist = join(temp, 'dist')
    let server
    try {
      for (const args of [['scripts/validate.mjs'], ['scripts/sync-assets.mjs'], ['node_modules/vitepress/bin/vitepress.js', 'build', 'site', '--outDir', dist]]) execFileSync(process.execPath, args, { env, stdio: 'pipe' })
      server = await serve(dist)
      await use(server.url)
    } finally {
      await server?.close()
      await rm(temp, { recursive: true, force: true })
    }
  }, { scope: 'worker', timeout: 240_000 }],
  baseURL: async ({ site }, use) => use(site),
})

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
const card = (page, slug = squad) => page.locator(`[data-testid="squad-card"][data-slug="${slug}"]`)
const member = (page, role) => page.locator(`[data-testid="squad-member"][data-slug="${role}"]`)
const actor = (root, role) => root.locator(`.photo-member[data-slug="${role}"]`)
const shades = (root) => root.locator('[data-part="shades"]')
/** 剪贴板换成可读的假的；allow 为 false 时拒绝。 */
const clipboard = (page, allow = true) => page.addInitScript((ok) => {
  window.__copied = []
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { if (!ok) throw new Error('模拟拒绝'); window.__copied.push(text) } } })
}, allow)
const copied = (page) => page.evaluate(() => window.__copied)

test.beforeEach(async ({ page, context }) => {
  await context.route('https://x.ai/**', (route) => route.fulfill({ contentType: 'text/html', body: '<p>模拟导入页面</p>' }))
  await page.route('**/api/stats', (route) => route.fulfill({ json: { ok: true, heat: {}, byKind: {}, squads: {} } }))
  await page.route('**/api/click', (route) => route.fulfill({ json: { ok: true, counted: true, heat: 0 } }))
  await page.route('**/api/events', (route) => route.fulfill({ status: 204 }))
  await page.route('**/api/avatar/**', (route) => route.fulfill({ path: 'site/public/apple-touch-icon.png', contentType: 'image/png' }))
})

test.describe('T04 小队页、复制和入口', () => {
  test('首页卡：平台、队形、人数、名单；点进小队页', async ({ page }) => {
    await page.goto('/')
    const item = card(page)
    await expect(item.getByTestId('squad-card-platform')).toHaveText('OpenBot')
    await expect(item.getByTestId('squad-card-formation')).toHaveText('带队')
    await expect(item.getByTestId('squad-card-count')).toHaveText('5 个 Bot')
    await expect(item.locator('h3')).toHaveText('示例·开发小队')
    await expect(item.getByTestId('squad-card-roster')).toHaveText('队长 示例总管 · 专员 4 个')
    await expect(item.locator('.photo-member')).toHaveCount(5)
    await expect(card(page, old).getByTestId('squad-card-platform')).toHaveCount(0)
    await item.locator('a').click()
    await expect(page).toHaveURL(/\/squads\/dev-team$/)
    await expect(page.locator('h1')).toHaveText('示例·开发小队')
  })

  test('作者页和搜索（点选、回车）进同一页；搜队名、成员、OpenBot 都找得到', async ({ page }) => {
    await page.goto('/authors/example-team')
    await card(page).locator('a').click()
    await expect(page).toHaveURL(/\/squads\/dev-team$/)
    await expect(page.getByTestId('squad-author')).toHaveAttribute('href', '/authors/example-team')

    const hit = page.locator(`[data-testid="search-squad"][data-slug="${squad}"]`)
    const search = async (query) => {
      await page.goto('/')
      await page.getByTestId('search-trigger').click()
      await page.getByTestId('search-input').fill(query)
      await expect(hit).toHaveCount(1)
    }
    for (const query of ['OpenBot', '示例架构师', '开发小队']) await search(query)
    await expect(hit.locator('.squad-still')).toHaveCount(3)
    await hit.click()
    await expect(page).toHaveURL(/\/squads\/dev-team$/)
    await search('开发小队')
    await expect(hit).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/squads\/dev-team$/)
  })

  test('小队页：标签、模型逐行对上、没有导入和假入口；名字和岗位一样只写一遍；步骤只有两条消息', async ({ page }) => {
    const errors = []
    page.on('console', (message) => { if (message.type() === 'error' || /hydration/i.test(message.text())) errors.push(message.text()) })
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/squads/${squad}`)
    const detail = page.getByTestId('squad-detail')
    await expect(page.getByTestId('squad-platform')).toHaveText('OpenBot')
    await expect(page.getByTestId('squad-origin')).toContainText('原作者成套')
    await expect(detail.locator('.bz-btn.primary')).toHaveCount(1)
    await expect(page.getByTestId('squad-copy')).toHaveText(SQUAD_COPY.copyKickoff)
    await expect(page.locator('[data-testid="squad-start"], [data-testid="member-import"], [data-testid="setup-import"], [data-testid="member-link"], [data-testid="member-check"], [data-testid="setup-progress"]')).toHaveCount(0)
    // 没有 # 假链接，也没有模板链接。
    expect(await detail.locator('a').evaluateAll((links) => links.map((a) => a.getAttribute('href')).filter((href) => !href || href.startsWith('#') || href.includes('x.ai')))).toEqual([])
    await expect(page.locator('.roster-name')).toHaveText(roles.map((role) => names[role]))
    await expect(page.getByTestId('member-engine')).toHaveText(engines)
    // 岗位和名字不同的（队长）保留，一样的不重复。
    await expect(page.getByTestId('member-title')).toHaveText(['队长'])
    await expect(member(page, 'dev-lead').getByTestId('member-title')).toHaveClass(/solid/)
    await page.setViewportSize({ width: 1280, height: 900 })
    await expect(page.locator('.flow-node.member .flow-caption')).toHaveText(['示例总管队长', ...roles.slice(1).map((role) => names[role])])
    // 模型在每一行的右边。
    for (const role of roles) {
      const [row, engine, does] = await Promise.all([member(page, role), member(page, role).getByTestId('member-engine'), member(page, role).getByTestId('member-does')].map((item) => item.boundingBox()))
      expect(engine.x).toBeGreaterThan(does.x)
      expect(row.x + row.width - engine.x - engine.width).toBeLessThan(24)
    }
    const steps = page.locator('.setup-step')
    expect(await steps.evaluateAll((nodes) => nodes.map((node) => node.dataset.step))).toEqual(['kickoff', 'tryout'])
    await expect(steps.locator('.step-no')).toHaveText(['1', '2'])
    await expect(page.getByTestId('squad-kickoff').locator('.message-to')).toHaveText('OpenBot')
    await expect(page.getByTestId('squad-tryout').locator('.message-to')).toContainText('示例总管')
    await expect(page.getByTestId('squad-tryout').locator('.message-text')).toHaveText(tryout)
    const text = await page.getByTestId('squad-kickoff').locator('.message-text').textContent()
    for (const [i, role] of roles.entries()) expect(text).toContain(`${names[role]}｜${engines[i]}｜${role} ${names[role]}｜${SITE.url}/squad-skills/${squad}/${role}/SKILL.md`)
    await expect(page.getByTestId('squad-prereq').locator('h3')).toHaveText(SQUAD_COPY.prerequisitesOpenbot)
    expect(errors).toEqual([])
  })

  test('两处复制的是同一段；「已复制」可见也播报；第二条是发给队长的；连着点照样对', async ({ page }) => {
    await clipboard(page)
    await page.goto(`/squads/${squad}`)
    const head = page.getByTestId('squad-copy'), step = page.getByTestId('copy-kickoff'), status = page.locator('.bz-sr-only[role="status"], [aria-live="polite"]').first()
    const text = await page.getByTestId('squad-kickoff').locator('.message-text').textContent()
    await head.click()
    for (const button of [head, step]) {
      await expect(button).toHaveText(SQUAD_COPY.copied)
      await expect(button.locator('svg')).toHaveAttribute('data-icon', 'check')
    }
    await expect(status).toHaveText(SQUAD_COPY.copied)
    await head.click()
    await step.click()
    expect(await copied(page)).toEqual([text, text, text])
    await expect(head).toHaveText(SQUAD_COPY.copyKickoff, { timeout: 5000 })
    await page.getByTestId('copy-tryout').click()
    expect((await copied(page)).at(-1)).toBe(tryout)
    await expect(head).toHaveText(SQUAD_COPY.copyKickoff)
  })

  test('剪贴板被拒：不报成功，选中正文并带到眼前，读屏说清楚', async ({ page }) => {
    await clipboard(page, false)
    await page.goto(`/squads/${squad}`)
    const text = await page.getByTestId('squad-kickoff').locator('.message-text').textContent()
    await page.getByTestId('squad-copy').click()
    await expect.poll(() => page.evaluate(() => String(getSelection()).trim())).toBe(text.trim())
    await expect(page.getByTestId('squad-kickoff').locator('.message-text')).toBeInViewport()
    await expect(page.locator('.bz-sr-only[role="status"], [aria-live="polite"]').first()).toHaveText(SQUAD_COPY.copyFailed)
    await expect(page.getByTestId('squad-copy')).toHaveText(SQUAD_COPY.copyKickoff)
    await expect(page.getByTestId('copy-kickoff')).toHaveText(SQUAD_COPY.copy)
  })

  test('Grok 小队照旧：导入链接、勾选、进度、步骤都在', async ({ page }) => {
    await page.goto(`/squads/${old}`)
    await expect(page.getByTestId('squad-platform')).toHaveCount(0)
    await expect(page.getByTestId('squad-copy')).toHaveCount(0)
    await expect(page.getByTestId('squad-start')).toHaveText(SQUAD_COPY.start)
    for (const slug of [raster, plain, geometric]) await expect(member(page, slug).getByTestId('member-import')).toHaveAttribute('href', `https://x.ai/bot/${slug}-000`)
    await page.locator(`[data-testid="setup-member"][data-slug="${plain}"]`).getByTestId('member-check').click()
    await expect(page.getByTestId('setup-progress')).toHaveText('已导入 1 / 3')
    expect(await page.locator('.setup-step').evaluateAll((nodes) => nodes.map((node) => node.dataset.step))).toEqual(['import', 'setup', 'setup', 'kickoff', 'tryout'])
    await expect(page.getByTestId('squad-prereq').locator('h3')).toHaveText(SQUAD_COPY.prerequisites)
  })

  for (const width of [1280, 390]) for (const theme of ['light', 'dark']) {
    test(`${width} ${theme}：首页、小队页、作者页不横向滚动，主按钮的「已复制」看得清`, async ({ page }) => {
      await clipboard(page)
      await page.addInitScript((value) => localStorage.setItem('vitepress-theme-appearance', value), theme)
      await page.setViewportSize({ width, height: 844 })
      for (const path of ['/', '/authors/example-team', `/squads/${squad}`]) {
        await page.goto(path)
        await page.locator('.shelf-page').first().waitFor()
        expect(await overflow(page), path).toBeLessThanOrEqual(0)
      }
      const head = page.getByTestId('squad-copy')
      expect((await head.boundingBox()).height).toBeGreaterThanOrEqual(44)
      await head.click()
      await expect(head).toHaveText(SQUAD_COPY.copied)
      await page.mouse.move(2, 2)
      await page.waitForTimeout(300)
      const contrast = await head.evaluate((el) => {
        const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
        const light = (value) => {
          pen.clearRect(0, 0, 1, 1); pen.fillStyle = value; pen.fillRect(0, 0, 1, 1)
          const [r, g, b] = [...pen.getImageData(0, 0, 1, 1).data].map((v) => { const s = v / 255; return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4 })
          return .2126 * r + .7152 * g + .0722 * b
        }
        const style = getComputedStyle(el), [x, y] = [light(style.color), light(style.backgroundColor)]
        return (Math.max(x, y) + .05) / (Math.min(x, y) + .05)
      })
      expect(contrast).toBeGreaterThanOrEqual(4.5)
    })
  }
})
