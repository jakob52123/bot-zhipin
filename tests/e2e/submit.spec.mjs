import { test, expect } from '@playwright/test'
import { readFileSync, mkdirSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { makeWebSubmissionLink } from '../../scripts/make-submission-link.mjs'
import { encode, pack, unpack } from '../../scripts/submission/bundle.mjs'
import { submitPrompt, SITE } from '../../site/.vitepress/meta.mjs'

// 与 CLI 完全同一份包；只写 CLI 自己的 mktemp 副本，fixtures 不修改。
const source = makeWebSubmissionLink('tests/fixtures/bots/demo-prd-reviewer')
const slug = 'demo-prd-reviewer'
const contextData = JSON.parse(readFileSync('site/public/api-data/submit-context.json', 'utf8'))
const context = { ...contextData, index: [] }
const goodResult = { ok: true, slug, update: false, pr: { number: 7, url: `${SITE.repo}/pull/7` }, liveUrl: `/bots/${slug}`, warnings: [] }
const errors = [
  { file: `bots/${slug}/bot.yaml`, where: 'quotaCost', problem: '缺少额度消耗', fix: '补上真实额度消耗。' },
  { file: `bots/${slug}/DESIGN.md`, where: '正文', problem: '正文不足', fix: '补上真实使用情况。' },
]
function bundle(change) { const b = unpack(source.bundle); change(b); return pack(b) }
const invalid = bundle((b) => { b.files[`bots/${slug}/bot.yaml`] = b.files[`bots/${slug}/bot.yaml`].replace(/^quotaCost:.*\n/m, '') })
// 第 43 条之前的 AI 可能还会在设计说明里引用截图：现在要在第①步报错，而不是给一个放图的位置。
const withShotRef = bundle((b) => { b.files[`bots/${slug}/DESIGN.md`] += '\n![评审结果](screenshots/review-result.png)\n'; b.screenshots = ['review-result.png'] })
const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText())

async function mock(page, options = {}) {
  const control = { user: options.loggedOut ? null : { id: 1, login: 'demo' }, state: 'waiting_review', submitError: null, holdSubmit: false, stale: false, ...options }
  const hits = { shots: [], submissions: [], statuses: 0, click: 0, stats: 0 }
  // 拒绝一切非本地请求（包括头像、外链、真实 GitHub）。
  await page.context().route('**/*', (r) => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort())
  await page.route('**/api-data/submit-context.json', (r) => control.noContext ? r.fulfill({ status: 503, body: '' }) : r.fulfill({ json: control.context || context }))
  await page.route('**/api/**', async (r) => {
    const path = new URL(r.request().url()).pathname
    if (path === '/api/events') return r.fulfill({ status: 204 })
    if (path === '/api/auth/me') return r.fulfill(control.user ? { json: { ok: true, ...control.user } } : { status: 401, json: { error: 'unauthenticated' } })
    if (path === '/api/auth/start') return r.fulfill({ contentType: 'text/html', body: '<p>模拟登录页</p>' })
    if (path === '/api/auth/logout') { control.user = null; return r.fulfill({ status: 204 }) }
    if (path === '/api/click') { hits.click++; return r.fulfill({ json: { ok: true } }) }
    if (path === '/api/stats') { hits.stats++; return r.fulfill({ json: { ok: true, heat: {} } }) }
    // 投稿页不再上传截图（第 43 条）：只记次数，断言永远为 0。
    if (path === '/api/submit/screenshot') { hits.shots.push(1); return r.fulfill({ status: 410, json: { error: 'gone' } }) }
    if (path === '/api/submit/status') {
      hits.statuses++
      if (control.stale) return r.abort()
      return r.fulfill({ json: { ok: true, state: control.state, slug, url: goodResult.pr.url, liveUrl: control.state === 'live' ? goodResult.liveUrl : null } })
    }
    if (path === '/api/submit') {
      hits.submissions.push(r.request().postDataJSON())
      if (control.holdSubmit) return
      if (control.submitError === 'network') return r.abort()
      if (control.submitError) return r.fulfill(control.submitError)
      return r.fulfill({ json: goodResult })
    }
    return r.fulfill({ status: 404, json: { error: 'not_found' } })
  })
  return { control, hits }
}
async function open(page, input = source.token, suffix = '') {
  await page.goto(`/submit${suffix}#${input.startsWith('BZB1:') ? input : encode(input)}`)
  await expect(page.getByTestId([invalid, withShotRef].includes(input) ? 'validation-errors' : 'validation-ok')).toBeVisible()
}
async function ready(page) { await open(page); await page.getByTestId('license-checkbox').check() }
// 首屏的链接框常驻（没有折叠区和「读取」按钮）。单行：填进去按回车；多行投稿包：单行框会吃掉换行，第一批先走「粘贴」按钮从剪贴板原样读，真实 paste 事件在第二批接上。
async function sendLink(page, text) {
  if (!text.includes('\n')) { await page.getByTestId('paste-input').fill(text); await page.getByTestId('paste-input').press('Enter'); return }
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin })
  await page.evaluate((value) => navigator.clipboard.writeText(value), text); await page.getByTestId('paste-clipboard').click()
}
async function paste(page, text) { await page.goto('/submit'); await sendLink(page, text) }
const apiError = (error, extra = {}, status = 400) => ({ status, json: { error, message: '不应直接显示的服务器原文', ...extra } })

// §16.1–5：指南 / 剪贴板 / 入口 / 焦点。
test('01 指南：提示词逐字一致、一个 h1、空输入回车只聚焦不读取', async ({ page }) => {
  await mock(page); await page.goto('/submit')
  await expect(page.getByTestId('guide')).toBeVisible(); await expect(page.getByTestId('submit-prompt')).toHaveText(submitPrompt()); await expect(page.locator('h1')).toHaveCount(1)
  await page.getByTestId('paste-input').fill('   '); await page.getByTestId('paste-input').press('Enter'); await expect(page.getByTestId('guide')).toBeVisible(); await expect(page.getByTestId('paste-input')).toBeFocused()
})
test('02a 复制成功 1.8 秒恢复、单一播报', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL }); await mock(page); await page.goto('/submit')
  await page.getByTestId('copy-submit-prompt').click(); expect(await clipboard(page)).toBe(submitPrompt()); await expect(page.getByTestId('copy-submit-prompt')).toHaveText('已复制 ✓')
  await expect(page.locator('.submit-page [aria-live]')).toHaveCount(1); await expect(page.locator('.submit-page [aria-live]')).toHaveText('已复制投稿提示词')
  // 1.8 秒后回到描边的「复制」，读屏名字一直是完整的「复制投稿提示词」
  await expect(page.getByTestId('copy-submit-prompt')).toHaveText('复制', { timeout: 2500 }); await expect(page.getByTestId('copy-submit-prompt')).toHaveAccessibleName('复制投稿提示词')
})
test('02b 剪贴板被拒：全选、Esc / 遮罩关闭与还焦点', async ({ page }) => {
  await mock(page); await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('拒绝')) } })); await page.goto('/submit')
  for (const method of ['escape', 'backdrop']) {
    await page.getByTestId('copy-submit-prompt').click(); const dialog = page.getByTestId('submit-prompt-fallback'); const input = dialog.locator('textarea')
    await expect(input).toHaveValue(submitPrompt()); await expect(input).toBeFocused(); expect(await input.evaluate((el) => el.selectionEnd - el.selectionStart)).toBe(submitPrompt().length)
    if (method === 'escape') await page.keyboard.press('Escape'); else await page.mouse.click(3, 3)
    await expect(dialog).toHaveCount(0); await expect(page.getByTestId('copy-submit-prompt')).toBeFocused()
  }
})
// 首屏改版（第一批）：一条竖线串起提示词 → AI → 链接框 → 货架空位；不写说明，靠画面区分状态。
const centerX = (locator) => locator.evaluate((el) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2 })
test('@guide-layout 首屏只留标题、提示词卡、竖线上的三样和底链；唯一实心按钮是复制', async ({ page }) => {
  await mock(page); await page.goto('/submit'); const guide = page.getByTestId('guide')
  await expect(guide).toHaveAttribute('data-state', 'idle')
  await expect(page.locator('h1')).toHaveText('把你的 Bot 挂上货架'); await expect(page.locator('.submit-intro p')).toHaveCount(0)
  for (const gone of ['guide-steps', 'paste-submit']) await expect(page.getByTestId(gone)).toHaveCount(0)
  await expect(guide.locator('details, summary, h2, h3')).toHaveCount(0); await expect(guide).not.toContainText('已经上架'); await expect(guide).not.toContainText('熟悉 git')
  // 页面上看得见的字：提示词、按钮上的「复制」「粘贴」、三个 AI 小标签、文件名
  await expect(page.getByTestId('copy-submit-prompt')).toHaveText('复制'); await expect(page.getByTestId('paste-clipboard')).toHaveText('粘贴')
  await expect(page.getByTestId('paste-input')).toHaveAttribute('placeholder', `${SITE.url}/submit#BZB1:…`); await expect(page.getByTestId('paste-input')).toBeVisible()
  const link = page.getByTestId('contributing-link'); await expect(link).toContainText('CONTRIBUTING.md'); await expect(link).toHaveAttribute('href', `${SITE.repo}/blob/${SITE.branch}/CONTRIBUTING.md`)
  await expect(link).toHaveAccessibleName(/CONTRIBUTING\.md.*PR.*新标签页/)
  await expect(page.locator('.submit-page .bz-btn.primary:visible')).toHaveCount(1); await expect(page.getByTestId('copy-submit-prompt')).toHaveClass(/primary/)
  // 每个按钮和输入框都有读屏名字
  for (const el of await guide.locator('button, input').all()) expect((await el.getAttribute('aria-label') || '').length).toBeGreaterThan(1)
  await expect(page.getByTestId('guide-slot')).toBeVisible()
})
for (const [width, dark] of [[1440, false], [1440, true], [390, false], [390, true]]) test(`@guide-layout ${width}px ${dark ? '深' : '浅'}色：中轴对齐、两翼真 Bot、无横向滚动`, async ({ page }) => {
  await mock(page); await page.setViewportSize({ width, height: 900 }); await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' }); await page.goto('/submit')
  const axis = await centerX(page.getByTestId('copy-submit-prompt'))
  for (const el of [page.locator('#submit-title'), page.locator('.submit-guide-card'), page.locator('.submit-guide-ai'), page.getByTestId('paste-box'), page.getByTestId('guide-slot')]) expect(Math.abs(await centerX(el) - axis)).toBeLessThanOrEqual(1)
  expect(Math.abs(axis - width / 2)).toBeLessThanOrEqual(1); await overflow(page)
  // 小样本货架（测试构建只有三只）：空位两边都有人，用的是站里的活体头像
  const bots = page.locator('[data-testid="guide-shelf-bot"]:visible')
  const sides = await bots.evaluateAll((list, axis) => list.map((el) => el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2 < axis ? 'left' : 'right'), axis)
  expect(sides).toContain('left'); expect(sides).toContain('right'); await expect(bots.first().getByTestId('live-bot')).toHaveCount(1)
})
test('@guide-layout 货架上的 Bot 一直看着空位，不跟鼠标', async ({ page }) => {
  await mock(page); await page.setViewportSize({ width: 1440, height: 900 }); await page.goto('/submit'); await expect(page.getByTestId('guide-slot')).toBeVisible()
  for (const [x, y] of [[10, 10], [1430, 890], [720, 450]]) await page.mouse.move(x, y, { steps: 4 })
  await page.waitForTimeout(300)
  const follow = await page.locator('[data-testid="guide-shelf-bot"] [data-testid="live-bot"]').evaluateAll((list) => list.map((el) => el.getAttribute('data-follow')))
  expect(follow.length).toBeGreaterThan(0); expect(follow.every((value) => value !== 'pointer')).toBe(true)
})
test('@guide-layout 复制后：线灌橙、AI 亮起并浮出三家、按钮 1.8 秒后变描边「复制」，不回到实心', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL }); await mock(page); await page.setViewportSize({ width: 1440, height: 900 }); await page.goto('/submit')
  const guide = page.getByTestId('guide'), copy = page.getByTestId('copy-submit-prompt'), tags = page.locator('.submit-guide-tags')
  await expect(tags).toHaveCSS('opacity', '0')
  await copy.click(); await expect(guide).toHaveAttribute('data-state', 'copied'); await expect(copy).toHaveText('已复制 ✓'); await expect(copy).not.toHaveClass(/primary/)
  await expect(tags).toHaveCSS('opacity', '1'); await expect(tags).toContainText('Grok Bot'); await expect(tags).toContainText('Codex'); await expect(tags).toContainText('Claude Code')
  await expect(page.locator('.submit-guide-ai')).toHaveCSS('border-top-color', await page.evaluate(() => { const probe = document.createElement('i'); probe.style.color = 'var(--bz-flame)'; document.querySelector('.submit-page').append(probe); const value = getComputedStyle(probe).color; probe.remove(); return value }))
  await expect(copy).toHaveText('复制', { timeout: 2500 }); await expect(copy).not.toHaveClass(/primary/); await expect(guide).toHaveAttribute('data-state', 'copied')
  await expect(page.locator('.submit-page .bz-btn.primary:visible')).toHaveCount(0)
})
test('@guide-layout 复制被拒不往下走；「粘贴」读不到剪贴板就把光标放进框里；回车读取进入原流程', async ({ page }) => {
  await mock(page); await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('拒绝')), readText: () => Promise.reject(new Error('拒绝')) } })); await page.goto('/submit')
  await page.getByTestId('copy-submit-prompt').click(); await expect(page.getByTestId('submit-prompt-fallback')).toBeVisible(); await page.keyboard.press('Escape')
  await expect(page.getByTestId('guide')).toHaveAttribute('data-state', 'idle'); await expect(page.getByTestId('copy-submit-prompt')).toHaveClass(/primary/)
  await page.getByTestId('paste-clipboard').click(); await expect(page.getByTestId('paste-input')).toBeFocused(); await expect(page.getByTestId('guide')).toBeVisible()
  await page.getByTestId('paste-input').fill(source.url); await page.getByTestId('paste-input').press('Enter'); await expect(page.getByTestId('validation-ok')).toBeVisible()
})
test('@guide-layout 「粘贴」按钮读到剪贴板原文就读取', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL }); await mock(page); await page.goto('/submit')
  await page.evaluate((value) => navigator.clipboard.writeText(value), source.url); await page.getByTestId('paste-clipboard').click(); await expect(page.getByTestId('validation-ok')).toBeVisible()
})
test('03 令牌 1 秒内读出、清 hash、刷新恢复与重置', async ({ page }) => {
  await mock(page); await page.goto(`/submit#${source.token}`); await expect(page.getByTestId('validation-ok')).toContainText('示例·PRD 评审员', { timeout: 1000 }); expect(await page.evaluate(() => location.hash)).toBe('')
  await page.reload(); await expect(page.getByTestId('validation-ok')).toBeVisible(); await expect(page.getByTestId('resume-notice')).toBeVisible(); await page.getByTestId('bundle-reset').click(); await expect(page.getByTestId('guide')).toBeVisible()
})
test('04a 粘贴完整链接和带围栏令牌', async ({ page }) => {
  await mock(page); await paste(page, source.url); await expect(page.getByTestId('validation-ok')).toBeVisible(); await page.reload(); await page.getByTestId('bundle-reset').click()
  await sendLink(page, '```text\n' + source.token + '\n```'); await expect(page.getByTestId('validation-ok')).toBeVisible()
})
test('04b 坏令牌：原因、AI 复制和重新粘贴焦点', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL }); await mock(page); await paste(page, 'BZB1:xxxx')
  await expect(page.getByTestId('bundle-error-reason')).toContainText('没复制完整'); await expect(page.locator('#bundle-error-title')).toBeFocused(); await page.getByTestId('bundle-error-copy').click(); expect(await clipboard(page)).toContain('make-submission-link')
  await expect(page.getByTestId('preview')).toHaveCount(0); await page.getByRole('button', { name: '重新粘贴' }).click(); await expect(page.getByTestId('paste-input')).toBeFocused()
})
test('05 缺 quotaCost：四项诊断、复制 CLI 格式、摘要焦点', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL }); await mock(page); await paste(page, invalid)
  await expect(page.locator('#check-summary')).toContainText('处要改'); await expect(page.locator('#check-summary')).toBeFocused()
  for (const label of ['位置', '问题', '改法']) await expect(page.getByTestId('validation-error-item').first()).toContainText(label)
  await page.getByTestId('copy-errors').click(); expect(await clipboard(page)).toMatch(/^投稿页检查没通过/); expect(await clipboard(page)).toContain('✗ bots/'); await expect(page.getByTestId('step-submit')).toBeVisible()
})
test('06 预览按钮无 href、无点击和热度请求', async ({ page }) => {
  const { hits } = await mock(page); await open(page)
  for (const id of ['btn-import', 'btn-prompt']) { const button = page.getByTestId('preview-card').getByTestId(id); await expect(button).toHaveAttribute('aria-disabled', 'true'); await expect(button).not.toHaveAttribute('href'); await button.dispatchEvent('click') }
  await expect(page.getByTestId('preview-actions-note')).toHaveText('上架后可用'); expect(hits.click).toBe(0); expect(hits.stats).toBe(0); await expect(page.locator('a[href="https://x.ai/bot/demo-prd-reviewer-000"]')).toHaveCount(0)
})
test('07 详情预览不嵌套 main/h1、源码不链接、没有截图区', async ({ page }) => {
  await mock(page); await open(page); await page.getByTestId('preview-tab-detail').click(); const detail = page.getByTestId('preview-detail')
  await expect(detail).toBeVisible(); await expect(detail.locator('main, h1')).toHaveCount(0); await expect(detail.getByTestId('section-skills').locator('a')).toHaveCount(0); await expect(detail).toContainText('上架后可查看源码'); await expect(detail.getByTestId('section-screenshots')).toHaveCount(0); await expect(detail).not.toContainText('待放入'); await expect(page.locator('.submit-page [aria-live]')).toHaveCount(1)
})
for (const dark of [false, true]) test(`预览切换：${dark ? '深' : '浅'}色选中块跟随标签且文字对比度达标`, async ({ page }) => {
  await mock(page); await page.setViewportSize({ width: 1280, height: 900 }); await open(page)
  await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), dark)
  for (const tab of ['detail', 'card']) {
    const button = page.getByTestId(`preview-tab-${tab}`)
    const other = page.getByTestId(`preview-tab-${tab === 'detail' ? 'card' : 'detail'}`)
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(other).toHaveAttribute('aria-pressed', 'false')
    // ::after 是真实选中块，不能只断言 aria-pressed 或 data-sort。
    // 用计算样式推算滑块中心，并等待滑动和文字颜色过渡完成。
    await expect(async () => {
      const metrics = await button.evaluate((el) => {
        const track = el.closest('.sort-controls'), block = getComputedStyle(track, '::after')
        const trackRect = track.getBoundingClientRect(), buttonRect = el.getBoundingClientRect()
        const transform = new DOMMatrixReadOnly(block.transform === 'none' ? undefined : block.transform)
        const center = trackRect.left + track.clientLeft + parseFloat(block.left) + parseFloat(block.width) / 2 + transform.m41
        const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')
        const lum = (color) => {
          ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1)
          const c = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((x) => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4 })
          return c[0] * .2126 + c[1] * .7152 + c[2] * .0722
        }
        const color = getComputedStyle(el).color, background = block.backgroundColor
        const foregroundLum = lum(color), backgroundLum = lum(background)
        return {
          offset: Math.abs(center - (buttonRect.left + buttonRect.width / 2)),
          contrast: (Math.max(foregroundLum, backgroundLum) + .05) / (Math.min(foregroundLum, backgroundLum) + .05),
          color, background, content: block.content,
        }
      })
      expect(metrics.content).not.toBe('none')
      expect(metrics.offset).toBeLessThanOrEqual(4)
      expect(metrics.contrast).toBeGreaterThanOrEqual(4.5)
      expect(metrics.color).toBe('rgb(255, 255, 255)')
      expect(metrics.background).toBe('rgb(20, 20, 24)')
    }).toPass({ timeout: 5000 })
    await expect(page.getByTestId(`preview-${tab}`)).toBeVisible()
  }
})
test('详情预览桌面溢出显示滚动提示，滚到底隐藏', async ({ page }) => {
  await mock(page); await page.setViewportSize({ width: 1280, height: 900 }); await open(page)
  await page.getByTestId('preview-tab-detail').click()
  const hint = page.getByTestId('preview-scroll-hint')
  const scroll = page.locator('.submit-preview-scroll')
  await expect(hint).toBeVisible()
  await expect(hint).toHaveCSS('pointer-events', 'none')
  await scroll.evaluate(el => { el.scrollTop = el.scrollHeight })
  await expect(hint).not.toBeVisible()
  await scroll.evaluate(el => { el.scrollTop = 0 })
  await expect(hint).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(hint).not.toBeVisible()
  await page.setViewportSize({ width: 1280, height: 10000 })
  await expect(hint).not.toBeVisible()
})
test('08 手机折叠、平板展开、桌面 sticky、名字切详情', async ({ page }) => {
  await mock(page); await page.setViewportSize({ width: 390, height: 844 }); await open(page); await expect(page.getByTestId('preview-toggle')).toHaveAttribute('aria-expanded', 'false'); await page.getByTestId('preview-toggle').click(); await expect(page.getByTestId('preview-toggle')).toHaveAttribute('aria-expanded', 'true')
  await page.getByTestId('preview-card').getByTestId('detail-link').click(); await expect(page.getByTestId('preview-detail')).toBeVisible()
  await page.setViewportSize({ width: 768, height: 900 }); await page.reload(); await expect(page.getByTestId('preview-toggle')).toHaveAttribute('aria-expanded', 'true')
  await page.setViewportSize({ width: 1280, height: 900 }); await expect(page.getByTestId('preview-toggle')).not.toBeVisible(); await expect(page.getByTestId('preview')).toHaveCSS('position', 'sticky')
})
test('09 未登录、注册链接、跳转前暂存', async ({ page }) => {
  await mock(page, { loggedOut: true }); await open(page); await expect(page.getByTestId('submit-blockers')).toContainText('还没登录'); await expect(page.getByTestId('signup-link')).toHaveAttribute('href', 'https://github.com/signup')
  expect(await page.evaluate(() => sessionStorage.getItem('bz-submit'))).toContain('BOT-ZHIPIN-BUNDLE v1'); await page.getByTestId('login-button').click(); await expect(page).toHaveURL(/\/api\/auth\/start$/)
})
test('10 已登录、回跳聚焦授权勾选框和播报', async ({ page }) => {
  await mock(page); await open(page, source.token, '?login=ok'); await expect(page.getByTestId('user-login')).toHaveText('@demo'); await expect(page.getByTestId('step-login')).toHaveAttribute('data-state', 'done'); await expect(page.getByTestId('license-checkbox')).toBeFocused(); await expect(page.locator('.submit-page [aria-live]')).toHaveText('已登录为 @demo')
})
for (const [kind, text] of [['cancelled', '取消了登录'], ['failed', '没成功'], ['expired', '过期了']]) test(`11 登录 ${kind} 参数被清除`, async ({ page }) => {
  await mock(page, { loggedOut: true }); await open(page, source.token, '?login=' + kind); await expect(page.getByTestId('login-notice')).toHaveAttribute('data-kind', kind); await expect(page.getByTestId('login-notice')).toContainText(text); expect(await page.evaluate(() => location.search)).toBe('')
})
test('17 同 slug 新包：提示已更新', async ({ page }) => {
  await mock(page); await open(page)
  const revised = bundle((b) => { b.files[`bots/${slug}/DESIGN.md`] += '\n补充：本轮增加了对边界的说明。\n' }); await open(page, revised); await expect(page.getByTestId('resume-notice')).toContainText('投稿包已更新。'); await expect(page.getByTestId('resume-notice')).not.toContainText('截图')
})
test('18 未授权按钮可聚焦、点击定位勾选框', async ({ page }) => {
  await mock(page); await open(page); await expect(page.getByTestId('submit-button')).toHaveAttribute('aria-disabled', 'true'); await expect(page.getByTestId('submit-blockers')).toContainText('还没勾选授权'); await page.getByTestId('submit-button').dispatchEvent('click'); await expect(page.getByTestId('license-checkbox')).toBeFocused()
})
test('19 提交正文、结果焦点、10秒轮询到 live 停止、刷新恢复', async ({ page }) => {
  const { control, hits } = await mock(page); await ready(page); await page.clock.install(); await page.getByTestId('submit-button').click(); await expect(page.getByTestId('submit-result')).toBeVisible(); await expect(page.locator('#result-title')).toBeFocused(); await expect(page.locator('[data-step="pr"]')).toHaveAttribute('data-state', 'done'); await expect(page.getByTestId('pr-link')).toHaveAttribute('href', goodResult.pr.url)
  expect(hits.submissions[0]).toEqual({ bundle: source.bundle, license: true }); expect(hits.shots).toHaveLength(0); await page.clock.runFor(10000); await expect.poll(() => hits.statuses).toBe(1); control.state = 'live'; await page.clock.runFor(10000); await expect(page.locator('[data-step="live"]')).toHaveAttribute('data-state', 'done'); await expect(page.getByTestId('live-link')).toHaveAttribute('href', `/bots/${slug}`); await page.clock.runFor(20000); expect(hits.statuses).toBe(2)
  await page.reload(); await expect(page.getByTestId('submit-result')).toBeVisible(); await page.getByTestId('submit-another').click(); await expect(page.getByTestId('guide')).toBeVisible()
})
test('20 服务端 422 两条诊断回①及焦点', async ({ page }) => {
  await mock(page, { submitError: apiError('invalid', { errors }, 422) }); await ready(page); await page.getByTestId('submit-button').click(); await expect(page.getByTestId('step-check')).toHaveAttribute('data-state', 'error'); await expect(page.getByTestId('validation-error-item')).toHaveCount(2); await expect(page.locator('#check-summary')).toBeFocused()
})
test('21 429 Retry-After 90 倒计时到期恢复', async ({ page }) => {
  await mock(page, { submitError: { ...apiError('rate_limited', {}, 429), headers: { 'Retry-After': '90' } } }); await ready(page); await page.clock.install(); await page.getByTestId('submit-button').click(); await expect(page.getByTestId('submit-error')).toHaveAttribute('data-code', 'rate_limited'); await expect(page.getByTestId('retry-countdown')).toContainText('分钟'); await expect(page.getByTestId('submit-button')).toHaveAttribute('aria-disabled', 'true'); await page.clock.runFor(91000); await expect(page.getByTestId('submit-button')).toHaveAttribute('aria-disabled', 'false')
})
for (const code of ['slug_taken', 'pr_limit', 'github_error', 'submit_disabled']) test(`22 ${code} 文案与下一步`, async ({ page }) => {
  await mock(page, { submitError: apiError(code, { requestId: 'test1234', pulls: [{ number: 9, url: `${SITE.repo}/pull/9`, slug: 'pending-bot' }] }, code === 'submit_disabled' ? 503 : 400) }); await ready(page); await page.getByTestId('submit-button').click(); await expect(page.getByTestId('submit-error')).toHaveAttribute('data-code', code); await expect(page.getByTestId('submit-error')).not.toContainText('不应直接显示的服务器原文')
  if (code === 'github_error') await expect(page.getByTestId('request-id')).toContainText('test1234')
  if (code === 'pr_limit') await expect(page.getByTestId('submit-error')).toContainText('pending-bot · PR #9')
  if (code === 'submit_disabled') await expect(page.getByTestId('issue-fallback')).toHaveAttribute('href', new RegExp('^' + SITE.repo + '/issues/new\\?template=submit-bot.yml'))
})
test('23 微信复制链接包含令牌，关闭本标签页记忆；飞书不拦', async ({ browser, baseURL }) => {
  for (const ua of ['MicroMessenger', 'Lark Feishu']) {
    const ctx = await browser.newContext({ baseURL, userAgent: ua, permissions: ['clipboard-read', 'clipboard-write'] })
    try { const page = await ctx.newPage(); await mock(page); await open(page); if (ua === 'MicroMessenger') { await expect(page.getByTestId('inapp-warning')).toBeVisible(); await page.getByTestId('inapp-copy-link').click(); expect(await clipboard(page)).toContain('/submit#BZB1:'); await page.getByTestId('inapp-dismiss').click(); await page.reload() } await expect(page.getByTestId('inapp-warning')).toHaveCount(0) } finally { await ctx.close() }
  }
})
for (const width of [1280, 768, 390, 320]) test(`24 ${width}px 所有主要状态无横向滚动`, async ({ page }) => {
  await mock(page); await page.setViewportSize({ width, height: 900 }); await page.goto('/submit'); await overflow(page); await open(page); await overflow(page)
  if (width < 768) await page.getByTestId('preview-toggle').click(); await page.getByTestId('preview-tab-detail').click(); await overflow(page); await page.getByTestId('license-checkbox').check(); await page.getByTestId('submit-button').click(); await expect(page.getByTestId('submit-result')).toBeVisible(); await overflow(page)
})
async function overflow(page) { expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true) }
async function targets(page, minimum) {
  for (const button of await page.locator('.submit-page button, .submit-page a.shelf-button, .submit-page [role="button"]').all()) if (await button.isVisible()) expect(await button.evaluate((el) => (el.closest('.sort-controls, .bz-seg') || el).getBoundingClientRect().height)).toBeGreaterThanOrEqual(minimum) // v5：分段控件整条算一个点按高度，每一项的点按范围撑满整条
}
test('25 桌面可见控件 ≥40px；键盘顺序①→预览→②→③', async ({ page }) => {
  await mock(page, { loggedOut: true }); await open(page); await targets(page, 40)
  await page.getByTestId('preview-tab-detail').focus(); await page.keyboard.press('Tab'); await expect(page.getByTestId('preview-card').getByTestId('avatar')).toBeFocused()
  await page.getByTestId('preview-card').getByTestId('btn-prompt').focus(); await page.keyboard.press('Tab'); await expect(page.getByTestId('login-button')).toBeFocused()
  await page.getByTestId('submit-button').dispatchEvent('click'); await expect(page.getByTestId('login-button')).toBeFocused()
})
for (const dark of [false, true]) test(`26 ${dark ? '深' : '浅'}色三级/成功/危险文字对比度`, async ({ page }) => {
  await mock(page); await open(page); await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), dark)
  const ratios = await page.getByTestId('submit-page').evaluate((el) => {
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')
    const lum = (color) => { ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); const c = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((x) => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4 }); return c[0] * .2126 + c[1] * .7152 + c[2] * .0722 }
    return ['--bz-text-3', '--bz-success-text', '--bz-danger'].map((token) => { const probe = document.createElement('span'); probe.style.color = `var(${token})`; probe.style.background = token === '--bz-danger' ? 'color-mix(in srgb, var(--bz-danger) 8%, var(--bz-paper))' : 'var(--bz-paper)'; el.append(probe); const a = lum(getComputedStyle(probe).color), b = lum(getComputedStyle(probe).backgroundColor); probe.remove(); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05) })
  }); for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(4.5)
})
test('27 减少动效：成功不位移/缩放、头像不跳', async ({ page }) => {
  await mock(page); await page.emulateMedia({ reducedMotion: 'reduce' }); await ready(page); await page.getByTestId('submit-button').click(); await expect(page.getByTestId('submit-result')).toBeVisible(); await page.getByTestId('preview-card').getByTestId('avatar').hover()
  expect(await page.evaluate(() => document.getAnimations().some((a) => a.effect?.getKeyframes().some((f) => f.transform && f.transform !== 'none')))).toBe(false)
})

// 第 43 条：投稿不收截图。
test('43a 投稿页没有放截图这一步：三步走完，不出现选图入口', async ({ page }) => {
  const { hits } = await mock(page); await open(page)
  await expect(page.getByTestId('step-shots')).toHaveCount(0); await expect(page.locator('input[type="file"]')).toHaveCount(0)
  await expect(page.locator('.submit-intro')).not.toContainText('截图'); await expect(page.getByTestId('step-submit').locator('.submit-step-number')).toHaveText('3')
  await expect(page.getByTestId('step-submit')).not.toContainText('截图'); await expect(page.getByTestId('submit-blockers')).not.toContainText('截图')
  await page.getByTestId('license-checkbox').check(); await page.getByTestId('submit-button').click(); await expect(page.getByTestId('submit-result')).toBeVisible()
  await expect(page.getByTestId('submit-result')).not.toContainText('截图'); expect(hits.shots).toHaveLength(0)
})
test('43b 设计说明还引用截图：第①步报「图片引用」并给出删掉的改法，不能提交', async ({ page }) => {
  await mock(page); await open(page, withShotRef)
  const item = page.getByTestId('validation-error-item').filter({ hasText: '图片引用' })
  await expect(item).toHaveCount(1); await expect(item).toContainText('DESIGN.md'); await expect(item).toContainText('删掉这行图片引用')
  await expect(page.getByTestId('submit-button')).toHaveAttribute('aria-disabled', 'true')
})

// 超出 §16 的失效/并发/安全回归。
test('补充：提交时会话过期，提示重新登录并聚焦登录按钮', async ({ page }) => {
  const { control } = await mock(page); await ready(page); control.submitError = apiError('session_expired', {}, 401); await page.getByTestId('submit-button').click(); await expect(page.getByTestId('login-notice')).toHaveAttribute('data-kind', 'expired'); await expect(page.getByTestId('login-notice')).toHaveText('登录过期了，请重新登录。'); await expect(page.getByTestId('login-button')).toBeFocused()
  control.user = { id: 2, login: 'other' }; await page.reload(); await expect(page.getByTestId('user-login')).toHaveText('@other'); await expect(page.getByTestId('login-notice')).toHaveCount(0)
})
test('补充：context 不可用仍单包校验；已有 slug 本人更新 / 别人禁止', async ({ page }) => {
  const { control } = await mock(page, { noContext: true }); await open(page); await expect(page.getByTestId('context-unavailable')).toBeVisible()
  control.noContext = false; control.context = { ...context, index: [{ slug, authorGithub: 'DeMo', addedAt: '2026-11-01' }] }; await page.reload(); await expect(page.getByTestId('submit-button')).toHaveText('提交更新'); await page.getByTestId('preview-tab-detail').click(); await expect(page.getByTestId('preview-detail')).toContainText('2026-11-01')
  control.user = { id: 2, login: 'other' }; await page.reload(); await expect(page.getByTestId('slug-notice')).toContainText('已经被别人用了'); await expect(page.getByTestId('submit-button')).toHaveAttribute('aria-disabled', 'true')
})
test('补充：提交中 inert 和2秒提示，30秒超时恢复', async ({ page }) => {
  await mock(page, { holdSubmit: true }); await ready(page); await page.clock.install(); await page.getByTestId('submit-button').click(); await expect(page.getByTestId('step-check')).toHaveAttribute('inert', ''); await expect(page.getByTestId('step-submit')).toHaveAttribute('inert', ''); await expect(page.getByTestId('preview')).not.toHaveAttribute('inert'); await page.clock.runFor(2100); await expect(page.getByTestId('step-submit')).toContainText('正在创建 PR（合并请求）'); await page.clock.runFor(30000); await expect(page.getByTestId('submit-error')).toHaveAttribute('data-code', 'github_error'); await expect(page.getByTestId('step-submit')).not.toHaveAttribute('inert')
})
test('补充：状态可见性、失败保留状态、closed 后停轮询', async ({ page }) => {
  const { control, hits } = await mock(page); await ready(page); await page.clock.install(); await page.getByTestId('submit-button').click(); await expect(page.getByTestId('submit-result')).toBeVisible()
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')) }); await page.clock.runFor(20000); expect(hits.statuses).toBe(0)
  control.stale = true; await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' }); document.dispatchEvent(new Event('visibilitychange')) }); await expect(page.getByTestId('status-stale')).toBeVisible(); await expect(page.locator('[data-step="review"]')).toHaveAttribute('data-state', 'current')
  control.stale = false; control.state = 'closed'; await page.clock.runFor(10000); await expect(page.locator('[data-step="review"]')).toHaveAttribute('data-state', 'failed'); const count = hits.statuses; await page.clock.runFor(30000); expect(hits.statuses).toBe(count)
})
test('补充：网络连续两次失败出 Issue 备用；长链接明文退路', async ({ page }) => {
  const { control } = await mock(page, { submitError: 'network' }); await ready(page); await page.getByTestId('submit-button').click(); await expect(page.getByTestId('submit-error')).toHaveAttribute('data-code', 'network_error'); await expect(page.getByTestId('issue-fallback')).toHaveCount(0); await page.getByTestId('submit-button').click(); await expect(page.getByTestId('issue-fallback')).toBeVisible()
  control.submitError = apiError('submit_disabled', {}, 503)
  const long = bundle((b) => { b.files[`bots/${slug}/ROLE.md`] += '\n' + Array.from({ length: 1400 }, () => randomBytes(8).toString('hex')).join(' ') })
  await open(page, long); await page.getByTestId('license-checkbox').check(); await page.getByTestId('submit-button').click(); await expect(page.getByTestId('issue-fallback-paste')).toBeVisible(); await expect(page.getByTestId('issue-fallback')).not.toHaveAttribute('href', /bundle=/)
})
test('补充：恶意投稿仅作数据，外链图片不加载、错误字段不做链接', async ({ page }) => {
  await mock(page)
  const evil = bundle((b) => { b.files[`bots/${slug}/DESIGN.md`] += '\n<script>window.__xss=1</script> <img src=x onerror="window.__xss=2"> {{ window.__xss = 3 }} [坏](javascript:alert(1))\n![外图](https://evil.example/track.png)\n# 又一个大标题\n'; b.files[`bots/${slug}/bot.yaml`] = b.files[`bots/${slug}/bot.yaml`].replace('https://x.ai/bot/demo-prd-reviewer-000', 'javascript:alert(1)') })
  await page.goto('/submit#' + encode(evil)); await expect(page.getByTestId('validation-errors')).toBeVisible(); await page.getByTestId('preview-tab-detail').click(); await expect(page.locator('h1')).toHaveCount(1); await expect(page.getByTestId('preview-detail').locator('script, img[onerror], img[src^="https:"]')).toHaveCount(0); await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0); expect(await page.evaluate(() => window.__xss)).toBeUndefined()
})

// 截图存档：真实 UI 状态，route 假后端；不直接修改 Vue 状态或测试专用 UI 开关。
const states = ['guide', 'guide-paste', 'bundle-error', 'invalid', 'valid-logged-out', 'blockers', 'submitting', 'submitted-review', 'submitted-live', 'error-rate-limited', 'error-disabled', 'preview-detail', 'inapp']
const starred = ['guide', 'invalid', 'valid-logged-out', 'submitted-review']
async function screenshotState(page, state) {
  const { control } = await mock(page, { loggedOut: state === 'valid-logged-out' })
  if (state === 'inapp') await page.addInitScript(() => Object.defineProperty(navigator, 'userAgent', { value: 'MicroMessenger' }))
  if (['guide', 'guide-paste', 'bundle-error', 'invalid'].includes(state)) {
    if (state === 'bundle-error' || state === 'invalid') await paste(page, state === 'invalid' ? invalid : 'BZB1:xxxx')
    else { await page.goto('/submit'); if (state === 'guide-paste') await page.getByTestId('paste-input').focus() }
    await expect(page.getByTestId(state === 'bundle-error' ? 'bundle-error' : state === 'invalid' ? 'validation-errors' : 'guide')).toBeVisible(); return
  }
  await open(page)
  if (state === 'preview-detail') { if (await page.getByTestId('preview-toggle').isVisible() && await page.getByTestId('preview-toggle').getAttribute('aria-expanded') === 'false') await page.getByTestId('preview-toggle').click(); await page.getByTestId('preview-tab-detail').click(); return }
  if (['blockers', 'submitting', 'submitted-review', 'submitted-live', 'error-rate-limited', 'error-disabled'].includes(state)) {
    if (state === 'blockers') return
    await page.getByTestId('license-checkbox').check()
    if (state === 'submitting') control.holdSubmit = true
    if (state === 'error-rate-limited') control.submitError = { ...apiError('rate_limited', {}, 429), headers: { 'Retry-After': '90' } }
    if (state === 'error-disabled') control.submitError = apiError('submit_disabled', {}, 503)
    if (state === 'submitted-live') { control.state = 'live'; await page.clock.install() }
    await page.getByTestId('submit-button').click()
    if (state.startsWith('submitted')) { await expect(page.getByTestId('submit-result')).toBeVisible(); if (state === 'submitted-live') { await page.clock.runFor(10000); await expect(page.getByTestId('live-link')).toBeVisible() } }
    else if (state.startsWith('error')) await expect(page.getByTestId('submit-error')).toBeVisible()
    else await expect(page.getByTestId('submit-button')).toHaveText('正在提交…')
  }
}
for (const dark of [false, true]) for (const width of dark ? [1280, 390] : [1280, 768, 390, 320]) for (const state of dark ? starred : states) {
  test(`截图 ${state}-${width}${dark ? '-dark' : ''}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 }); await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' }); await screenshotState(page, state)
    await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); for (const animation of document.getAnimations()) if (animation.effect?.getComputedTiming().iterations !== Infinity) animation.finish() })
    await page.waitForTimeout(350); await overflow(page); mkdirSync('test-results/submit', { recursive: true }); await page.screenshot({ path: `test-results/submit/${state}-${width}${dark ? '-dark' : ''}.png`, fullPage: true, animations: 'disabled' })
  })
}
