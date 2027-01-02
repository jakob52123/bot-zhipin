import { describe, expect, it } from 'vitest'
import { recognizeShelfPaste, pasteHint } from '../../site/.vitepress/theme/search-paste.ts'
import { botRepoUrl, installPrompt, SITE } from '../../site/.vitepress/meta.mjs'
import { buildGrokSetupPrompt, buildSquadPrompt } from '../../scripts/lib/squad-prompt.mjs'

const bots = [
  { slug: 'demo-weekly-digest', platform: 'Grok Bot' },
  { slug: 'video-clip-sop', platform: 'OpenBot' },
]
const squads = [
  { slug: 'demo-squad', name: '示例·周会小队', platform: 'Grok Bot' },
  { slug: 'dev-team', name: '开发专业团队', platform: 'OpenBot' },
  { slug: 'geo-team', name: 'GEO 团队', platform: 'Grok Bot' },
]
const find = (query) => recognizeShelfPaste(query, bots, squads)

describe('recognizeShelfPaste', () => {
  it('认出真实的 Grok Bot 安装提示词，换行变空格也认', () => {
    const prompt = installPrompt('demo-weekly-digest', 'Grok Bot', { skills: [{}], hasRoutines: false })
    expect(find(prompt)).toEqual({ kind: 'bot', slug: 'demo-weekly-digest', prompt: true, openbot: false })
    expect(find(prompt.replaceAll('\n', ' '))).toEqual({ kind: 'bot', slug: 'demo-weekly-digest', prompt: true, openbot: false })
  })

  it('认出真实的 OpenBot 安装提示词', () => {
    const prompt = installPrompt('video-clip-sop', 'OpenBot', { skills: [{}], hasRoutines: true })
    expect(find(prompt)).toEqual({ kind: 'bot', slug: 'video-clip-sop', prompt: true, openbot: true })
  })

  it('全角冒号被输入法改成半角仍能认出安装提示词', () => {
    const prompt = installPrompt('demo-weekly-digest').replaceAll('：', ':')
    expect(prompt.startsWith('请帮我安装一个 Bot:')).toBe(true)
    expect(find(prompt)).toMatchObject({ kind: 'bot', slug: 'demo-weekly-digest', prompt: true })
  })

  it('只粘仓库地址或详情页地址时列出条目，不当成提示词', () => {
    expect(find(botRepoUrl('demo-weekly-digest'))).toEqual({ kind: 'bot', slug: 'demo-weekly-digest', prompt: false, openbot: false })
    expect(find(`${SITE.url}/bots/video-clip-sop`)).toEqual({ kind: 'bot', slug: 'video-clip-sop', prompt: false, openbot: true })
    expect(find(`看看 ${SITE.url}/squads/demo-squad 这个`)).toEqual({ kind: 'squad', slug: 'demo-squad', prompt: false, openbot: false })
  })

  it('没有仓库文件的 Bot 即使粘进安装提示词形式，也不给安装去向提示', () => {
    const list = [
      { slug: 'ai-claim-checker', platform: 'Grok Bot', repoFiles: false },
      { slug: 'love-36-strategies', platform: 'Grok Bot', repoFiles: true },
    ]
    expect(recognizeShelfPaste(installPrompt('ai-claim-checker'), list, [])).toEqual({ kind: 'bot', slug: 'ai-claim-checker', prompt: false, openbot: false })
    expect(recognizeShelfPaste(`${SITE.url}/bots/ai-claim-checker`, list, [])).toEqual({ kind: 'bot', slug: 'ai-claim-checker', prompt: false, openbot: false })
    expect(recognizeShelfPaste(installPrompt('love-36-strategies'), list, [])).toEqual({ kind: 'bot', slug: 'love-36-strategies', prompt: true, openbot: false })
  })

  it('slug 不在货架上时不当成粘贴命中', () => {
    expect(find(installPrompt('not-on-shelf'))).toBeNull()
    expect(find(`${SITE.url}/bots/not-on-shelf`)).toBeNull()
    expect(find(`${SITE.url}/squads/not-on-shelf`)).toBeNull()
  })

  it('普通搜索词不误判', () => {
    for (const query of ['剪视频', '安装', 'Bot', 'demo-weekly-digest', '请帮我', 'Grok Bot', '示例·周会小队']) {
      expect(find(query), query).toBeNull()
    }
  })

  it('OpenBot 组队提示词靠技能地址认出是哪支队', () => {
    const prompt = buildSquadPrompt({
      name: '开发专业团队', platform: 'OpenBot', leader: 'dev-lead', grokComputer: '本机',
      members: [{ bot: 'dev-lead', name: '示例总管', engine: '示例模型 A', skillName: 'dev-lead 总管', skillUrl: `${SITE.url}/squad-skills/dev-team/dev-lead/SKILL.md` }],
    })
    expect(prompt).toContain('/squad-skills/dev-team/')
    expect(find(prompt.replaceAll('\n', ' '))).toEqual({ kind: 'squad', slug: 'dev-team', prompt: true, openbot: true })
  })

  it('Grok 自建队组队提示词靠队名认出是哪支队', () => {
    const prompt = buildGrokSetupPrompt({
      name: 'GEO 团队',
      grokSetup: {},
      members: [{ name: '挖词专员', instruction: '负责挖词。' }],
    })
    expect(find(prompt)).toEqual({ kind: 'squad', slug: 'geo-team', prompt: true, openbot: false })
  })

  it('组队提示不再定向到单一客户端，单个 Bot 安装提示不变', () => {
    expect(pasteHint(find('请为我建一支「开发专业团队」。'))).toBe('把组队提示词粘贴到你的 AI 对话')
    expect(pasteHint(find('请为我建一支「GEO 团队」。'))).toBe('把组队提示词粘贴到你的 AI 对话')
    expect(pasteHint(find(installPrompt('demo-weekly-digest')))).toBe('这段话要发给 Grok Bot')
    expect(pasteHint(find(installPrompt('video-clip-sop', 'OpenBot', { skills: [], hasRoutines: false })))).toBe('这段话要发给 OpenBot 或 Grok Bot')
  })

  it('模板小队的口令没有地址也没有固定开头，认不出就交给普通搜索', () => {
    expect(find('你是这支小队的队长。记录员负责整理周报，外援负责补外部资料；有活先分给他们，再把结果汇总给我。')).toBeNull()
  })
})
