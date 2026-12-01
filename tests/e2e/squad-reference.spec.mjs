// 小队页的「参考片」：点之前不取视频、播停、点台词跳播、逐句点亮、放不出来、离开停播、键盘和两种宽度。
// 示例数据复制到临时目录再加一支带参考片的队，单独构建；别的用例数到的队数不变。
// Playwright 自带的 Chromium 放不了 H.264：视频地址由这里的服务换成同样 20 秒的 WebM，按字节分段返回。真片要用 Chrome 和 WebKit 另外验。
import { test as base, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { SQUAD_COPY } from '../../site/.vitepress/meta.mjs'

const squad = 'dev-team-film', plain = 'demo-squad'
const lines = [
  { at: 0.27, time: '0:00', en: 'First sample line.', zh: '第一句示例。' },
  { at: 4.45, time: '0:04', en: 'Second sample line.', zh: '第二句示例。' },
  { at: 8.7, time: '0:08', en: 'Third sample line.', zh: '第三句示例。' },
  { at: 15.9, time: '0:15', en: 'Fourth sample line.', zh: '第四句示例。' },
]
const tags = ['AI 生成', 'Wan 3.0', '20 秒']
const reference = { video: 'ref.mp4', poster: 'poster.jpg', tags, lines: lines.map(({ at, en, zh }) => ({ at, en, zh })) }
const film = readFileSync('tests/fixtures/squad-reference/tiny.webm')
const media = `/squad-media/${squad}/ref.mp4`

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2' }
async function serve(dist) {
  // broken：视频取不到；hits：视频被要了几次
  const state = { broken: false, hits: 0 }
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
    if (path === media) {
      state.hits += 1
      if (state.broken) return response.writeHead(404).end()
      const match = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '')
      const start = match ? Number(match[1]) : 0, end = match?.[2] ? Math.min(Number(match[2]), film.length - 1) : film.length - 1
      response.writeHead(match ? 206 : 200, {
        'content-type': 'video/webm', 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'content-length': end - start + 1,
        ...(match && { 'content-range': `bytes ${start}-${end}/${film.length}` }),
      })
      return response.end(film.subarray(start, end + 1))
    }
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
  return { state, url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((done) => { server.close(done); server.closeAllConnections() }) }
}
// 一个 worker 只构建一次。
const test = base.extend({
  site: [async ({}, use) => {
    const temp = await mkdtemp(join(tmpdir(), 'squad-reference-'))
    const data = (path) => join(temp, 'data', path)
    for (const dir of ['bots', 'squads', 'curation']) await cp(`tests/fixtures/${dir}`, data(dir), { recursive: true })
    await cp('tests/fixtures/dev-team', data(`squads/${squad}`), { recursive: true })
    await mkdir(data(`squads/${squad}/media`))
    for (const file of ['ref.mp4', 'poster.jpg']) await cp(`squads/ugc-video-team/media/${file}`, data(`squads/${squad}/media/${file}`))
    const yaml = data(`squads/${squad}/squad.yaml`)
    await writeFile(yaml, `${(await readFile(yaml, 'utf8')).replace('slug: dev-team\n', `slug: ${squad}\n`).replace('示例·开发小队', '示例·有片小队').trimEnd()}\nreference: ${JSON.stringify(reference)}\n`)
    const env = { ...process.env, BOTS_DIR: data('bots'), PROMPTS_DIR: 'prompts', SKILLS_DIR: 'skills' }
    const dist = join(temp, 'dist')
    let server
    try {
      for (const args of [['scripts/validate.mjs'], ['scripts/sync-assets.mjs'], ['node_modules/vitepress/bin/vitepress.js', 'build', 'site', '--outDir', dist]]) execFileSync(process.execPath, args, { env, stdio: 'pipe' })
      server = await serve(dist)
      await use(server)
    } finally {
      await server?.close()
      await rm(temp, { recursive: true, force: true })
    }
  }, { scope: 'worker', timeout: 240_000 }],
  baseURL: async ({ site }, use) => use(site.url),
})

const box = (page) => page.getByTestId('ref-video')
const toggle = (page) => page.getByTestId('ref-toggle')
const line = (page, index) => page.getByTestId('ref-line').nth(index)
const now = (page) => page.locator('video').evaluate((video) => video.currentTime)
const paused = (page) => page.locator('video').evaluate((video) => video.paused)
const progress = (page) => page.getByTestId('ref-progress').evaluate((bar) => bar.getBoundingClientRect().width / bar.parentElement.getBoundingClientRect().width)
/** 点亮的只有这一句；-1 是一句都没亮。 */
const lit = async (page, index) => {
  await expect(page.locator('.ref-line.on')).toHaveCount(index < 0 ? 0 : 1)
  if (index >= 0) await expect(line(page, index)).toHaveClass(/\bon\b/)
  await expect(page.locator('.ref-line[aria-current="true"]')).toHaveCount(index < 0 ? 0 : 1)
}
const open = async (page) => {
  await page.goto(`/squads/${squad}`)
  await page.locator('html').evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  await expect(page.locator('.roster [data-testid="live-bot"]').first()).toBeVisible()
}
const stopped = async (page) => {
  await expect(box(page)).toHaveAttribute('data-playing', 'false')
  await expect(toggle(page)).toHaveAttribute('aria-label', SQUAD_COPY.referencePlay)
  await expect(page.locator('.ref-play')).toHaveCSS('opacity', '1')
}
const running = async (page) => {
  await expect(box(page)).toHaveAttribute('data-playing', 'true')
  await expect(toggle(page)).toHaveAttribute('aria-label', SQUAD_COPY.referencePause)
  await expect(page.locator('.ref-play')).toHaveCSS('opacity', '0')
}

test.beforeEach(async ({ page, site }) => {
  Object.assign(site.state, { broken: false, hits: 0 })
  await page.route('**/api/stats', (route) => route.fulfill({ json: { ok: true, heat: {}, byKind: {}, squads: {} } }))
  await page.route('**/api/click', (route) => route.fulfill({ json: { ok: true, counted: true, heat: 0 } }))
  await page.route('**/api/events', (route) => route.fulfill({ status: 204 }))
  await page.route('**/api/avatar/**', (route) => route.fulfill({ path: 'site/public/apple-touch-icon.png', contentType: 'image/png' }))
})

test('位置和文字：标题区之后、阵容之前；标题、三个标签、四句台词，别的字一个没有；没写的队没有这一节', async ({ page }) => {
  const errors = []
  page.on('console', (message) => { if (message.type() === 'error' || /hydration/i.test(message.text())) errors.push(message.text()) })
  page.on('pageerror', (error) => errors.push(error.message))
  await open(page)
  expect(await page.getByTestId('squad-detail').locator('> header, > section').evaluateAll((all) => all.slice(0, 3).map((item) => item.dataset.testid))).toEqual(['squad-header', 'squad-reference', 'squad-roster'])
  const section = page.getByTestId('squad-reference')
  await expect(section.locator('h2')).toHaveText('参考片')
  await expect(section.getByTestId('ref-tag')).toHaveText(tags)
  expect((await section.evaluate((item) => item.innerText)).replace(/\s+/g, '')).toBe(['参考片', ...tags, ...lines.flatMap(({ time, en, zh }) => [time, en, zh])].join('').replace(/\s+/g, ''))
  await expect(section.locator('button')).toHaveCount(1 + lines.length)
  expect(errors).toEqual([])

  await page.goto(`/squads/${plain}`)
  await expect(page.getByTestId('squad-roster')).toBeVisible()
  await expect(page.getByTestId('squad-reference')).toHaveCount(0)
})

test('点之前不取视频、不自动播、有声；点画面播，再点停，进度线跟着走', async ({ page, site }) => {
  await open(page)
  await page.getByTestId('squad-reference').scrollIntoViewIfNeeded()
  await page.waitForTimeout(800)
  expect(site.state.hits).toBe(0)
  expect(await page.locator('video').evaluate((video) => [video.preload, video.autoplay, video.muted, video.volume, video.controls, video.playsInline])).toEqual(['none', false, false, 1, false, true])
  await stopped(page)
  await lit(page, -1)
  expect(await progress(page)).toBe(0)

  await toggle(page).click()
  await running(page)
  await expect.poll(() => now(page)).toBeGreaterThan(0.8)
  expect(site.state.hits).toBeGreaterThan(0)
  await lit(page, 0)
  expect(await progress(page)).toBeGreaterThan(0)

  await toggle(page).click()
  await stopped(page)
  const at = await now(page)
  await page.waitForTimeout(500)
  expect(await now(page)).toBe(at)
  expect(await progress(page)).toBeCloseTo(at / 20, 1)
  await lit(page, 0)
  await toggle(page).click()
  await running(page)
  await expect.poll(() => now(page)).toBeGreaterThan(at + 0.3)
})

for (const index of lines.keys()) {
  test(`没播过直接点第 ${index + 1} 句：从 ${lines[index].at} 秒开始播，这句点亮`, async ({ page }) => {
    await open(page)
    await line(page, index).click()
    await lit(page, index)
    await running(page)
    await expect.poll(() => now(page)).toBeGreaterThan(lines[index].at + 0.2)
    expect(await now(page)).toBeLessThan(lines[index].at + 4)
    await lit(page, index)
    expect(await progress(page)).toBeGreaterThan(lines[index].at / 20.1)
  })
}

test('播着、停着、连点不同的句子都对：最后点的那句算数；往回跳也行；播过分界自动换句', async ({ page }) => {
  await open(page)
  // 还没有元数据时连点三句
  await page.evaluate(() => { for (const index of [0, 3, 2]) document.querySelectorAll('.ref-line')[index].click() })
  await running(page)
  await expect.poll(() => now(page)).toBeGreaterThan(8.7)
  expect(await now(page)).toBeLessThan(13)
  await lit(page, 2)

  await page.evaluate(() => { for (const index of [3, 0, 1]) document.querySelectorAll('.ref-line')[index].click() })
  await expect.poll(() => now(page)).toBeLessThan(8)
  expect(await now(page)).toBeGreaterThan(4.3)
  await lit(page, 1)

  await toggle(page).click()
  await stopped(page)
  // 停着时拖到中间（系统的媒体键也会这样）：不播也跟着变
  await page.locator('video').evaluate((video) => { video.currentTime = 16.5 })
  await lit(page, 3)
  expect(await progress(page)).toBeCloseTo(16.5 / 20, 1)
  expect(await paused(page)).toBe(true)

  await line(page, 0).click()
  await running(page)
  await lit(page, 0)
  await page.locator('video').evaluate((video) => { video.currentTime = 8.2 })
  await lit(page, 1)
  await lit(page, 2)
})

test('播完回到开头：停下、进度清零、一句都不亮；再点从头播', async ({ page }) => {
  await open(page)
  await line(page, 3).click()
  await running(page)
  await page.locator('video').evaluate((video) => { video.currentTime = 19.6 })
  await stopped(page)
  await expect.poll(() => now(page)).toBe(0)
  await lit(page, -1)
  expect(await progress(page)).toBe(0)
  await toggle(page).click()
  await running(page)
  await lit(page, 0)
})

test('取不到视频：点画面、点台词都退回没在播的样子，没有一句亮着；好了以后再点能播', async ({ page, site }) => {
  site.state.broken = true
  await open(page)
  await toggle(page).click()
  await expect.poll(() => page.locator('video').evaluate((video) => Boolean(video.error))).toBe(true)
  await stopped(page)
  await lit(page, -1)
  await line(page, 2).click()
  await expect.poll(() => page.locator('video').evaluate((video) => Boolean(video.error))).toBe(true)
  await stopped(page)
  await lit(page, -1)

  site.state.broken = false
  await line(page, 2).click()
  await running(page)
  await expect.poll(() => now(page)).toBeGreaterThan(8.8)
  await lit(page, 2)
})

test('浏览器不让播：不卡在正在播的样子', async ({ page }) => {
  await page.addInitScript(() => { HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('模拟拒绝', 'NotAllowedError')) })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await open(page)
  await toggle(page).click()
  await stopped(page)
  await line(page, 1).click()
  await stopped(page)
  await lit(page, -1)
  expect(errors).toEqual([])
})

test('离开这一页：声音停、不再取视频；切到别的标签页也停', async ({ page }) => {
  await open(page)
  await page.evaluate(() => { window.__video = document.querySelector('video') })
  await line(page, 0).click()
  await running(page)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await stopped(page)
  await page.evaluate(() => { delete document.hidden })
  await toggle(page).click()
  await running(page)
  await page.locator('.back-link').click()
  await expect(page).toHaveURL(/\/$/)
  await expect(box(page)).toHaveCount(0)
  expect(await page.evaluate(() => [window.__video.paused, window.__video.hasAttribute('src'), window.__video.networkState])).toEqual([true, false, 0])
})

test('键盘：画面按钮、四句台词按顺序走到，空格和回车都能用，看得见焦点', async ({ page }) => {
  await open(page)
  await page.getByTestId('squad-copy').focus()
  await page.keyboard.press('Tab')
  await expect(toggle(page)).toBeFocused()
  await expect(toggle(page)).toHaveCSS('outline-style', 'solid')
  await page.keyboard.press('Space')
  await running(page)
  await page.keyboard.press('Enter')
  await stopped(page)
  for (const index of lines.keys()) {
    await page.keyboard.press('Tab')
    await expect(line(page, index)).toBeFocused()
  }
  await page.keyboard.press('Enter')
  await running(page)
  await lit(page, 3)
})

test('减少动效：没有过渡，照样能播', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  for (const [selector, pseudo] of [['.ref-play', null], ['.ref-line', null], ['.ref-line', '::before']]) {
    expect(await page.locator(selector).first().evaluate((item, part) => getComputedStyle(item, part).transitionDuration, pseudo)).toBe('0s')
  }
  await line(page, 1).click()
  await running(page)
  await lit(page, 1)
})

test('两种宽度：宽的左右排、窄的上下排，画面都是竖的；320 到 1440 不横向滚动', async ({ page }) => {
  await open(page)
  for (const width of [320, 390, 679, 680, 900, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `宽 ${width}`).toBeLessThanOrEqual(0)
    const screen = await box(page).boundingBox(), first = await line(page, 0).boundingBox()
    expect(screen.height / screen.width, `宽 ${width}`).toBeCloseTo(854 / 480, 1)
    if (width < 680) expect(first.y, `宽 ${width}`).toBeGreaterThan(screen.y + screen.height)
    else expect(first.x, `宽 ${width}`).toBeGreaterThan(screen.x + screen.width)
    for (const index of lines.keys()) expect((await line(page, index).boundingBox()).height, `宽 ${width}`).toBeGreaterThanOrEqual(44)
  }
})
