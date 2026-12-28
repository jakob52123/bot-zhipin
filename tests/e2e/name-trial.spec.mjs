// 名字灰度：默认 fixtures 构建下确认不误伤；真实 bots/ 构建下核对 20 个 Bot 的新旧名、搜索和埋点。
import { test, expect } from '@playwright/test'
import { displayName, originalName } from '../../scripts/lib/bot-name.mjs'
import { TRIAL_NAMES, TRIAL_WAIT_CLASS } from '../../scripts/lib/name-trial.mjs'
import { makeWebSubmissionLink } from '../../scripts/make-submission-link.mjs'
import { encode, pack, unpack } from '../../scripts/submission/bundle.mjs'

const trialSlugs = Object.keys(TRIAL_NAMES)
const noNameZh = ['video-clip-sop', 'weight-coach', 'sweeper', 'memory-keeper']
const card = (page, slug) => page.locator(`[data-testid="bot-card"][data-slug="${slug}"]`)

async function ready(page) {
  await page.waitForFunction(() => document.querySelector('#app')?.__vue_app__)
  await expect.poll(() => page.evaluate((cls) => document.documentElement.classList.contains(cls), TRIAL_WAIT_CLASS)).toBe(false)
}

async function realShelf(request) {
  const catalog = await request.get('/catalog.json')
  if (!catalog.ok()) return false
  const data = await catalog.json()
  return Array.isArray(data.bots) && data.bots.some((bot) => bot.slug === 'dr-eggbot')
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/stats', (route) => route.fulfill({ json: { ok: true, heat: {}, byKind: {}, squads: {} } }))
  await page.route('**/api/click', (route) => route.fulfill({ json: { ok: true, counted: true, heat: 1 } }))
  await page.route('**/api/events', (route) => route.fulfill({ status: 204 }))
  await page.route('**/api/avatar/**', (route) => route.fulfill({ path: 'site/public/apple-touch-icon.png', contentType: 'image/png' }))
})

test('首屏过后去掉 bz-name-wait，非灰度 Bot 不带 bz-name-trial', async ({ page }) => {
  await page.goto('/')
  await ready(page)
  await expect(page.locator('html')).not.toHaveClass(new RegExp(TRIAL_WAIT_CLASS))
  const fixture = page.locator('[data-testid="bot-card"][data-slug="demo-prd-reviewer"]')
  if (await fixture.count()) {
    await expect(fixture.locator('.bz-name-trial')).toHaveCount(0)
    await expect(page.locator('.bz-name-trial')).toHaveCount(0)
  }
})

test('投稿预览不参加名字灰度', async ({ page }) => {
  const slug = 'demo-prd-reviewer'
  const bundle = unpack(makeWebSubmissionLink(`tests/fixtures/bots/${slug}`).bundle)
  const token = encode(pack(bundle))
  await page.context().route('**/*', (route) => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.route('**/api/auth/me', (route) => route.fulfill({ status: 401, json: { error: 'unauthenticated' } }))
  await page.goto(`/submit#${token}`)
  await expect(page.getByTestId('validation-ok')).toBeVisible()
  if (await page.getByTestId('preview-toggle').getAttribute('aria-expanded') === 'false') await page.getByTestId('preview-toggle').click()
  await expect(page.getByTestId('preview-card').locator('.bz-name-trial')).toHaveCount(0)
})

test.describe('真实货架', () => {
  test.beforeEach(async ({ request }) => {
    test.skip(!(await realShelf(request)), '当前构建不是真实 bots/')
  })

  test('?names=old 显示旧名，?names=new 显示新名，四个无 nameZh 的不漏旧名', async ({ page }) => {
    test.setTimeout(120_000)
    for (const slug of trialSlugs) {
      await page.goto(`/bots/${slug}?names=old`, { waitUntil: 'domcontentloaded' })
      await ready(page)
      const heading = page.getByTestId('bot-detail').locator('h1')
      await expect(heading).toContainText(TRIAL_NAMES[slug].old)
      await expect(heading).not.toContainText(TRIAL_NAMES[slug].name)
    }

    for (const slug of trialSlugs) {
      await page.goto(`/bots/${slug}?names=new`, { waitUntil: 'domcontentloaded' })
      await ready(page)
      const heading = page.getByTestId('bot-detail').locator('h1')
      await expect(heading).toContainText(TRIAL_NAMES[slug].name)
      if (noNameZh.includes(slug)) {
        await expect(heading).toHaveText(TRIAL_NAMES[slug].name)
        await expect(heading).not.toContainText(TRIAL_NAMES[slug].old)
        await expect(heading.locator('.bz-name-orig')).toHaveCount(0)
      } else {
        await expect(heading.locator('.bz-name-orig')).toHaveCount(1)
      }
    }
  })

  test('随机模式下同一标签页名字保持一致，刷新也不换', async ({ page }) => {
    await page.goto('/bots/dr-eggbot?names=off')
    await ready(page)
    const first = await page.getByTestId('bot-detail').locator('h1').innerText()
    expect(first.includes('Bot之母') || first.includes('Bot 设计师')).toBe(true)
    await page.reload()
    await ready(page)
    await expect(page.getByTestId('bot-detail').locator('h1')).toHaveText(first)
  })

  test('新旧名字都能搜到，小队也能靠成员新名命中', async ({ page }) => {
    await page.goto('/')
    await ready(page)
    await page.getByTestId('search-trigger').click()
    const input = page.getByTestId('search-input')
    for (const query of ['Bot之母', 'Bot 设计师', '神剪bot', '百搭剪辑', '记忆面包bot', '记忆管家']) {
      await input.fill(query)
      const slug = query === 'Bot之母' || query === 'Bot 设计师' ? 'dr-eggbot'
        : query === '神剪bot' || query === '百搭剪辑' ? 'video-clip-sop' : 'memory-keeper'
      await expect(page.locator(`[data-testid="search-item"][data-slug="${slug}"]`)).toBeVisible()
    }
    await input.fill('催命bot')
    await expect(page.locator('[data-testid="search-squad"][data-slug="one-person-marketing"]')).toBeVisible()
    await input.fill('吆喝bot')
    await expect(page.locator('[data-testid="search-squad"][data-slug="startup-kit"]')).toBeVisible()
  })

  test('货架标题和 catalog 仍用旧名；灰度 Bot 带 bz-name-trial', async ({ page, request }) => {
    await page.goto('/bots/dr-eggbot?names=new')
    await ready(page)
    await expect(page).toHaveTitle(/Bot 设计师/)
    await expect(page.getByTestId('bot-detail').locator('h1')).toContainText('Bot之母')
    await expect(page.locator('.bz-name-trial').first()).toBeVisible()
    const catalog = await (await request.get('/catalog.json')).json()
    const egg = catalog.bots.find((bot) => bot.slug === 'dr-eggbot')
    expect(egg.nameZh).toBe('Bot 设计师')
    expect(displayName(egg)).toBe('Bot 设计师')
    expect(originalName({ name: 'dr eggbot', nameZh: 'Bot之母' })).toBe('dr eggbot')
  })

  test('随机模式详情浏览和导入带 nm，强制预览不带', async ({ page }) => {
    const events = []
    await page.route('**/api/events', (route) => {
      events.push(...route.request().postDataJSON().events)
      return route.fulfill({ status: 204 })
    })
    await page.goto('/bots/dr-eggbot?names=off')
    await ready(page)
    await expect.poll(() => events.filter((event) => event.name === 'page_view' && event.slug === 'dr-eggbot')).toEqual([
      expect.objectContaining({ page: 'bot', props: expect.objectContaining({ nm: expect.stringMatching(/^(new|old)$/) }) }),
    ])

    events.length = 0
    await page.goto('/bots/dr-eggbot?names=new')
    await ready(page)
    await expect.poll(() => events.filter((event) => event.name === 'page_view' && event.slug === 'dr-eggbot').length).toBeGreaterThan(0)
    expect(events.find((event) => event.name === 'page_view' && event.slug === 'dr-eggbot').props).not.toHaveProperty('nm')
  })

  test('小队页成员也换成灰度名', async ({ page }) => {
    await page.goto('/squads/one-person-marketing?names=new')
    await ready(page)
    await expect(page.locator('[data-testid="squad-member"][data-slug="project-manager"]')).toContainText('催命bot')
    await page.goto('/squads/startup-kit?names=new')
    await ready(page)
    await expect(page.locator('[data-testid="squad-member"][data-slug="distro-bot"]')).toContainText('吆喝bot')
  })
})
