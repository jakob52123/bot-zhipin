// OpenBot 小队、墨镜、首页球池里的七个岗位（杂工和方案复核可选）。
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
const roles = ['dev-lead', 'dev-architect', 'dev-coder', 'dev-review', 'dev-front', 'dev-helper', 'dev-plan-review']
const bare = 'dev-review'
const names = { 'dev-lead': '示例总管', 'dev-architect': '示例架构师', 'dev-coder': '示例程序员', 'dev-review': '示例验收员', 'dev-front': '示例前端', 'dev-helper': '示例杂工', 'dev-plan-review': '示例方案复核' }
const engines = ['示例模型 A', '示例模型 B', '示例模型 C', '示例模型 C', '示例模型 A', '示例模型 D', '示例模型 E']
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
    // 同一份隔离构建中验证三种组队方式。GEO 直接取真实编制，不复制一份会过期的提示词。
    await cp('squads/geo-team', data('squads/geo-team'), { recursive: true })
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

test.describe('GEO 团队', () => {
  const path = '/squads/geo-team'
  test('从首页和搜索到详情，整队只复制一条指令，和机读详情相同', async ({ page, request }) => {
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (/hydration/i.test(message.text())) errors.push(message.text()) })
    await clipboard(page)
    await page.goto('/')
    const teamCard = card(page, 'geo-team')
    await expect(teamCard.getByTestId('squad-card-platform')).toHaveCount(0)
    await expect(teamCard.locator('.photo-member')).toHaveCount(4)
    await expect(teamCard.locator('h3 a')).toHaveAttribute('href', path)
    await page.getByTestId('search-trigger').click()
    await page.getByTestId('search-input').fill('GEO 团队')
    await page.locator('[data-testid="search-squad"][data-slug="geo-team"]').click()
    await expect(page).toHaveURL(new RegExp(path + '$'))
    await expect(page.getByTestId('squad-member')).toHaveCount(4)
    await expect(page.getByTestId('squad-platform')).toHaveCount(0)
    await expect(page.locator('#squad-copy-hint')).toHaveText('适配所有 Harness')
    for (const key of ['member-import', 'setup-import', 'member-engine', 'member-link', 'member-pick', 'setup-progress']) {
      await expect(page.getByTestId(key)).toHaveCount(0)
    }
    const data = await (await request.get('/data/squads/geo-team.json')).json()
    expect(data.kickoff).toContain('CreateAgent')
    await page.getByTestId('squad-copy').click()
    await expect(page.getByTestId('squad-copy')).toHaveText('已复制')
    await expect(page.locator('#squad-copy-hint')).toHaveText(SQUAD_COPY.kickoffNext)
    await page.getByTestId('copy-kickoff').click()
    expect(await copied(page)).toEqual([data.kickoff, data.kickoff])
    await page.locator('.squad-instructions summary').click()
    expect(await page.locator('.squad-instructions .message-text').textContent()).toBe(data.kickoff)
    expect(errors).toEqual([])
  })

  test('实际资料、示例、跟踪表彼此独立，只复制到剪贴板', async ({ page }) => {
    await clipboard(page)
    const sent = []
    page.on('request', req => sent.push([req.url(), req.postData()]))
    await page.goto(path)
    const fields = page.locator('#intake textarea')
    await expect(fields).toHaveCount(6)
    await fields.first().fill('GEO_PRIVACY_SAMPLE')
    await page.getByTestId('intake-example').click()
    await page.getByTestId('copy-tryout').click()
    const [demo] = await copied(page)
    expect(demo).toContain('虚构示例')
    expect(demo).not.toContain('GEO_PRIVACY_SAMPLE')
    await page.getByTestId('intake-example').click()
    await expect(fields.first()).toHaveValue('GEO_PRIVACY_SAMPLE')
    await page.getByTestId('copy-tryout').click()
    const actual = (await copied(page)).at(-1)
    expect(actual).toContain('品牌与城市：GEO_PRIVACY_SAMPLE')
    expect(actual).not.toContain('江畔照相馆')
    expect(actual.match(/【待补】/g)).toHaveLength(5)
    await page.getByTestId('squad-copy').click()
    expect((await copied(page)).at(-1)).not.toContain('GEO_PRIVACY_SAMPLE')
    const tracker = page.locator('.squad-tracker textarea')
    await expect(tracker).toHaveCount(12)
    await tracker.first().fill('GEO_TRACKING_SAMPLE')
    await tracker.nth(3).fill('待测\n下周复核')
    await page.getByTestId('copy-tracker').click()
    const rows = (await copied(page)).at(-1).split('\n').map(row => row.split('\t'))
    expect(rows.map(row => row.length)).toEqual([4, 4, 4, 4])
    expect(rows[1]).toEqual(['GEO_TRACKING_SAMPLE', '', '', '待测 下周复核'])
    const marker = /GEO_(PRIVACY|TRACKING)_SAMPLE/
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toMatch(marker)
    await page.reload()
    await expect(fields.first()).toHaveValue('')
    await expect(tracker.first()).toHaveValue('')
    expect(JSON.stringify(sent)).not.toMatch(marker)
  })

  test('剪贴板不可用时展开并选中整条建岗指令，表单也能手动复制', async ({ page }) => {
    await clipboard(page, false)
    await page.goto(path)
    const message = page.locator('.squad-instructions .message-text')
    await expect(message).toBeHidden()
    await page.getByTestId('squad-copy').click()
    await expect(message).toBeVisible()
    expect(await page.evaluate(() => window.getSelection().toString())).toBe(await message.textContent())
    await page.getByTestId('copy-tryout').click()
    const manual = page.getByRole('dialog')
    await expect(manual).toBeVisible()
    await expect(manual.locator('textarea')).toHaveValue(/品牌与城市：【待补】/)
    await manual.getByRole('button', { name: '关闭' }).click()
    await expect(page.getByTestId('copy-tryout')).toBeFocused()
    expect(await copied(page)).toEqual([])
  })

  test('手机切换重点词不丢内容，复制包含三行，切回宽屏可以同时看', async ({ page }) => {
    await clipboard(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(path)
    await page.locator('a[href="#intake"]').click()
    await expect(page).toHaveURL(/#intake$/)
    const tracker = page.locator('.squad-tracker')
    await expect(tracker.locator('tbody tr:visible')).toHaveCount(1)
    for (const i of [1, 3, 2]) {
      await page.getByRole('button', { name: `第 ${i} 个词` }).click()
      await tracker.getByLabel(`第 ${i} 行，目标商业词`).fill(`测试问题${i}`)
    }
    await page.getByTestId('copy-tracker').click()
    const terms = (await copied(page))[0].split('\n').slice(1).map(row => row.split('\t')[0])
    expect(terms).toEqual(['测试问题1', '测试问题2', '测试问题3'])
    await page.setViewportSize({ width: 1200, height: 800 })
    await expect(tracker.locator('tbody tr:visible')).toHaveCount(3)
    await expect(tracker.getByLabel('第 3 行，目标商业词')).toHaveValue('测试问题3')
  })

  test('手机到桌面布局无横向溢出，接力图的文字和头像互不遮挡', async ({ page }) => {
    await page.goto(path)
    await page.locator('.squad-instructions summary').click()
    for (const width of [320, 390, 680, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 840 })
      await expect.poll(() => overflow(page)).toBeLessThanOrEqual(0)
      if (width < 680) {
        await expect(page.getByTestId('squad-flow-chart')).toBeHidden()
        await expect(page.getByTestId('squad-flow-list').locator('li')).toHaveCount(7)
      } else {
        await expect(page.locator('[data-node="you:via:geo-adapter"]')).toBeVisible()
        await expect.poll(() => page.locator('.flow-label,.flow-node,.flow-caption').evaluateAll(nodes => {
          const rects = nodes.map(node => node.getBoundingClientRect())
          return rects.some((a, i) => rects.slice(i + 1).some(b => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom))
        })).toBe(false)
      }
    }
  })
})

test.describe('T04 小队页、复制和入口', () => {
  test('首页卡：不挂平台标签（决策 84：两边都能装），名字下面是投稿人署名，没有队形、人数和名单；点进小队页', async ({ page }) => {
    await page.goto('/')
    const item = card(page)
    await expect(item.locator('.bz-tag')).toHaveCount(0)
    await expect(item.getByTestId('squad-card-platform')).toHaveCount(0)
    await expect(item).not.toContainText('带队')
    await expect(item).not.toContainText(SQUAD_COPY.count(roles.length))
    await expect(item).not.toContainText('专员')
    await expect(item.locator('h3')).toHaveText('示例·开发小队')
    const author = item.getByTestId('author-link')
    await expect(author).toHaveAttribute('href', '/authors/example-team')
    await expect(author.locator('.byline-avatar')).toHaveCount(1)
    await expect(author.locator('.bot-author-name')).toHaveText('by 示例团队')
    // 卡上不写人数：七个岗位靠数合影里的人。
    await expect(item.locator('.photo-member')).toHaveCount(7)
    await expect(card(page, old).getByTestId('squad-card-platform')).toHaveCount(0)
    await item.locator('h3 a').click()
    await expect(page).toHaveURL(/\/squads\/dev-team$/)
    await expect(page.locator('h1')).toHaveText('示例·开发小队')
  })

  test('作者页和搜索（点选、回车）进同一页；搜队名、成员、OpenBot 都找得到', async ({ page }) => {
    await page.goto('/authors/example-team')
    // 作者页里指向本页的署名是纯文字，卡上只剩进小队页那一个链接。
    await expect(card(page).getByTestId('author-link')).toHaveCount(0)
    await expect(card(page).locator('span.bot-author')).toHaveText('by 示例团队')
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
    await expect(page.getByTestId('squad-platform')).toHaveCount(0)
    // 名字上面那一行：作者、来源；不挂平台标签（决策 84），没有「小队」标签、队形和人数。
    const meta = page.getByTestId('squad-meta')
    await expect(meta.locator('.bz-tag')).toHaveCount(0)
    await expect(meta).not.toContainText(SQUAD_COPY.tag)
    await expect(meta).not.toContainText('带队')
    await expect(meta).not.toContainText(SQUAD_COPY.count(roles.length))
    await expect(page.getByTestId('squad-origin')).toContainText('原作者成套')
    await expect(detail.locator('.bz-btn.primary')).toHaveCount(1)
    await expect(page.getByTestId('squad-copy')).toHaveText(SQUAD_COPY.copyKickoff)
    await expect(page.locator('[data-testid="squad-start"], [data-testid="member-import"], [data-testid="setup-import"], [data-testid="member-link"], [data-testid="member-check"], [data-testid="setup-progress"]')).toHaveCount(0)
    // 没有 # 假链接，也没有模板链接。
    expect(await detail.locator('a').evaluateAll((links) => links.map((a) => a.getAttribute('href')).filter((href) => !href || href.startsWith('#') || href.includes('x.ai')))).toEqual([])
    // 头部不写人数：七个岗位靠数阵容的行和合影里的人。
    await expect(page.getByTestId('squad-member')).toHaveCount(7)
    await expect(page.getByTestId('squad-stage').locator('.photo-member')).toHaveCount(7)
    await expect(page.locator('.roster-name')).toHaveText(roles.map((role) => names[role]))
    await expect(page.getByTestId('member-engine')).toHaveText(engines)
    // 岗位和名字不同的（队长）保留，一样的不重复。
    await expect(page.getByTestId('member-title')).toHaveText(['队长'])
    await expect(page.getByTestId('member-optional')).toHaveCount(2)
    for (const role of ['dev-helper', 'dev-plan-review']) await expect(member(page, role).getByTestId('member-optional')).toHaveText(SQUAD_COPY.optional)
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
    await expect(page.getByTestId('squad-kickoff').locator('.message-to')).toHaveText(SQUAD_COPY.kickoffNext)
    await expect(page.locator('#squad-copy-hint')).toHaveText('适配所有 Harness')
    await expect(page.locator('.squad-instructions')).not.toHaveAttribute('open', '')
    await expect(page.getByTestId('squad-tryout').locator('.message-to')).toContainText('示例总管')
    await expect(page.getByTestId('squad-tryout').locator('.message-text')).toHaveText(tryout)
    const text = await page.getByTestId('squad-kickoff').locator('.message-text').textContent()
    for (const [i, role] of roles.entries()) expect(text).toContain(`${names[role]}｜${engines[i]}｜${role} ${names[role]}｜${SITE.url}/squad-skills/${squad}/${role}/SKILL.md`)
    await expect(page.getByTestId('squad-prereq').locator('h3')).toHaveText(SQUAD_COPY.prerequisitesOpenbot)
    expect(errors).toEqual([])
  })

  for (const slug of [squad, 'geo-team']) {
    test(`组队提示词粘回搜索框只命中本队，不要求下载客户端 · ${slug}`, async ({ page, request }) => {
      const data = await (await request.get(`/data/squads/${slug}.json`)).json()
      await clipboard(page)
      await page.goto(`/squads/${slug}`)
      await page.waitForFunction(() => document.querySelector('#app')?.__vue_app__)
      const copy = page.getByTestId('squad-copy')
      await expect(copy).toHaveAccessibleDescription('适配所有 Harness')
      await expect(page.getByTestId('squad-header').getByRole('button')).toHaveCount(1)
      const before = await copy.boundingBox()
      await copy.focus()
      await page.keyboard.press('Enter')
      await expect(copy).toHaveAccessibleDescription(SQUAD_COPY.kickoffNext)
      expect(await copy.boundingBox()).toEqual(before)
      expect(await copied(page)).toEqual([data.kickoff])
      await page.keyboard.press('ControlOrMeta+k')
      await page.getByTestId('search-input').fill(data.kickoff.replaceAll('\n', ' '))
      const hint = page.getByTestId('search-paste-hint')
      await expect(hint).toHaveText('把组队提示词粘贴到你的 AI 对话')
      await expect(hint.getByRole('link')).toHaveCount(0)
      await expect(page.getByTestId('search-squad')).toHaveCount(1)
      await expect(page.getByTestId('search-squad')).toHaveAttribute('data-slug', slug)
    })
  }

  test('两处复制的是同一段；「已复制」可见也播报；第二条是发给队长的；连着点照样对', async ({ page }) => {
    await clipboard(page)
    await page.goto(`/squads/${squad}`)
    const head = page.getByTestId('squad-copy'), step = page.getByTestId('copy-kickoff'), status = page.locator('.bz-sr-only[role="status"], [aria-live="polite"]').first()
    const text = await page.getByTestId('squad-kickoff').locator('.message-text').textContent()
    await head.click()
    await expect(head).toHaveText(SQUAD_COPY.copied)
    await expect(head.locator('svg')).toHaveAttribute('data-icon', 'check')
    await expect(step).toHaveText(SQUAD_COPY.copied)
    await expect(step.locator('svg')).toHaveAttribute('data-icon', 'check')
    await expect(status).toHaveText(SQUAD_COPY.copied + '，' + SQUAD_COPY.kickoffNext)
    await expect(page.locator('#squad-copy-hint')).toHaveText(SQUAD_COPY.kickoffNext)
    await head.click()
    await step.click()
    expect(await copied(page)).toEqual([text, text, text])
    await expect(head).toHaveText(SQUAD_COPY.copyKickoff, { timeout: 9000 })
    await expect(page.locator('#squad-copy-hint')).toHaveText(SQUAD_COPY.harness)
    await page.getByTestId('copy-tryout').click()
    expect((await copied(page)).at(-1)).toBe(tryout)
    await expect(head).toHaveText(SQUAD_COPY.copyKickoff)
  })

  test('写入完成前不重复复制，也不提前显示成功', async ({ page }) => {
    await page.addInitScript(() => {
      window.__calls = 0
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        writeText: () => new Promise(resolve => { window.__calls++; window.__finish = resolve }),
      } })
    })
    await page.goto(`/squads/${squad}`)
    await page.waitForFunction(() => document.querySelector('#app')?.__vue_app__)
    const head = page.getByTestId('squad-copy')
    await head.click()
    await head.click()
    expect(await page.evaluate(() => window.__calls)).toBe(1)
    await expect(head).toHaveText(SQUAD_COPY.copyKickoff)
    await page.evaluate(() => window.__finish())
    await expect(head).toHaveText(SQUAD_COPY.copied)
  })

  test('剪贴板被拒：不报成功，选中正文并带到眼前，读屏说清楚', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 })
    await clipboard(page, false)
    await page.goto(`/squads/${squad}`)
    const text = await page.getByTestId('squad-kickoff').locator('.message-text').textContent()
    await page.getByTestId('squad-copy').click()
    await expect.poll(() => page.evaluate(() => String(getSelection()).trim())).toBe(text.trim())
    await expect(page.locator('.squad-instructions')).toHaveAttribute('open', '')
    await expect(page.getByTestId('squad-kickoff').locator('.message-text')).toBeInViewport()
    const notice = page.locator('.squad-instructions summary')
    await expect(notice).toContainText('请手动复制')
    await expect(notice).toBeInViewport({ ratio: 1 })
    await expect.poll(() => notice.evaluate(el => el.getBoundingClientRect().top >= document.querySelector('.VPNav').getBoundingClientRect().bottom)).toBe(true)
    await expect(page.locator('.bz-sr-only[role="status"], [aria-live="polite"]').first()).toHaveText(SQUAD_COPY.copyFailed)
    await expect(page.getByTestId('squad-copy')).toHaveText(SQUAD_COPY.copyKickoff)
    await expect(page.getByTestId('copy-kickoff')).toHaveText(SQUAD_COPY.copy)
  })

  test('Grok 小队照旧：导入链接、勾选、进度、步骤都在', async ({ page }) => {
    await page.goto(`/squads/${old}`)
    await page.waitForFunction(() => document.querySelector('#app')?.__vue_app__)
    await expect(page.getByTestId('squad-platform')).toHaveCount(0)
    await expect(page.getByTestId('squad-copy')).toHaveCount(0)
    await expect(page.locator('#squad-copy-hint')).toHaveCount(0)
    await expect(page.getByTestId('squad-start')).toHaveText(SQUAD_COPY.start)
    for (const slug of [raster, plain, geometric]) await expect(member(page, slug).getByTestId('member-import')).toHaveAttribute('href', `https://x.ai/bot/${slug}-000`)
    await page.locator(`[data-testid="setup-member"][data-slug="${plain}"]`).getByTestId('member-check').click()
    await expect(page.getByTestId('setup-progress')).toHaveText('必选已导入 1 / 2 · 可选 0 / 1')
    expect(await page.locator('.setup-step').evaluateAll((nodes) => nodes.map((node) => node.dataset.step))).toEqual(['import', 'setup', 'setup', 'kickoff', 'tryout'])
    await expect(page.getByTestId('squad-prereq').locator('h3')).toHaveText(SQUAD_COPY.prerequisites)
  })

  for (const width of [1280, 390, 320]) for (const theme of ['light', 'dark']) {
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
      await page.waitForFunction(() => document.querySelector('#app')?.__vue_app__)
      await head.click()
      await expect(head).toHaveText(SQUAD_COPY.copied)
      await expect(page.locator('.squad-intro h1')).toBeVisible()
      expect(await overflow(page), `/squads/${squad} copied`).toBeLessThanOrEqual(0)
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

/** 每个头像 SVG：戴没戴、镜片是不是真的落在脸上（在自己的画框里，正中落在身体里）。 */
const faces = (root) => root.evaluateAll((svgs) => svgs.filter((svg) => svg.getBoundingClientRect().width > 0).map((svg) => {
  const frame = svg.getBoundingClientRect(), body = svg.querySelector('[data-part="body"], .still-body').getBoundingClientRect()
  const lenses = [...svg.querySelectorAll('[data-part="lens"]')].map((lens) => lens.getBoundingClientRect())
  const shades = svg.querySelector('[data-part="shades"]')
  let opacity = 1
  for (let el = svg.querySelector('[data-part="lens"]'); el && el !== svg; el = el.parentElement) opacity *= Number(getComputedStyle(el).opacity)
  return {
    lenses: lenses.length,
    inFrame: lenses.every((r) => r.width > 0 && r.height > 0 && r.left >= frame.left && r.right <= frame.right && r.top >= frame.top && r.bottom <= frame.bottom),
    onFace: lenses.length === 2 && [(lenses[0].left + lenses[1].right) / 2, (lenses[0].top + lenses[0].bottom) / 2].every((v, i) => i ? v > body.top && v < body.bottom : v > body.left && v < body.right),
    opacity: shades ? opacity : 0,
    pointer: shades ? getComputedStyle(shades).pointerEvents : 'none',
  }
}))
const worn = { lenses: 2, inFrame: true, onFace: true, opacity: 1, pointer: 'none' }
async function expectWorn(root, label) {
  const found = await faces(root.locator('svg.bz-live'))
  expect(found.length, `${label} 有脸`).toBeGreaterThan(0)
  for (const item of found) expect(item, label).toEqual(worn)
}
async function expectBare(root, label) {
  const found = await faces(root.locator('svg.bz-live'))
  expect(found.length, `${label} 有脸`).toBeGreaterThan(0)
  for (const item of found) expect(item.lenses, label).toBe(0)
}
async function checkSquadPage(page) {
  for (const role of roles) {
    const check = role === bare ? expectBare : expectWorn
    await check(actor(page.getByTestId('squad-stage'), role), `合影 ${role}`)
    await check(member(page, role), `阵容 ${role}`)
    await check(page.getByTestId('squad-quota').locator('.cost-row').nth(roles.indexOf(role)), `额度 ${role}`)
    if (await page.getByTestId('squad-flow-chart').isVisible()) await check(page.locator(`.flow-node[data-node="${role}"]`), `流程 ${role}`)
  }
  await expectWorn(page.getByTestId('squad-tryout').locator('.message-to'), '收件人')
}
async function checkHome(page) {
  for (const testid of ['featured-card', 'bot-card']) {
    const bot = (slug) => page.locator(`[data-testid="${testid}"][data-slug="${slug}"] .bz-tile`).first()
    await expectWorn(bot(geometric), `${testid} 画脸的`)
    await expectWorn(bot(raster), `${testid} 位图换成脸`)
    await expect(bot(raster).locator('img')).toHaveCount(0)
  }
  // 周报整理员不在主推里，不戴墨镜只在列表卡上核对。
  await expectBare(page.locator(`[data-testid="bot-card"][data-slug="${plain}"] .bz-tile`).first(), 'bot-card 不戴的')
  for (const role of roles) await (role === bare ? expectBare : expectWorn)(actor(card(page), role), `小队卡 ${role}`)
  for (const slug of [geometric, raster]) await expectWorn(actor(card(page, old), slug), `Grok 小队卡 ${slug}`)
  await expectBare(actor(card(page, old), plain), 'Grok 小队卡里不戴的')
  expect(await page.locator('[data-slug="demo-all"] .collection-faces svg').evaluateAll((svgs) => svgs.map((svg) => svg.querySelectorAll('[data-part="lens"]').length))).toEqual([2, 0, 2, 0])
}

test.describe('T05 谁戴、戴在哪', () => {
  for (const js of [false, true]) test(`${js ? '减少动效' : '没有脚本'}：戴的都戴稳在脸上，没写的都不戴`, async ({ browser, site }) => {
    const context = await browser.newContext({ baseURL: site, javaScriptEnabled: js, reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } })
    try {
      const page = await context.newPage()
      await page.route('**/api/**', (route) => route.fulfill({ status: 204 }))
      await page.goto('/')
      if (js) await page.waitForFunction(() => document.querySelector('#app')?.__vue_app__)
      await checkHome(page)
      for (const slug of [geometric, raster]) {
        await page.goto(`/bots/${slug}`)
        await expectWorn(page.locator('.detail-header'), `详情 ${slug}`)
        await expect(page.locator('.detail-header img[alt$="头像"]')).toHaveCount(0)
      }
      await page.goto(`/bots/${plain}`)
      await expectBare(page.locator('.detail-header'), '详情里不戴的')
      const lineup = page.locator('.bot-mini.bare')
      expect(await lineup.evaluateAll((nodes) => nodes.map((node) => node.querySelectorAll('[data-part="lens"]').length))).toContain(2)
      await page.goto('/authors/example-team')
      for (const role of roles) await (role === bare ? expectBare : expectWorn)(actor(card(page), role), `作者页 ${role}`)
      await page.goto(`/squads/${squad}`)
      await checkSquadPage(page)
      expect(await page.locator('[data-part="shades"]').evaluateAll((nodes) => nodes.filter((node) => node.dataset.phase !== 'worn').length)).toBe(0)
    } finally { await context.close() }
  })

  test('搜索面板：戴墨镜的 Bot 和小队里的成员都戴着，各画各的颜色', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await page.getByTestId('search-trigger').click()
    const item = (slug) => page.locator(`[data-testid="search-item"][data-slug="${slug}"]`)
    await expectWorn(item(geometric), geometric)
    await expectWorn(item(raster), raster)
    await expectBare(item(plain), plain)
    const team = page.locator(`[data-testid="search-squad"][data-slug="${squad}"]`)
    await expect(team.locator('.squad-still')).toHaveCount(3)
    await expectWorn(team, '小队前三个')
    expect(await team.locator('.squad-still').evaluateAll((svgs) => svgs.map((svg) => svg.style.getPropertyValue('--bz-bot-light')))).toEqual(['#ff6700', '#1084fe', '#00c972'])
  })

  test('眨眼时镜片高度不变；变身时跟着眼睛淡出，变回来戴着', async ({ page }) => {
    test.setTimeout(60_000)
    await page.goto(`/squads/${squad}`)
    const lead = actor(page.getByTestId('squad-stage'), 'dev-lead')
    await expect(shades(lead)).toHaveAttribute('data-phase', 'worn')
    const heights = await lead.locator('svg').evaluate(async (svg) => {
      const lens = [], eye = []
      const end = performance.now() + 9000
      while (performance.now() < end) {
        await new Promise(requestAnimationFrame)
        if (svg.querySelector('[data-phase="worn"]') === null || svg.getAttribute('data-state') !== 'idle') continue
        lens.push(Number(svg.querySelector('[data-part="lens"]').parentElement.getAttribute('transform').match(/scale\([-\d.]+ ([\d.]+)\)/)[1]))
        eye.push(Number(svg.querySelector('[data-part="eye"]').getAttribute('transform').split(',')[3]))
      }
      return { lens: [Math.min(...lens), Math.max(...lens)], eye: [Math.min(...eye), Math.max(...eye)] }
    })
    expect(heights.eye[0], '这几秒里眨过眼').toBeLessThan(heights.eye[1] * .6)
    expect(heights.lens[1] - heights.lens[0]).toBeLessThan(.12)
    const opacity = () => lead.evaluate((el) => { const g = el.querySelector('[data-part="shades"]'); return g ? Number(g.getAttribute('opacity')) : 0 })
    await lead.locator('svg').evaluate((svg) => svg.dispatchEvent(new CustomEvent('bz-play', { detail: { state: 'thinking' } })))
    await expect.poll(opacity, { intervals: [30] }).toBe(0)
    await expect(lead.locator('svg')).toHaveAttribute('data-state', 'idle', { timeout: 15_000 })
    await expect.poll(opacity, { timeout: 5000 }).toBe(1)
  })
})

// 记下每副墨镜每次换阶段、每次反光：[谁, 'queued' | 'falling' | 'worn' | 'glint']，按发生的次序。
const record = (page) => page.addInitScript(() => {
  window.__wear = []
  const who = (el) => {
    const svg = el.closest('svg'), spot = svg.closest('.photo-member, [data-testid="squad-member"], .flow-node, [data-testid="bot-card"], [data-testid="featured-card"], .pit-body')
    const zone = svg.closest('.squad-stage, .squad-card-photo, .roster, .squad-flow, [data-testid="bot-card"], [data-testid="featured-card"], .pit-body')
    const name = zone?.matches('.squad-stage') ? 'squad-stage' : zone?.matches('.squad-card-photo') ? 'squad-card' : zone?.classList[0] ?? '?'
    return `${name}:${svg.closest('[data-testid="squad-card"]')?.dataset.slug ?? ''}:${spot?.dataset.slug ?? spot?.dataset.node ?? '?'}`
  }
  new MutationObserver((records) => {
    for (const { target, attributeName, oldValue } of records) {
      if (target.dataset?.part !== 'shades') continue
      if (attributeName === 'data-phase' && target.dataset.phase !== oldValue) window.__wear.push([who(target), target.dataset.phase])
      if (attributeName === 'class' && target.classList.contains('shine') && !/\bshine\b/.test(oldValue ?? '')) window.__wear.push([who(target), 'glint'])
    }
  }).observe(document, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['data-phase', 'class'] })
})
const log = async (page, zone, kind) => (await page.evaluate(() => window.__wear)).filter(([who, what]) => who.startsWith(zone) && (!kind || what === kind)).map(([who, what]) => kind ? who.split(':').at(-1) : [who.split(':').at(-1), what])
const forget = (page) => page.evaluate(() => { window.__wear.length = 0 })
// 合影从左到右（布局：数据里前三个专员在左，队长居中）。
const leftToRight = ['dev-architect', 'dev-coder', 'dev-review', 'dev-lead', 'dev-front', 'dev-helper', 'dev-plan-review']
const allWorn = (root) => expect.poll(() => shades(root).evaluateAll((nodes) => nodes.every((node) => node.dataset.phase === 'worn')), { timeout: 10_000 }).toBe(true)
const slideOf = (root) => root.locator('.shade-slide').evaluate((el) => Number(el.getAttribute('transform')?.match(/([-\d.]+)\)$/)?.[1] ?? 0))

test.describe('T06 墨镜的动作', () => {
  test.beforeEach(async ({ page }) => { await record(page); await page.setViewportSize({ width: 1280, height: 800 }) })

  test('进场：从左到右依次掉下来，各反光一次；滚走再回来不重演', async ({ page }) => {
    await page.goto(`/squads/${five}`)
    const stage = page.getByTestId('squad-stage')
    await expect.poll(() => log(page, 'squad-stage', 'glint'), { timeout: 10_000 }).toHaveLength(roles.length)
    expect(await log(page, 'squad-stage', 'queued')).toHaveLength(roles.length)
    expect(await log(page, 'squad-stage', 'falling')).toEqual(leftToRight)
    expect(await log(page, 'squad-stage', 'glint')).toEqual(leftToRight)
    const xs = await stage.locator('.photo-member').evaluateAll((nodes) => nodes.map((node) => [node.dataset.slug, node.getBoundingClientRect().x]).sort((a, b) => a[1] - b[1]).map(([slug]) => slug))
    expect(xs).toEqual(leftToRight)
    await allWorn(stage)
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect(stage.locator('svg.bz-live').first()).toHaveAttribute('data-running', 'false')
    await forget(page)
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(stage.locator('svg.bz-live').first()).toHaveAttribute('data-running', 'true')
    await page.waitForTimeout(1200)
    expect(await log(page, 'squad-stage')).toEqual([])
  })

  test('一开始在视窗外的：先戴着等，滚进来才掉；同队不戴的没有墨镜', async ({ page }) => {
    await page.goto('/')
    const item = card(page, five), photo = item.locator('.squad-photo')
    await expect(photo.locator('svg.bz-live').first()).toHaveAttribute('data-running', 'false')
    await page.waitForTimeout(800)
    expect(await log(page, `squad-card:${five}:`)).toEqual([])
    await allWorn(photo)
    // 一点一点滚：合影露出一部分时谁都不动，全队进来了才一起开始。
    const top = await photo.evaluate((el) => el.getBoundingClientRect().top)
    for (let y = top - 820; y <= top - 300; y += 40) { await page.evaluate((to) => window.scrollTo(0, to), y); await page.waitForTimeout(40) }
    await expect.poll(() => log(page, `squad-card:${five}:`, 'glint'), { timeout: 10_000 }).toHaveLength(roles.length)
    expect(await log(page, `squad-card:${five}:`, 'falling')).toEqual(leftToRight)
    await allWorn(photo)
    const mixed = card(page).locator('.squad-photo')
    await mixed.scrollIntoViewIfNeeded()
    await expect.poll(() => log(page, `squad-card:${squad}:`, 'glint'), { timeout: 10_000 }).toHaveLength(roles.length - 1)
    expect(await log(page, `squad-card:${squad}:`, 'falling')).toEqual(leftToRight.filter((role) => role !== bare))
    await expect(shades(actor(mixed, bare))).toHaveCount(0)
    // 货架卡、阵容也各自进屏才演。
    const botCard = page.locator(`[data-testid="bot-card"][data-slug="${geometric}"]`)
    await botCard.scrollIntoViewIfNeeded()
    await expect.poll(() => log(page, 'bot-card', 'glint'), { timeout: 10_000 }).toContain(geometric)
    expect((await log(page, 'bot-card', 'falling')).filter((slug) => slug === geometric)).toHaveLength(1)
  })

  test('阵容：滚进来才掉，每只一次', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 560 })
    await page.goto(`/squads/${five}`)
    await page.waitForTimeout(1200)
    expect(await log(page, 'roster', 'falling')).toEqual([])
    await page.getByTestId('squad-roster').evaluate((el) => el.scrollIntoView({ block: 'start' }))
    // 560 高的窗口放不下七行：露出来的先演，最后一行滚进来才演。
    const last = roles.at(-1)
    await expect.poll(async () => (await log(page, 'roster', 'glint')).sort(), { timeout: 10_000 }).toEqual(roles.filter((role) => role !== last).sort())
    expect(await log(page, 'roster', 'falling')).not.toContain(last)
    await member(page, last).scrollIntoViewIfNeeded()
    await expect.poll(async () => (await log(page, 'roster', 'glint')).sort(), { timeout: 10_000 }).toEqual([...roles].sort())
  })

  test('鼠标放上去滑下来露出眼睛，移开推回去；戳照旧', async ({ page }) => {
    await page.goto(`/squads/${five}`)
    const stage = page.getByTestId('squad-stage'), lead = actor(stage, 'dev-lead')
    await expect.poll(() => log(page, 'squad-stage', 'glint'), { timeout: 10_000 }).toHaveLength(roles.length)
    await lead.hover()
    await expect(shades(lead)).toHaveAttribute('data-peek', 'true')
    await expect.poll(() => slideOf(lead), { timeout: 5000 }).toBeGreaterThan(40)
    await expect(shades(actor(stage, 'dev-coder'))).not.toHaveAttribute('data-peek', 'true')
    // 眼睛露在镜片上面。
    const gap = await lead.locator('svg').evaluate((svg) => {
      const eye = svg.querySelector('[data-part="eye"]').transform.baseVal.consolidate().matrix.f
      const lens = svg.querySelector('[data-part="lens"]').getBoundingClientRect(), box = svg.getBoundingClientRect()
      return (lens.top - box.top) / box.height * 224 - 112 - eye
    })
    expect(gap).toBeGreaterThan(0)
    await page.mouse.move(5, 5)
    await expect(shades(lead)).not.toHaveAttribute('data-peek', 'true')
    await expect.poll(() => slideOf(lead), { timeout: 5000 }).toBe(0)
    await lead.click()
    await expect(lead.locator('svg.bz-live')).not.toHaveAttribute('data-state', /^(idle|wide)$/)
    // 列表卡整张悬停也是滑下来。
    await page.goto('/')
    const botCard = page.locator(`[data-testid="bot-card"][data-slug="${geometric}"]`)
    await botCard.scrollIntoViewIfNeeded()
    await expect.poll(() => log(page, 'bot-card', 'glint'), { timeout: 10_000 }).toContain(geometric)
    await botCard.locator('.bot-tagline').hover({ force: true })
    await expect.poll(() => slideOf(botCard), { timeout: 5000 }).toBeGreaterThan(40)
    await page.mouse.move(2, 2)
    await expect.poll(() => slideOf(botCard), { timeout: 5000 }).toBe(0)
  })

  test('复制组队提示词全队再掉一遍；复制第二条不掉；连点只演最后一遍', async ({ page }) => {
    await clipboard(page)
    await page.goto(`/squads/${five}`)
    const stage = page.getByTestId('squad-stage')
    await expect.poll(() => log(page, 'squad-stage', 'glint'), { timeout: 10_000 }).toHaveLength(roles.length)
    await allWorn(stage)
    await forget(page)
    const head = page.getByTestId('squad-copy')
    await head.click()
    await expect.poll(() => log(page, 'squad-stage', 'glint'), { timeout: 10_000 }).toEqual(leftToRight)
    expect(await log(page, 'squad-stage', 'falling')).toEqual(leftToRight)
    // 阵容里的小头像不跟着掉。
    expect(await log(page, 'roster', 'falling')).toEqual([])
    await allWorn(stage)
    await forget(page)
    // 一口气点三下（同一拍里）：排一次队，从左到右演一遍。
    await head.evaluate((el) => { el.click(); el.click(); el.click() })
    await expect.poll(() => log(page, 'squad-stage', 'glint'), { timeout: 10_000 }).toEqual(leftToRight)
    await page.waitForTimeout(600)
    expect(await log(page, 'squad-stage', 'glint')).toEqual(leftToRight)
    // 演到一半再点：没演完的作废，从头排，最后都戴稳。
    await forget(page)
    await head.click()
    await expect.poll(async () => (await log(page, 'squad-stage', 'falling')).length, { intervals: [20] }).toBeGreaterThanOrEqual(1)
    await head.evaluate((el) => el.click())
    await expect.poll(async () => (await log(page, 'squad-stage', 'falling')).slice(-roles.length), { timeout: 10_000 }).toEqual(leftToRight)
    await allWorn(stage)
    await forget(page)
    await page.evaluate(() => document.querySelector('[data-testid="copy-tryout"]').click())
    await expect.poll(() => copied(page).then((list) => list.at(-1))).toBe(tryout)
    await page.waitForTimeout(800)
    expect(await log(page, 'squad-stage')).toEqual([])
  })

  test('合影不在屏幕里时复制：先不演，滚回来演一遍', async ({ page }) => {
    await clipboard(page)
    await page.goto(`/squads/${five}`)
    const stage = page.getByTestId('squad-stage')
    await expect.poll(() => log(page, 'squad-stage', 'glint'), { timeout: 10_000 }).toHaveLength(roles.length)
    await page.getByTestId('copy-kickoff').scrollIntoViewIfNeeded()
    await expect(stage).not.toBeInViewport()
    await expect(stage.locator('svg.bz-live').first()).toHaveAttribute('data-running', 'false')
    await forget(page)
    await page.getByTestId('copy-kickoff').click()
    await expect.poll(() => copied(page)).toHaveLength(1)
    await page.waitForTimeout(600)
    expect(await log(page, 'squad-stage')).toEqual([])
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect.poll(() => log(page, 'squad-stage', 'glint'), { timeout: 10_000 }).toEqual(leftToRight)
  })

  test('剪贴板被拒：不重播', async ({ page }) => {
    await clipboard(page, false)
    await page.goto(`/squads/${five}`)
    await expect.poll(() => log(page, 'squad-stage', 'glint'), { timeout: 10_000 }).toHaveLength(roles.length)
    await forget(page)
    await page.getByTestId('squad-copy').click()
    await expect(page.getByTestId('squad-kickoff')).toBeInViewport()
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(1200)
    expect(await log(page, 'squad-stage')).toEqual([])
  })

  test('减少动效：首屏、滚入、悬停、复制都戴稳，一帧不动', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await clipboard(page)
    await page.goto(`/squads/${five}`)
    const stage = page.getByTestId('squad-stage'), lead = actor(stage, 'dev-lead')
    await lead.hover()
    await page.getByTestId('squad-copy').click()
    await expect(page.getByTestId('squad-copy')).toHaveText(SQUAD_COPY.copied)
    await lead.hover()
    await page.waitForTimeout(600)
    expect(await slideOf(lead)).toBe(0)
    await page.getByTestId('squad-cost').scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    expect(await log(page, '')).toEqual([])
    for (const role of roles) await expectWorn(actor(stage, role), role)
    // 样式也守着：就算属性写了位移，也不动。
    expect(await lead.locator('.shade-slide').evaluate((el) => { el.setAttribute('transform', 'translate(0 -190)'); el.setAttribute('opacity', '0'); const style = getComputedStyle(el); return [style.transform, style.opacity] })).toEqual(['none', '1'])
  })

  test('演到一半切成减少动效：立刻都戴稳、不反光；切回来不补演', async ({ page }) => {
    await page.goto(`/squads/${five}`)
    const stage = page.getByTestId('squad-stage')
    await expect.poll(async () => (await log(page, 'squad-stage', 'falling')).length, { intervals: [20], timeout: 10_000 }).toBeGreaterThanOrEqual(1)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await allWorn(stage)
    expect(await stage.locator('.shade-slide').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('transform')))).toEqual(Array(roles.length).fill(null))
    await expect(stage.locator('.bz-shades.shine')).toHaveCount(0)
    await forget(page)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(stage.locator('svg.bz-live').first()).toHaveAttribute('data-running', 'true')
    await page.waitForTimeout(1200)
    expect(await log(page, 'squad-stage')).toEqual([])
  })
})

test.describe('T07 球池里的七个岗位', () => {
  const pit = (page) => page.getByTestId('ballpit')
  const settled = (page) => expect(pit(page).locator('.pit-haze.is-on:not(.is-dim)'), '球池落定').toHaveCount(1, { timeout: 30_000 })
  const ball = (page, role) => page.locator(`.pit-body[data-slug="${squad}/${role}"]`)
  const entry = (page, role) => ball(page, role).getByTestId('pit-bot')

  test('没有脚本：七个静态入口各自戴好、够得着、点得进', async ({ browser, site }) => {
    for (const width of [1280, 390, 320]) {
      const context = await browser.newContext({ baseURL: site, javaScriptEnabled: false, viewport: { width, height: 844 } })
      try {
        const page = await context.newPage()
        await page.goto('/')
        const links = page.getByTestId('pit-still-role')
        await expect(links).toHaveCount(roles.length)
        await expect(page.getByTestId('pit-bot')).toHaveCount(0)
        expect(await links.evaluateAll((list) => list.map((a) => [a.getAttribute('href'), a.getAttribute('aria-label')]))).toEqual(roles.map((role) => [`/squads/${squad}`, `示例·开发小队 ${names[role]}`]))
        const floor = await pit(page).evaluate((el) => el.getBoundingClientRect().bottom)
        for (const [i, role] of roles.entries()) {
          await (role === bare ? expectBare : expectWorn)(links.nth(i), role)
          const box = await links.nth(i).boundingBox()
          expect(box.x).toBeGreaterThanOrEqual(0)
          expect(box.x + box.width).toBeLessThanOrEqual(width)
          expect(box.width).toBeGreaterThanOrEqual(44)
          expect(box.height).toBeGreaterThanOrEqual(44)
          expect(box.y + box.height).toBeLessThanOrEqual(floor + 4)
        }
        await links.nth(1).click()
        await expect(page).toHaveURL(/\/squads\/dev-team$/)
      } finally { await context.close() }
    }
  })

  for (const width of [1280, 390, 320]) for (const motion of ['reduce', 'no-preference']) {
    test(`${width} ${motion}：七个岗位各一只、按各自穿戴、点一下直达；货架上的照旧出名片`, async ({ page }) => {
      const errors = []
      page.on('console', (message) => { if (/hydration/i.test(message.text())) errors.push(message.text()) })
      page.on('pageerror', (error) => errors.push(error.message))
      await page.emulateMedia({ reducedMotion: motion })
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/')
      await settled(page)
      // 静态那排换掉了，只剩一套能点的。
      await expect(page.getByTestId('pit-still')).toHaveCount(0)
      const slugs = await page.locator('.pit-body').evaluateAll((els) => els.map((el) => el.dataset.slug))
      expect(new Set(slugs).size).toBe(slugs.length)
      expect(slugs.filter((slug) => slug.includes('/')).sort()).toEqual(roles.map((role) => `${squad}/${role}`).sort())
      expect(await overflow(page)).toBeLessThanOrEqual(0)
      for (const role of roles) {
        await expect(shades(ball(page, role))).toHaveCount(role === bare ? 0 : 1)
        await expect(entry(page, role)).toHaveAttribute('href', `/squads/${squad}`)
        const box = await entry(page, role).boundingBox()
        expect(box.x).toBeGreaterThanOrEqual(-1)
        expect(box.x + box.width).toBeLessThanOrEqual(width + 1)
      }
      await allWorn(pit(page))
      // 货架数量不变，旧 Bot 仍是名片。
      await expect(page.getByTestId('bot-card')).toHaveCount(4)
      const shelf = page.locator(`.pit-body[data-slug="${plain}"]`)
      await shelf.getByTestId('pit-bot').click()
      await expect(shelf.getByTestId('pit-card').locator('a')).toHaveAttribute('href', `/bots/${plain}`)
      await expect(page).toHaveURL((url) => url.pathname === '/')
      await page.keyboard.press('Escape')
      await page.mouse.move(2, 200)
      await settled(page)
      for (const role of roles) {
        await entry(page, role).click()
        await expect(page).toHaveURL(/\/squads\/dev-team$/)
        await expect(page.locator('h1')).toHaveText('示例·开发小队')
        await page.goBack()
        await settled(page)
      }
      expect(errors).toEqual([])
    })
  }

  test('键盘：方向键走得到七个岗位，走到报名字和职责，回车直达', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1280, height: 844 })
    await page.goto('/')
    await settled(page)
    await expect(page.locator('[data-testid="pit-bot"][tabindex="0"]')).toHaveCount(1)
    await page.locator('[data-testid="pit-bot"][tabindex="0"]').focus()
    const here = () => page.evaluate(() => document.activeElement?.closest('.pit-body')?.dataset.slug)
    const seen = new Set([await here()])
    for (const key of ['ArrowLeft', 'ArrowRight']) for (let i = 0; i < 12; i++) { await page.keyboard.press(key); seen.add(await here()) }
    for (const role of roles) expect([...seen]).toContain(`${squad}/${role}`)
    while (!(await here()).startsWith(`${squad}/`)) await page.keyboard.press('ArrowLeft')
    const role = (await here()).split('/')[1]
    await expect(page.locator('.bz-sr-only[role="status"]').first()).toContainText(`示例·开发小队 ${names[role]}`)
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/squads\/dev-team$/)
  })

  test('悬停出名片（职责、进小队页）；拖一下松手不算点；从详情页退回来照样在', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 844 })
    await page.goto('/')
    await settled(page)
    const lead = entry(page, 'dev-lead')
    await lead.hover()
    const tip = ball(page, 'dev-lead').getByTestId('pit-card')
    await expect(tip).toContainText('示例总管')
    await expect(tip).toContainText('接活、派人，最后逐条对账')
    await expect(tip.locator('a')).toHaveAttribute('href', `/squads/${squad}`)
    const box = await lead.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 60, y - 160, { steps: 12 })
    await expect(lead).toHaveClass(/is-held/)
    await page.mouse.up()
    await page.waitForTimeout(300)
    await expect(page).toHaveURL((url) => url.pathname === '/')
    await page.mouse.move(2, 200)
    await settled(page)
    await lead.click()
    await expect(page).toHaveURL(/\/squads\/dev-team$/)
    await page.goBack()
    await settled(page)
    for (const role of roles) await expect(entry(page, role)).toBeVisible()
  })

  test('接管页面时焦点停在静态入口上：交给同一个岗位的球', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    let release
    const gate = new Promise((done) => { release = done })
    await page.route('**/assets/**/*.js', async (route) => { await gate; await route.continue() })
    await page.goto('/', { waitUntil: 'commit' })
    await page.getByTestId('pit-still-role').nth(2).focus()
    release()
    await settled(page)
    await expect(entry(page, 'dev-coder')).toBeFocused()
  })
})
