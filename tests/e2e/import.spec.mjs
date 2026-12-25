import { test, expect } from '@playwright/test'
import { installPrompt } from '../../site/.vitepress/meta.mjs'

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
