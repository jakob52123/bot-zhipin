// OpenBot 的 Bot 和小队也能装进 Grok Bot（决策 84）：两边共用一段提示词，Grok Bot 一个群放不下的可选岗位不建。
import { describe, expect, it } from 'vitest'
import { buildSquadPrompt, grokSkipped } from '../../scripts/lib/squad-prompt.mjs'
import { GROK_CLOUD, GROK_GROUP_MAX, GROK_LOCAL, grokComputerOf } from '../../scripts/lib/platform.mjs'
import { installPrompt } from '../../site/.vitepress/meta.mjs'
import { shelfData } from '../../site/.vitepress/data/bots.mjs'

const member = (bot, extra = {}) => ({
  bot, name: `岗位${bot}`, engine: 'GPT-6.2 Sol', skillName: `${bot} 技能`, skillUrl: `https://example.com/${bot}/SKILL.md`, optional: false, selfRunning: false, ...extra,
})
const team = (members, extra = {}) => ({ name: '测试队', leader: members[0].bot, members, ...extra })

describe('组队提示词：两边共用', () => {
  it('成员和技能地址只写一遍，OpenBot 建频道，Grok Bot 建群', () => {
    const text = buildSquadPrompt(team([member('a'), member('b')]))
    expect(text.split('\n')[0]).toContain('请为我建一支「测试队」。根据当前能力只选一种方式。')
    expect(text.match(/https:\/\/example\.com\/a\/SKILL\.md/g)).toHaveLength(1)
    expect(text).toContain('在 OpenBot 里：新建以上二个 Bot 并安装各自的技能。建一个叫「测试队」的频道，把这二个 Bot 都加入，设岗位a为负责人。')
    expect(text).toContain('在 Grok Bot 里：')
    expect(text).toContain('建一个叫「测试队」的群，把这二位加进去，不加别人。')
    expect(text).toContain('岗位a负责接我的活')
    expect(text).toContain('openbot.create_routine 改用例行任务')
    // Bot 只在用户本人开口时给自己存技能（2026-12-21 实测）：由收到提示词的 Bot 存进共享技能库，不让新 Bot 自己存
    expect(text).toContain('技能由你来存')
    expect(text).toContain('存进共享技能库')
    expect(text).toContain('在那个 Bot 的长期描述里写上技能全文地址')
    expect(text).not.toContain('存成它自己的技能')
    // 新 Bot 建好会自己醒一次，描述最前面先写待命（12-21 实测百搭剪辑自己 git clone 了）
    expect(text).toContain('长期描述最前面写「建好后先待命，等用户或队友派活再动手」')
    expect(text).not.toContain('不建，只建另外')
  })
  it('不写 grokComputer 就在用户电脑上干活，先确认打开了本机执行', () => {
    expect(grokComputerOf({})).toBe(GROK_LOCAL)
    const text = buildSquadPrompt(team([member('a'), member('b')]))
    expect(text).toContain('全队在我这台电脑上干活，不用你的云电脑')
    expect(text).toContain('设置 → 权限 → 这台电脑里的「在这里打开文件并运行任务」（英文界面叫 Open files and run tasks here），没开就停下告诉我去开')
    expect(text).not.toContain('例行任务在云上跑')
    expect(buildSquadPrompt(team([member('a'), member('b', { selfRunning: true })]))).toContain('例行任务在云上跑，读不到我电脑上的文件')
  })
  it('云电脑的队放在 /workspace，不要求打开本机执行', () => {
    const text = buildSquadPrompt(team([member('a'), member('b')], { grokComputer: GROK_CLOUD }))
    expect(text).toContain('全队在你的云电脑上干活')
    expect(text).toContain('/workspace/grokbot-shared')
    expect(text).not.toContain('在这里打开文件并运行任务')
  })
  it('超过一个群的人数：从后往前不建可选岗位，OpenBot 那边照旧全建', () => {
    const members = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((bot) => member(bot, { optional: bot === 'f' || bot === 'g' }))
    expect(GROK_GROUP_MAX).toBe(6)
    expect(grokSkipped(members).map((item) => item.bot)).toEqual(['g'])
    expect(grokSkipped(members.slice(0, 6))).toEqual([])
    const text = buildSquadPrompt(team(members))
    expect(text).toContain('在 OpenBot 里：新建以上七个 Bot')
    expect(text).toContain('把这七个 Bot 都加入')
    expect(text).toContain('一个群最多 6 个 Bot，岗位g不建，只建另外六个；技能里要找岗位g的那一步跳过，告诉我没做。')
    expect(text).toContain('把这六位加进去')
  })
  it('Grok 自建队照旧用自己的口令', () => {
    expect(buildSquadPrompt({ grokSetup: {}, kickoff: '原样' })).toBe('原样')
  })
})

describe('真实货架', () => {
  const { squads, bots } = shelfData()
  const open = squads.filter((squad) => squad.platform === 'OpenBot')
  it('三支 OpenBot 小队都能装进 Grok Bot，人数不超过一个群', () => {
    expect(open.map((squad) => squad.slug).sort()).toEqual(expect.arrayContaining(['dev-team', 'travel-agency', 'ugc-video-team']))
    for (const squad of open) {
      expect(squad.members.length - grokSkipped(squad.members).length).toBeLessThanOrEqual(GROK_GROUP_MAX)
      expect(squad.kickoff).toContain('在 Grok Bot 里：')
    }
  })
  it('开发专业团队在用户电脑上干活，Grok Bot 里不建方案复核；旅游和带货在云电脑上', () => {
    const by = Object.fromEntries(open.map((squad) => [squad.slug, squad]))
    expect(by['dev-team'].grokComputer).toBe(GROK_LOCAL)
    expect(by['dev-team'].kickoff).toContain('方案复核不建，只建另外六个')
    expect(by['travel-agency'].grokComputer).toBe(GROK_CLOUD)
    expect(by['ugc-video-team'].grokComputer).toBe(GROK_CLOUD)
  })
  it('百搭剪辑：安装提示词两边都能用，准备事项写了 Grok Bot 的开关', () => {
    const bot = bots.find((item) => item.slug === 'video-clip-sop')
    expect(installPrompt(bot.slug, bot.platform, bot)).toContain('在 Grok Bot 里：用 CreateAgent')
    expect(bot.prerequisites.join('\n')).toContain('「在这里打开文件并运行任务」')
  })
  it.each(['dev-team', 'travel-agency', 'ugc-video-team', 'geo-team'])('%s 只交付一条提示词，离线分工和常驻建队互斥', slug => {
    const team = squads.find(s => s.slug === slug)
    const [route, rest] = team.kickoff.split('【当前对话】')
    const [chat, setup] = rest.split('【常驻建队】')
    expect(route).toContain('能创建独立 Bot 且我没有附上任务')
    expect(route).toContain('不安装、不建群')
    expect(chat).toContain('只派本单需要的岗位')
    expect(chat).toContain('单人自检')
    expect(chat).toContain('等结果回来再判断')
    expect(chat).not.toMatch(/https?:|CreateAgent|SKILL\.md|openbot\./)
    expect(setup).toContain('CreateAgent')
    expect(setup).toContain('建好后先待命')
    expect(setup).toContain('同名')
    expect(team.kickoff).not.toMatch(/undefined|\[object Object\]|null/)
    for (const m of team.members) {
      expect(chat).toContain(m.name)
      if (m.skillUrl) expect(setup.split(m.skillUrl)).toHaveLength(2)
    }
  })
  it('开发队保留独立复核、两轮验收和发布限制，其他队没有开发任务', () => {
    const chat = slug => squads.find(s => s.slug === slug).kickoff.split('【常驻建队】')[0]
    const dev = chat('dev-team')
    expect(dev).toContain('只问「你想做什么？做到什么程度算完成？」')
    expect(dev).toContain('方案复核独立出稿')
    expect(dev).toContain('不互看草稿')
    expect(dev).toContain('未继承上文的新会话')
    expect(dev).toContain('第二轮只复验退回项')
    expect(dev).toContain('合并、上线另等我决定')
    expect(dev).not.toContain('方案复核不建')
    expect(chat('travel-agency')).toContain('旅行规划师 → 行程核对：排好的行程')
    expect(chat('travel-agency')).toContain('下单、付款、抢预约都由我自己来')
    expect(chat('ugc-video-team')).toContain('UGC 导演 → UGC 提示词检查')
    expect(chat('ugc-video-team')).toContain('不把草案当成片')
    for (const slug of ['geo-team', 'travel-agency', 'ugc-video-team']) expect(chat(slug)).not.toMatch(/补丁|程序员|提交代码/)
  })
  it('开发队编制有变时只派实际岗位。模板队保留自己的开场白或空值', () => {
    const dev = open.find(s => s.slug === 'dev-team')
    const reduced = buildSquadPrompt({ ...dev, members: dev.members.slice(0, 5) })
    expect(reduced).not.toMatch(/undefined|方案复核|杂工/)
    expect(reduced).toContain('架构师 → 程序员')
    expect(squads.find(s => s.slug === 'startup-kit').kickoff).toBeNull()
    expect(squads.find(s => s.slug === 'one-person-marketing').kickoff).not.toContain('【当前对话】')
  })
})
