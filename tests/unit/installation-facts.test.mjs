import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import YAML from 'yaml'
import { ROOT, loadBot } from '../../scripts/lib/load-bots.mjs'
import { buildBotModel } from '../../scripts/lib/bot-model.mjs'
import { summarizeBot } from '../../scripts/lib/bot-summary.mjs'
import { buildCatalog } from '../../scripts/lib/catalog.mjs'
import { buildAgentData, dataPath } from '../../scripts/lib/agent-data.mjs'
import { renderLlms } from '../../scripts/lib/llms.mjs'
import { checkUpstream, report } from '../../scripts/lib/upstream.mjs'
import { validateModels } from '../../scripts/lib/validate/core.mjs'
import { OPENBOT, LOCAL_FILES } from '../../scripts/lib/platform.mjs'
import { shelfData } from '../../site/.vitepress/data/bots.mjs'
import { installPrompt } from '../../site/.vitepress/meta.mjs'

const REAL = ['love-36-strategies', 'cat-care-assistant', 'video-clip-sop']
const fixtures = join(ROOT, 'tests/fixtures/bots')
const { bots } = shelfData()
const catalog = buildCatalog({ bots })
const catalogBy = new Map(catalog.bots.map((bot) => [bot.slug, bot]))
const { index, files } = buildAgentData({ prompts: [], skills: [], bots: catalog.bots })
const detail = (slug) => files.find((file) => file.path === dataPath('bot', slug))?.data
const indexed = (slug) => index.items.find((item) => item.kind === 'bot' && item.slug === slug)

const filesOf = (slug, dir) => loadBot(slug, dir).files.map((file) => file.rel)
const promptOf = (bot) => installPrompt(bot.slug, bot.platform, bot)

describe('安装提示词按仓库真实文件生成', () => {
  it.each(REAL)('%s 没有 routines.md，提示词完全不提它，网页和机读数据同一条', (slug) => {
    const bot = bots.find((item) => item.slug === slug)
    const names = filesOf(slug)
    const prompt = promptOf(bot)
    expect(names.some((name) => name.endsWith('/ROLE.md'))).toBe(true)
    expect(names.some((name) => name.endsWith('/routines.md'))).toBe(false)
    expect(bot.hasRoutines).toBe(false)
    expect(prompt).toContain('ROLE.md')
    expect(prompt.includes('SKILL.md')).toBe(names.some((name) => name.endsWith('/SKILL.md')))
    expect(prompt).not.toContain('routines.md')
    expect(prompt).not.toContain('定时任务')
    expect(catalogBy.get(slug).installPrompt).toBe(prompt)
    expect(detail(slug).installPrompt).toBe(prompt)
  })

  it('带 routines.md 的样例才写定时任务，并且先建好但不开', () => {
    const model = loadBot('demo-prd-reviewer', fixtures)
    const bot = summarizeBot(model)
    const prompt = promptOf(bot)
    expect(filesOf('demo-prd-reviewer', fixtures).some((name) => name.endsWith('/routines.md'))).toBe(true)
    expect(bot.hasRoutines).toBe(true)
    expect(prompt).toContain('routines.md')
    expect(prompt).toContain('先建好但不开')
    expect(prompt).toContain('SKILL.md')
  })

  it('没有技能、没有日程时，提示词不编造这两样', () => {
    for (const platform of ['Grok Bot', 'OpenBot']) {
      const prompt = installPrompt('fixture', platform, { skills: [], hasRoutines: false })
      expect(prompt).toContain('ROLE.md')
      expect(prompt).not.toContain('SKILL.md')
      expect(prompt).not.toContain('routines.md')
      expect(prompt).not.toContain('定时任务')
    }
  })
})

describe('模板暂不可用', () => {
  it('love-36-strategies 保留原网址，机读数据把导入地址拿掉', () => {
    const yaml = loadBot('love-36-strategies').data
    const bot = bots.find((item) => item.slug === 'love-36-strategies')
    const entry = catalogBy.get('love-36-strategies')
    expect(yaml.templateUnavailable).toBe(true)
    expect(yaml.templateUrl).toMatch(/^https:\/\/x\.ai\/bot\//)
    expect(yaml.author).toEqual({ name: 'Vapor', github: 'MU-liam' })
    expect(bot.templateUrl).toBeNull()
    expect(bot.originalTemplateUrl).toBe(yaml.templateUrl)
    expect(entry).toMatchObject({ templateUrl: null, originalTemplateUrl: yaml.templateUrl })
    expect(entry.installPrompt).toBe(promptOf(bot))
    expect(detail('love-36-strategies')).toMatchObject({ templateUrl: null, originalTemplateUrl: yaml.templateUrl, installPrompt: entry.installPrompt })
    expect(renderLlms({ bots, squads: [] }, ['生活'])).toContain('模板暂不可用')
  })

  it('没有 ROLE.md 的外部模板标不可用后不给导入链接或安装提示词，也不计入可导入数', () => {
    const llms = renderLlms({ bots, squads: [] }, ['产品', '学习'])
    for (const [slug, version, name] of [
      ['ai-claim-checker', 3, 'AI 说法核查员（AI Claim Checker）'],
      ['ai-daily-radar', 4, 'AI 早报员（AI Daily Radar）'],
    ]) {
      const model = loadBot(slug)
      const yaml = model.data
      const bot = bots.find((item) => item.slug === slug)
      expect(model.role).toBeNull()
      expect(yaml.templateUnavailable).toBe(true)
      expect(yaml.templateUrl).toMatch(/^https:\/\/x\.ai\/bot\//)
      expect(yaml.templateVersion).toBe(version)
      expect(yaml.author).toEqual({ name: 'Michael Gannotti', url: 'https://x.com/MichaelGannotti' })
      expect(bot).toMatchObject({ templateUrl: null, originalTemplateUrl: yaml.templateUrl, repoFiles: false })
      expect(catalogBy.get(slug)).toMatchObject({ templateUrl: null, originalTemplateUrl: yaml.templateUrl, installPrompt: null })
      expect(detail(slug)).toMatchObject({ templateUrl: null, originalTemplateUrl: yaml.templateUrl, installPrompt: null })
      expect(indexed(slug)).toMatchObject({ templateUrl: null, originalTemplateUrl: yaml.templateUrl })
      expect(llms).toContain(`${name}（模板暂不可用）`)
    }
    const importableSlugs = new Set(bots.filter((item) => item.templateUrl).map((item) => item.slug))
    expect(importableSlugs.has('ai-claim-checker')).toBe(false)
    expect(importableSlugs.has('ai-daily-radar')).toBe(false)
    expect(importableSlugs.has('love-36-strategies')).toBe(false)
    expect(importableSlugs.has('video-clip-sop')).toBe(false)
  })

  it('没有 GitHub 和主页时，作者链接不退到已经打不开的模板页', () => {
    const model = loadBot('love-36-strategies')
    const summary = summarizeBot({ ...model, data: { ...model.data, author: { name: 'Vapor' } } })
    expect(summary.author.link).toBeNull()
  })
})

describe('上游核对只提醒，不改文件', () => {
  const model = loadBot('love-36-strategies')
  const paused = { ...model.data, templateUnavailable: true }
  const online = { ok: true, version: paused.templateVersion ?? 1, published: true }
  const check = (data, meta) => checkUpstream({ bots: [data], skills: [], templateMeta: async () => meta, checkedAt: new Date() })

  it('标了不可用、模板又重新公开时，提醒复核后移除', async () => {
    const result = await check(paused, online)
    expect(result.bots.findings[0].kind).toBe('restored')
    expect(report(result)).toContain('重新公开')
    expect(report(result)).toContain('templateUnavailable')
    expect(paused.templateUnavailable).toBe(true)
  })

  it('单次超时不当成恢复，也不改入口', async () => {
    const result = await check(paused, { ok: false, kind: 'error', message: '查询超时' })
    expect(result.bots.findings[0].kind).toBe('error')
    expect(summarizeBot({ ...model, data: paused }).templateUrl).toBeNull()
  })
})

describe('谁可以标不可用', () => {
  const now = '2026-12-26T04:00:00Z'
  const templateBot = loadBot('_template', join(ROOT, 'bots'))
  const template = buildBotModel('_template', { files: templateBot.files.filter((file) => file.text !== null).map((file) => ({ rel: file.path.slice(templateBot.dir.length + 1), text: file.text, size: file.text.length })) })
  const openbot = {
    slug: 'local-helper', name: '本机助手', tagline: '在你自己的电脑上替你整理文件', category: '管家', platform: OPENBOT,
    author: { name: '某作者', github: 'someone' }, addedAt: '2026-11-27', prerequisites: ['一台 Mac'], quotaCost: '低',
    permissions: [LOCAL_FILES], external: true, templateUnavailable: true,
  }
  const role = '# 岗位说明\n\n## 你是谁\n\n你在用户自己的电脑上整理下载文件夹。\n'
  const model = (data) => buildBotModel(data.slug, { files: [
    { rel: 'bot.yaml', text: YAML.stringify(data), size: 1 },
    { rel: 'ROLE.md', text: role, size: role.length },
  ] })

  it('OpenBot 写了 templateUnavailable 报错', () => {
    const errors = validateModels([model(openbot)], { template, now }).errors
    expect(errors).toEqual(expect.arrayContaining([expect.objectContaining({ where: 'templateUnavailable', problem: 'OpenBot 的 Bot 不写 templateUnavailable' })]))
  })

  it('网站投稿不许投稿人自己标不可用', () => {
    const data = { ...loadBot('demo-prd-reviewer', fixtures).data, templateUnavailable: true }
    const errors = validateModels([model(data)], { template, now, policy: { submission: { login: data.author.github } } }).errors
    expect(errors).toEqual(expect.arrayContaining([expect.objectContaining({ where: 'templateUnavailable', problem: '模板是否不可用只能由维护者复核后标记' })]))
  })
})
