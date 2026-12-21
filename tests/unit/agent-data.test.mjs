import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { buildCatalog } from '../../scripts/lib/catalog.mjs'
import { buildAgentData, creditLine, dataPath } from '../../scripts/lib/agent-data.mjs'
import { renderLlms } from '../../scripts/lib/llms.mjs'
import { ROOT } from '../../scripts/lib/load-bots.mjs'
import { loadLibraryEnums } from '../../scripts/lib/load-prompts-skills.mjs'
import { promptData, readPrompts, readSkills, skillData } from '../../site/.vitepress/data/prompts-skills.mjs'
import { SITE } from '../../site/.vitepress/meta.mjs'

const prompts = promptData(readPrompts(join(ROOT, 'tests/fixtures/prompts')))
const skills = skillData(readSkills(join(ROOT, 'tests/fixtures/skills')))
const bot = {
  slug: 'ab', detailUrl: '/bots/ab', name: 'Zoo', nameZh: null, tagline: '一句话介绍', category: '产品',
  permissions: ['联网'], quotaCost: '低', about: { starters: ['你好'] }, editorNote: null,
  templateUrl: 'https://x.ai/bot/123', author: { name: '作者' }, external: false, addedAt: '2026-01-01',
}
const { bots } = buildCatalog({ bots: [bot] })
const { index, files } = buildAgentData({ prompts, skills, bots })
const file = (kind, slug) => files.find((f) => f.path === dataPath(kind, slug))?.data

describe('data/index.json', () => {
  it('先 Prompt、再 Skill、再 Bot，各自保持网站顺序，计数对得上', () => {
    expect(index.counts).toEqual({ prompt: prompts.length, skill: skills.length, squad: 0, bot: 1 })
    expect(index.items.map((i) => `${i.kind}/${i.slug}`)).toEqual([
      ...prompts.map((p) => `prompt/${p.slug}`), ...skills.map((s) => `skill/${s.slug}`), 'bot/ab',
    ])
    expect(index.skill).toBe(`${SITE.url}/skill/bot-zhipin/SKILL.md`)
  })

  it('索引不带正文，地址都是绝对地址，dataUrl 指向对应文件', () => {
    for (const item of index.items) {
      expect(item).not.toHaveProperty('body')
      expect(item).not.toHaveProperty('text')
      expect(item.detailUrl.startsWith(`${SITE.url}/`)).toBe(true)
      expect(item.dataUrl).toBe(`${SITE.url}${dataPath(item.kind, item.slug)}`)
      expect(file(item.kind, item.slug)).toBeTruthy()
      for (const key of ['title', 'category', 'purpose', 'author']) expect(typeof item[key]).toBe('string')
      expect(Array.isArray(item.scenarios) && Array.isArray(item.tags)).toBe(true)
    }
    expect(new Set(files.map((f) => f.path)).size).toBe(files.length)
  })

  it('Bot 用中文叫法做标题，没有就用原名；一句话介绍算用途，开场白单独给', () => {
    expect(index.items.at(-1)).toMatchObject({ kind: 'bot', title: 'Zoo', name: 'Zoo', nameZh: null, purpose: '一句话介绍', scenarios: [], starters: ['你好'] })
  })
})

describe('每条的完整数据', () => {
  it('Prompt 的 text 优先给中文译文，原文留在 body', () => {
    const tutor = file('prompt', 'demo-socratic-tutor')
    expect(tutor.lang).toBe('en')
    expect(tutor.bodyZh).toBeTruthy()
    expect(tutor.text).toBe(tutor.bodyZh)
    expect(tutor.body).not.toBe(tutor.bodyZh)
    const zh = file('prompt', 'demo-code-review-checklist')
    expect(zh.text).toBe(zh.body)
  })

  it('没有正文的 Prompt：text 为 null，索引里 hasBody 为 false', () => {
    expect(file('prompt', 'demo-summary-only').text).toBeNull()
    expect(index.items.find((i) => i.slug === 'demo-summary-only').hasBody).toBe(false)
    expect(index.items.find((i) => i.slug === 'demo-code-review-checklist').hasBody).toBe(true)
  })

  it('Skill 带分助手的安装命令和署名', () => {
    const skill = file('skill', skills[0].slug)
    expect(skill.install.length).toBeGreaterThan(0)
    for (const step of skill.install) expect(typeof step.command).toBe('string')
    expect(skill.credit).toContain(`经 ${SITE.name}收录：${SITE.url}/skills/${skill.slug}`)
  })

  it('Bot 的完整数据就是 catalog 里那一条，外加 kind、title、credit', () => {
    expect(file('bot', 'ab')).toEqual({ kind: 'bot', title: 'Zoo', ...bots[0], credit: `作者：作者 · 来源：https://x.ai/bot/123 · 经 ${SITE.name}收录：${SITE.url}/bots/ab` })
  })
})

it('Prompt 的署名带原版权行；给的是中文译文时注明本站翻译', () => {
  const tutor = file('prompt', 'demo-socratic-tutor')
  expect(tutor.copyright).toBeTruthy()
  expect(tutor.credit).toContain(`版权：${tutor.copyright}`)
  expect(tutor.credit).toContain(`中文由 ${SITE.name}翻译`)
  expect(tutor.creditOriginal).toBe(tutor.credit.replace(` · 中文由 ${SITE.name}翻译`, ''))
  const zh = file('prompt', 'demo-code-review-checklist')
  expect(zh.credit).not.toContain('翻译')
  expect(zh.creditOriginal).toBe(zh.credit)
})

it('出图类 Prompt 的效果图和适用模型、Skill 的作者示例都带上，图片给绝对地址；没有就是空数组', () => {
  const [prompt] = prompts
  const [skill] = skills
  const withMedia = buildAgentData({
    prompts: [{ ...prompt, models: ['Midjourney'], images: [{ file: 'a.png', src: '/media/prompts/a.png', alt: '效果图', credit: '作者图', width: 800, height: 600 }] }],
    skills: [{ ...skill, examples: [{ caption: '示例说明文字', lang: 'zh', askZh: '问', images: [{ file: 'b.png', alt: '截图', width: 10, height: 20 }], source: { url: 'https://example.org' }, rights: 'MIT' }] }],
    bots: [],
  })
  const p = withMedia.files.find((f) => f.data.kind === 'prompt').data
  const s = withMedia.files.find((f) => f.data.kind === 'skill').data
  expect(p.models).toEqual(['Midjourney'])
  expect(p.images).toEqual([{ url: `${SITE.url}/media/prompts/a.png`, alt: '效果图', credit: '作者图', width: 800, height: 600 }])
  expect(s.examples).toEqual([{ caption: '示例说明文字', lang: 'zh', askZh: '问', images: [{ url: `${SITE.url}/media/skills/b.png`, alt: '截图', width: 10, height: 20 }], source: { url: 'https://example.org' }, rights: 'MIT' }])
  expect(withMedia.index.items.map((i) => [i.kind, i.hasImages ?? i.hasExamples])).toEqual([['prompt', true], ['skill', true]])
  const shelfPrompts = promptData(readPrompts(join(ROOT, 'prompts')))
  const shelfSkills = skillData(readSkills(join(ROOT, 'skills')))
  const shelf = buildAgentData({ prompts: shelfPrompts, skills: shelfSkills, bots: [] })
  const promptWithoutImages = shelfPrompts.find((p) => !p.images?.length && !p.models?.length)
  const skillWithoutExamples = shelfSkills.find((s) => !s.examples?.length)
  expect(promptWithoutImages, '真实货架找不到同时没有效果图和适用模型的 Prompt，无法核对空数组').toBeDefined()
  expect(skillWithoutExamples, '真实货架找不到没有作者示例的 Skill，无法核对空数组').toBeDefined()
  const shelfFile = (kind, slug) => shelf.files.find((f) => f.path === dataPath(kind, slug))?.data
  expect(shelfFile('prompt', promptWithoutImages.slug)).toMatchObject({ models: [], images: [] })
  expect(shelfFile('skill', skillWithoutExamples.slug).examples).toEqual([])

  const skillsWithExamples = shelfSkills.filter((s) => s.examples?.length)
  const exampleCount = skillsWithExamples.reduce((total, s) => total + s.examples.length, 0)
  const exportedExamples = shelfSkills.flatMap((s) => shelfFile('skill', s.slug).examples)
  expect(shelf.index.items.filter((i) => i.kind === 'skill' && i.hasExamples === true)).toHaveLength(skillsWithExamples.length)
  expect(exportedExamples).toHaveLength(exampleCount)
  for (const image of exportedExamples.flatMap((example) => example.images)) {
    expect(image.url.startsWith(`${SITE.url}/`)).toBe(true)
  }

  const promptsWithImages = shelfPrompts.filter((p) => p.images?.length)
  const imageCount = promptsWithImages.reduce((total, p) => total + p.images.length, 0)
  const exportedImages = shelfPrompts.flatMap((p) => shelfFile('prompt', p.slug).images)
  expect(shelf.index.items.filter((i) => i.kind === 'prompt' && i.hasImages === true)).toHaveLength(promptsWithImages.length)
  expect(exportedImages).toHaveLength(imageCount)
  for (const image of exportedImages) {
    expect(image.url.startsWith(`${SITE.url}/`)).toBe(true)
  }
})

it('署名行：缺的段落省掉', () => {
  expect(creditLine({ author: '宝玉', sourceUrl: 'https://baoyu.io', license: 'MIT', detailUrl: 'https://x/p' }))
    .toBe(`作者：宝玉 · 来源：https://baoyu.io · 许可：MIT · 经 ${SITE.name}收录：https://x/p`)
  expect(creditLine({ author: '', sourceUrl: null, license: null, detailUrl: 'https://x/p' })).toBe(`经 ${SITE.name}收录：https://x/p`)
})

it('llms.txt 带上 Prompt、Skills 两节，按分类枚举顺序分组', () => {
  const text = renderLlms({ bots: [], squads: [] }, [], { prompts, skills })
  expect(text).toContain(`另收 ${prompts.length} 条 Prompt`)
  expect(text).toContain(`${SITE.url}/data/index.json`)
  expect(text).toContain(`${SITE.url}/skill/bot-zhipin/SKILL.md`)
  const promptPart = text.slice(text.indexOf('## Prompt\n'), text.indexOf('## Skills\n'))
  expect(promptPart).toContain(`- [${prompts[0].title}](${SITE.url}/prompts/${prompts[0].slug})：${prompts[0].purpose}`)
  const headings = [...promptPart.matchAll(/^### (.+)$/gm)].map((m) => m[1])
  expect(headings).toEqual(loadLibraryEnums().prompt.categories.filter((c) => prompts.some((p) => p.category === c)))
  expect(text.slice(text.indexOf('## Skills\n'))).toContain(`${SITE.url}/skills/${skills[0].slug}`)
  expect(text.endsWith('\n') && !text.endsWith('\n\n')).toBe(true)
})

it('小队：轻索引可查，详情才带完整组队口令和七个技能地址', () => {
  const prompt = `请为我建一支「开发专业团队」。OpenBot 和 Grok Bot 都照这段话建，两边做法不同的地方分开写了，照你所在的那一边做。先检查已有的 Bot、频道或群和可用模型。遇到同名的 Bot、频道或群，先问我如何处理，保留原有配置。示例模型不可用时，从我已有的模型里选适合该岗位的，告诉我实际用了哪个。不要替我购买服务。

新建以下七个 Bot。每行给出岗位、示例模型、公开技能名和技能全文地址。逐个读取全文，将技能安装到对应的 Bot，并核对安装结果。

总管｜Claude Opus 5.5｜dev-lead 总管｜https://bot.jiachengbo.com/squad-skills/dev-team/dev-lead/SKILL.md
架构师｜GPT-6.2 Astra｜dev-architect 架构师｜https://bot.jiachengbo.com/squad-skills/dev-team/dev-architect/SKILL.md
程序员｜GPT-6.2 Sol｜dev-coder 程序员｜https://bot.jiachengbo.com/squad-skills/dev-team/dev-coder/SKILL.md
验收员｜GPT-6.2 Sol｜dev-review 验收员｜https://bot.jiachengbo.com/squad-skills/dev-team/dev-review/SKILL.md
前端｜Claude Opus 5.5｜dev-front 前端｜https://bot.jiachengbo.com/squad-skills/dev-team/dev-front/SKILL.md
杂工｜DeepSeek V4.1 Flash｜dev-helper 杂工｜https://bot.jiachengbo.com/squad-skills/dev-team/dev-helper/SKILL.md
方案复核｜Gemini 4 Neon｜dev-plan-review 方案复核｜https://bot.jiachengbo.com/squad-skills/dev-team/dev-plan-review/SKILL.md

在 OpenBot 里：建一个叫「开发专业团队」的频道，把这七个 Bot 都加入，设总管为负责人。

在 Grok Bot 里：
- 用 CreateAgent 或当前可用的等效工具逐个建，不要由你扮演全队。一个群最多 6 个 Bot，方案复核不建，只建另外六个；技能里要找方案复核的那一步跳过，告诉我没做。
- 技能由你来存：Grok Bot 只在我本人开口时才给自己存技能，别的 Bot 转过去会被拒，所以不要让新 Bot 自己存。你逐个读技能全文，照下面的说法换掉 OpenBot 的写法，存进共享技能库，名字用公开技能名。存不进去的，在那个 Bot 的长期描述里写上技能全文地址，让它接活前先读一遍。
- 每个新 Bot 的长期描述最前面写「建好后先待命，等用户或队友派活再动手」，再写它在「开发专业团队」里的岗位、它用共享技能库里的哪个技能、接活先照技能做；总管负责接我的活。
- 建一个叫「开发专业团队」的群，把这六位加进去，不加别人。
- 技能是照 OpenBot 写的，换成 Grok Bot 的说法：频道就是这个群；openbot.send_to_channel、openbot.send_message 改用群消息或 SendToAgent；openbot.create_agent、openbot.install_local_skill、openbot.update_channel 改成 CreateAgent、用共享技能库里同一个技能、拉进群；openbot.create_routine 改用例行任务；「OpenBot 里登录某个模型」不用管。
- 全队在我这台电脑上干活，不用你的云电脑：技能里的「OpenBot 共享目录」换成我电脑上的 ~/grokbot-shared。动手前先确认我打开了设置 → 权限 → 这台电脑里的「在这里打开文件并运行任务」（英文界面叫 Open files and run tasks here），没开就停下告诉我去开。

最后请每位成员在频道或群里用一句话说明自己负责什么，再告诉我频道或群名、成员、实际模型和各技能的安装结果。如果当前版本缺少某一步所需的操作或授权，说明已完成的部分和我需要手动做的那一步，再从那里继续。`
  const squad = {
    slug: 'dev-team', name: '开发专业团队', tagline: '软件外包组', platform: 'OpenBot', detailUrl: '/squads/dev-team',
    author: { name: 'Jakob', github: 'jakob52123' }, members: [{ bot: 'dev-lead', skillName: 'dev-lead 总管', skillUrl: `${SITE.url}/squad-skills/dev-team/dev-lead/SKILL.md` }],
    kickoff: prompt, tryout: '做一个留言板：能发、能看，刷新还在。',
  }
  const catalog = buildCatalog({ bots: [], squads: [squad] })
  const built = buildAgentData({ prompts: [], skills: [], bots: [], squads: catalog.squads })
  expect(built.index.counts).toEqual({ prompt: 0, skill: 0, squad: 1, bot: 0 })
  const row = built.index.items.find((item) => item.kind === 'squad')
  expect(row).toMatchObject({ slug: 'dev-team', title: '开发专业团队', platform: 'OpenBot', author: 'Jakob', detailUrl: `${SITE.url}/squads/dev-team`, dataUrl: `${SITE.url}/data/squads/dev-team.json` })
  expect(row).not.toHaveProperty('kickoff')
  expect(JSON.stringify(built.index)).not.toContain(prompt)
  const detail = built.files.find((f) => f.path === '/data/squads/dev-team.json').data
  expect(detail.kickoff).toBe(prompt)
  expect(detail.members[0].skillUrl).toBe(`${SITE.url}/squad-skills/dev-team/dev-lead/SKILL.md`)
  expect(detail.credit).toContain('Jakob')
  expect(detail.credit).toContain(`${SITE.name}收录`)
  expect(JSON.stringify(detail)).not.toContain('x.ai/bot/')
})
