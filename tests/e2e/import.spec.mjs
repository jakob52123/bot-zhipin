import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { installPrompt, trialPrompt } from '../../site/.vitepress/meta.mjs'

const reviewer = 'demo-prd-reviewer'
const liveFeatured = 'demo-external'
const unavailable = 'demo-unavailable'
const trial = '帮我评审这份 PRD：（贴正文或文档链接）'
const reviewerPrompt = installPrompt(reviewer, 'Grok Bot', { skills: [{}, {}], hasRoutines: true })
const unavailablePrompt = installPrompt(unavailable, 'Grok Bot', { skills: [{}], hasRoutines: false })
const card = (page, slug) => page.locator(`[data-testid="bot-card"][data-slug="${slug}"]`)
const featured = (page, slug) => page.locator(`[data-testid="featured-card"][data-slug="${slug}"]`)

// 等页面脚本接管再点：机器忙时，抢在前面点的只是一个普通链接。
async function open(page, url) {
  await page.goto(url)
  await page.waitForFunction(() => document.querySelector('#app')?.__vue_app__)
}

async function mockImport(page) {
  await page.addInitScript(() => {
    const append = Element.prototype.append
    Element.prototype.append = function (...nodes) {
      for (const node of nodes) {
        if (node instanceof HTMLIFrameElement && String(node.src).startsWith('grokbot:')) {
          node.dataset.launch = node.src
          node.src = 'about:blank'
        }
      }
      return append.apply(this, nodes)
    }
  })
}

test.beforeEach(async ({ context, page, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL })
  await context.route('https://x.ai/**', (route) => route.fulfill({ contentType: 'text/html', body: '<p>模拟导入页面</p>' }))
  await page.route('**/api/stats', (route) => route.fulfill({ json: { ok: true, heat: {}, byKind: {} } }))
  await page.route('**/api/click', (route) => route.fulfill({ json: { ok: true, counted: true, heat: 1 } }))
  await mockImport(page)
})

test('主推卡导入和列表卡走同一套：复制试跑句并唤起 App', async ({ page }) => {
  await open(page, '/')
  const list = card(page, reviewer).getByTestId('btn-import')
  await list.click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(trial)
  await expect(page.locator('body > iframe[data-launch^="grokbot://app/v1/bot-template?id="]')).toHaveCount(1)
  await expect(list).toHaveAttribute('href', 'https://x.ai/bot/demo-prd-reviewer-000')

  await open(page, '/')
  const lead = featured(page, reviewer).getByTestId('featured-import')
  await expect(lead).toHaveAttribute('href', 'https://x.ai/bot/demo-prd-reviewer-000')
  await expect(featured(page, reviewer).getByTestId('btn-prompt')).toHaveCount(0)
  await lead.click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(trial)
  await expect(page.locator('body > iframe[data-launch^="grokbot://app/v1/bot-template?id="]')).toHaveCount(1)
  // 评审员用自定义头像图片，没有活体；主推动画看外部收录那只画脸的。
  await featured(page, liveFeatured).getByTestId('featured-import').click()
  await expect(featured(page, liveFeatured).getByTestId('live-bot')).toHaveAttribute('data-state', 'comet')
})

test('按住修饰键点导入，主推卡和列表卡都打开模板页', async ({ page, context }) => {
  await open(page, '/')
  for (const button of [card(page, reviewer).getByTestId('btn-import'), featured(page, reviewer).getByTestId('featured-import')]) {
    const popup = context.waitForEvent('page')
    await button.click({ modifiers: ['Meta'] })
    await expect(await popup).toHaveURL(/^https:\/\/x\.ai\/bot\/demo-prd-reviewer-000/)
    await (await popup).close()
  }
})

test('详情页复制的安装提示词带上真实存在的技能和日程', async ({ page }) => {
  await open(page, `/bots/${reviewer}`)
  await page.getByTestId('btn-prompt').click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(reviewerPrompt)
})

const squad = 'demo-squad'
const weekly = 'demo-weekly-digest'
const member = (page, slug) => page.locator(`[data-testid="squad-member"][data-slug="${slug}"]`)
const setup = (page, slug) => page.locator(`[data-testid="setup-member"][data-slug="${slug}"]`)

test('小队页两处导入和列表卡走同一套：复制试跑句并唤起 App，复制成功后显示已复制', async ({ page }) => {
  await open(page, `/squads/${squad}`)
  await expect(page.getByTestId('btn-prompt')).toHaveCount(0)
  const lineup = member(page, reviewer).getByTestId('member-import')
  await expect(lineup).toHaveClass(/sm/)
  await lineup.click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(trial)
  await expect(page.locator('body > iframe[data-launch^="grokbot://app/v1/bot-template?id="]')).toHaveCount(1)
  await expect(lineup).toContainText('已复制')
  await expect(page.getByTestId('squad-stage').locator(`.photo-member[data-slug="${reviewer}"]`)).toBeVisible()

  await open(page, `/squads/${squad}`)
  const step = setup(page, reviewer).getByTestId('setup-import')
  await expect(step).toHaveClass(/ghost/)
  await expect(step).toHaveClass(/sm/)
  await step.click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(trial)
  await expect(page.locator('body > iframe[data-launch^="grokbot://app/v1/bot-template?id="]')).toHaveCount(1)
  await expect(step).toContainText('已复制')
})

test('小队页没唤起时给出下载入口，且不记已打开', async ({ page }) => {
  await open(page, `/squads/${squad}`)
  await member(page, weekly).getByTestId('member-import').click()
  await expect(member(page, weekly).getByTestId('get-app')).toContainText('下载 Grok Bot', { timeout: 5000 })
  await expect(setup(page, weekly)).not.toHaveClass(/is-opened/)
  await expect(page.getByTestId('setup-progress')).toHaveText('必选已导入 0 / 2 · 可选 0 / 1')
})

test('按住修饰键点小队导入，打开模板页并当场记已打开', async ({ page, context }) => {
  await open(page, `/squads/${squad}`)
  for (const button of [member(page, reviewer).getByTestId('member-import'), setup(page, weekly).getByTestId('setup-import')]) {
    const popup = context.waitForEvent('page')
    await button.click({ modifiers: ['Meta'] })
    await expect(await popup).toHaveURL(/^https:\/\/x\.ai\/bot\//)
    await (await popup).close()
  }
  await expect(setup(page, reviewer)).toHaveClass(/is-opened/)
  await expect(setup(page, weekly)).toHaveClass(/is-opened/)
})

test('手机上小队导入打开模板页', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL })
  await context.route('https://x.ai/**', (route) => route.fulfill({ contentType: 'text/html', body: '<p>模拟导入页面</p>' }))
  const page = await context.newPage()
  await page.route('**/api/stats', (route) => route.fulfill({ json: { ok: true, heat: {}, byKind: {} } }))
  await page.route('**/api/click', (route) => route.fulfill({ json: { ok: true, counted: true, heat: 1 } }))
  await open(page, `/squads/${squad}`)
  const popup = context.waitForEvent('page')
  await member(page, reviewer).getByTestId('member-import').click()
  await expect(await popup).toHaveURL(`https://x.ai/bot/${reviewer}-000`)
  await expect(setup(page, reviewer)).toHaveClass(/is-opened/)
  await context.close()
})

test('临时货架：不可用的小队成员没有导入；说给 Bot 听的话只在复制时带上，页面不显示', async ({ browser }) => {
  test.setTimeout(180_000)
  const temp = await mkdtemp(join(tmpdir(), 'squad-unavailable-'))
  const data = (path) => join(temp, 'data', path)
  for (const dir of ['bots', 'squads', 'curation']) await cp(`tests/fixtures/${dir}`, data(dir), { recursive: true })
  await writeFile(data('squads/demo-squad/squad.yaml'), (await readFile(data('squads/demo-squad/squad.yaml'), 'utf8')).replace(
    '    optional: true\nflow:',
    `    optional: true
  - bot: demo-unavailable
    title: 停用
    does: 模板页已经打不开，改用仓库文件来装
    optional: true
flow:`,
  ))
  const plain = '把下面这份示例聊天整理成周报。'
  await writeFile(data(`bots/${weekly}/bot.yaml`), `${await readFile(data(`bots/${weekly}/bot.yaml`), 'utf8')}\nabout:\n  trial: ${plain}\n  starters:\n    - 以后每周五下午发我一份周报\n`)
  const env = { ...process.env, BOTS_DIR: data('bots'), PROMPTS_DIR: 'prompts', SKILLS_DIR: 'skills' }
  const dist = join(temp, 'dist')
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', txt: 'text/plain', md: 'text/markdown', xml: 'application/xml' }
  let server
  try {
    for (const args of [['scripts/validate.mjs'], ['scripts/sync-assets.mjs'], ['node_modules/vitepress/bin/vitepress.js', 'build', 'site', '--outDir', dist]]) execFileSync(process.execPath, args, { env, stdio: 'pipe' })
    server = createServer(async (request, response) => {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
      for (const [file, status] of [[path, 200], [`${path}.html`, 200], [`${path}/index.html`, 200], ['/404.html', 404]]) {
        const at = join(dist, normalize(file))
        if (!at.startsWith(dist) || !statSync(at, { throwIfNoEntry: false })?.isFile()) continue
        response.writeHead(status, { 'content-type': `${types[extname(at).slice(1)] ?? 'application/octet-stream'}; charset=utf-8` })
        response.end(await readFile(at))
        return
      }
      response.writeHead(404).end()
    })
    await new Promise((done) => server.listen(0, '127.0.0.1', done))
    const origin = `http://127.0.0.1:${server.address().port}`
    const context = await browser.newContext({ baseURL: origin })
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
    const page = await context.newPage()
    await page.route('**/api/stats', (route) => route.fulfill({ json: { ok: true, heat: {}, byKind: {} } }))
    await page.route('**/api/click', (route) => route.fulfill({ json: { ok: true, counted: true, heat: 1 } }))
    await open(page, `/squads/${squad}`)
    for (const root of [member(page, unavailable), setup(page, unavailable)]) {
      await expect(root.getByTestId('template-unavailable')).toHaveText('模板暂不可用')
      await expect(root.getByTestId('member-import')).toHaveCount(0)
      await expect(root.getByTestId('setup-import')).toHaveCount(0)
      await expect(root.locator('a[href=""], a:not([href])')).toHaveCount(0)
      const copy = root.getByTestId('btn-prompt')
      await expect(copy).toHaveText('复制安装提示词')
      await expect(copy).not.toHaveClass(/ghost/)
    }
    await member(page, unavailable).getByTestId('btn-prompt').click()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(unavailablePrompt)
    const check = setup(page, unavailable).getByTestId('member-check')
    await check.click()
    await expect(check).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('setup-progress')).toHaveText('必选已导入 0 / 2 · 可选 1 / 2')

    // 会定时运行的 Bot：页面上只有原文，复制出去的前面多一句说给 Bot 听的话；普通开场白照抄原文。
    await mockImport(page)
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText())
    const sent = trialPrompt(plain, { selfRunning: true })
    expect(sent).not.toBe(plain)
    for (const [url, button] of [
      ['/', () => card(page, weekly).getByTestId('btn-import')],
      [`/squads/${squad}`, () => member(page, weekly).getByTestId('member-import')],
      [`/bots/${weekly}`, () => page.getByTestId('btn-import')],
    ]) {
      await open(page, url)
      await page.evaluate(() => navigator.clipboard.writeText(''))
      await button().click()
      await expect.poll(clipboard).toBe(sent)
      await expect(page.locator('body')).not.toContainText('例行任务一个都别建')
    }
    const lines = page.getByTestId('starter')
    await expect(lines.nth(0)).toContainText(plain)
    await lines.nth(0).click()
    await expect.poll(clipboard).toBe(sent)
    await lines.nth(1).click()
    await expect.poll(clipboard).toBe('以后每周五下午发我一份周报')
    await context.close()
  } finally {
    await new Promise((done) => { server?.close(done) ?? done(); server?.closeAllConnections() })
    await rm(temp, { recursive: true, force: true })
  }
})

for (const [where, find] of [
  ['列表卡', async (page) => { await open(page, '/'); return card(page, unavailable) }],
  ['主推卡', async (page) => { await open(page, '/'); return featured(page, unavailable) }],
  ['详情页', async (page) => { await open(page, `/bots/${unavailable}`); return page.getByTestId('bot-detail') }],
]) {
  test(`模板暂不可用：${where}不出现导入，复制升为主按钮`, async ({ page }) => {
    const root = await find(page)
    await expect(root.getByTestId('template-unavailable')).toHaveText('模板暂不可用')
    await expect(root.getByTestId('btn-import')).toHaveCount(0)
    await expect(root.getByTestId('featured-import')).toHaveCount(0)
    const copy = root.getByTestId('btn-prompt')
    await expect(copy).toHaveText('复制安装提示词')
    await expect(copy).not.toHaveClass(/ghost/)
    await copy.click()
    const text = await page.evaluate(() => navigator.clipboard.readText())
    expect(text).toBe(unavailablePrompt)
    expect(text).not.toContain('routines.md')
  })
}

const copiedToGrok = '已复制，发给 Grok Bot'

for (const [where, visit, rootOf] of [
  ['列表卡', '/', (page) => card(page, weekly)],
  ['主推卡', '/', (page) => featured(page, unavailable)],
  ['详情页', `/bots/${weekly}`, (page) => page.getByTestId('bot-detail')],
]) {
  test(`复制安装提示词后：${where}说出下一步，并露出下载入口`, async ({ page }) => {
    await open(page, visit)
    const root = rootOf(page)
    const copy = root.getByTestId('btn-prompt')
    await copy.click()
    await expect(copy).toHaveText(copiedToGrok)
    const download = root.getByTestId('get-app')
    await expect(download).toBeVisible()
    await expect(download).toHaveAttribute('href', 'https://x.ai/bot#download')
    await expect(download).toContainText(where === '详情页' ? '没装 Grok Bot？去下载' : '下载 Grok Bot')
  })
}

for (const width of [320, 360, 390, 768, 1280]) {
  test(`${width}px：复制后的按钮不溢出，导入和名字还在`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await open(page, '/')
    const list = card(page, weekly)
    const before = await list.boundingBox()
    await list.getByTestId('btn-prompt').click()
    await expect(list.getByTestId('btn-prompt')).toHaveText(copiedToGrok)
    await expect(list.getByTestId('btn-import')).toBeVisible()
    await expect(list.getByTestId('detail-link')).toBeVisible()
    await expect(list.getByTestId('get-app')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    const after = await list.boundingBox()
    expect(after.height - before.height).toBeLessThan(120)

    const lead = featured(page, unavailable)
    await lead.getByTestId('btn-prompt').click()
    await expect(lead.getByTestId('btn-prompt')).toHaveText(copiedToGrok)
    await expect(lead.locator('.bot-name')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

    await open(page, `/bots/${weekly}`)
    await page.getByTestId('btn-prompt').click()
    await expect(page.getByTestId('btn-prompt')).toHaveText(copiedToGrok)
    await expect(page.getByTestId('btn-import')).toBeVisible()
    await expect(page.getByTestId('get-app')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  })
}
