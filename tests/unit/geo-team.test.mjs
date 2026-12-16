import { describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { loadSquad } from '../../scripts/lib/load-squads.mjs'
import { buildSquadModel } from '../../scripts/lib/squad-model.mjs'
import { validateSquads } from '../../scripts/lib/validate/squads.mjs'
import { buildAgentData } from '../../scripts/lib/agent-data.mjs'
import { buildCatalog } from '../../scripts/lib/catalog.mjs'
import { buildSquadPrompt } from '../../scripts/lib/squad-prompt.mjs'
import { shelfData } from '../../site/.vitepress/data/bots.mjs'
import { searchSquads } from '../../site/.vitepress/theme/search'
import { FLOW_MIN_WIDTH, flowLayout } from '../../site/.vitepress/theme/squad'
import { intakeMessage, trackerTsv } from '../../site/.vitepress/theme/squad-worksheet'

const source = loadSquad('geo-team')
const shelf = shelfData()
const team = shelf.squads.find(s => s.slug === source.slug)
const roles = ['挖词专员', '写稿专员', '分发改写专员', '盯盘专员']
const validate = mutate => {
  const data = structuredClone(source.data)
  mutate(data)
  return validateSquads([buildSquadModel(source.slug, { raw: YAML.stringify(data) })]).errors
}

describe('GEO 团队由 Grok Bot 自建', () => {
  it('四个岗位独立于货架，没有模板链接、OpenBot 模型或技能网址', () => {
    expect(validateSquads([source])).toEqual({ errors: [], warnings: [] })
    expect(team).toMatchObject({ name: 'GEO 团队', platform: 'Grok Bot', formation: '接力', leader: null, detailUrl: '/squads/geo-team' })
    expect(team.members.map(m => m.title)).toEqual(roles)
    for (const m of team.members) {
      expect(m).toMatchObject({ custom: true, optional: false, templateUrl: null, detailUrl: null })
      expect(m).not.toHaveProperty('skillUrl')
      expect(m).not.toHaveProperty('engine')
      expect(shelf.bots.some(bot => bot.slug === m.bot || bot.squads.some(s => s.slug === team.slug))).toBe(false)
    }
    expect(team.permissions).toEqual([{ permission: '定时自动运行', bots: ['geo-tracker'] }])
  })
  it.each(['GEO', 'geo团队', '生成式引擎优化', '豆包', ...roles])('可以从站内搜索「%s」找到', query => {
    expect(searchSquads(shelf.squads, query)[0].slug).toBe(team.slug)
  })
  it('单条消息能离线带走建岗规则，不预填虚构事实，不开启外部动作', () => {
    const prompt = team.kickoff
    expect(buildSquadPrompt(team)).toBe(prompt)
    expect(prompt).toContain('CreateAgent')
    expect(prompt).toContain('四个独立 Bot')
    expect(prompt).toMatch(/同名.*保留原配置.*只补缺少/)
    expect(prompt).toContain('不能假报成功')
    expect(prompt).toContain('不得自行发布')
    expect(prompt).toContain('逐个核对名字和描述')
    expect(prompt).not.toMatch(/https?:|grokbot:|OpenBot|SKILL\.md|undefined|江畔照相馆/)
    expect([...prompt.matchAll(/^\d+\. (.+)$/gm)].map(m => m[1])).toEqual(roles.map(role => 'GEO ' + role))
    for (const m of source.data.members) expect(prompt).toContain(m.instruction)
    for (const item of ['10 个不同的商业词', '3 个核心词', '1 个首攻词', '不写极限词', '不承诺结果', '不拉踩同行',
      '确认主稿', '头条', '搜狐', '知乎', '公众号', '自有账号', '每周五 10:00', '时区', '新开对话', '无明确排名', '交回 GEO 挖词专员']) {
      expect(prompt).toContain(item)
    }
  })
  it('机读详情和页面共用组队口令，轻索引没有口令或表单示例', () => {
    const catalog = buildCatalog(shelf)
    const { index, files } = buildAgentData({ prompts: [], skills: [], bots: catalog.bots, squads: catalog.squads })
    const detail = files.find(file => file.path === '/data/squads/geo-team.json').data
    expect(detail.kickoff).toBe(team.kickoff)
    expect(detail.grokSetup).toEqual(team.grokSetup)
    expect(detail.credit).toContain(team.author.name)
    const item = index.items.find(row => row.slug === team.slug)
    expect(item.tags).toEqual(['Grok Bot', ...roles])
    expect(JSON.stringify(item)).not.toMatch(/CreateAgent|江畔照相馆/)
    expect(index.counts.squad).toBe(shelf.squads.length)
    expect(index.counts.bot).toBe(shelf.bots.length)
  })
  it.each([FLOW_MIN_WIDTH, 768, 1140])('在 %i 宽度保留人工发布和回到挖词的箭头', width => {
    const chart = flowLayout(team, width)
    expect(chart.kind).toBe('chain')
    expect(chart.nodes.map(node => node.id)).toEqual([
      'you:in', 'geo-keywords', 'geo-writer', 'geo-adapter', 'you:via:geo-adapter', 'geo-tracker', 'you:out',
    ])
    expect(chart.edges.map(edge => edge.whats[0])).toEqual(team.flow.map(step => step.what))
    expect(chart.edges.at(-1)).toMatchObject({ from: 'geo-tracker', to: 'geo-keywords' })
    expect(chart.nodes.slice(1).every((node, i) => node.x - chart.nodes[i].x > 68)).toBe(true)
  })
  it.each([
    ['移除自建声明', d => { delete d.grokSetup }],
    ['换成 OpenBot', d => { d.platform = 'OpenBot' }],
    ['混入普通模板', d => { d.members[1] = { bot: 'existing', title: '写稿', does: '只管写稿' } }],
    ['漏写角色指令', d => { delete d.members[0].instruction }],
    ['重名', d => { d.members[1].name = d.members[0].name }],
    ['夹带模型', d => { d.members[1].engine = 'model' }],
    ['做成选配', d => { d.members[1].optional = true }],
    ['本机文件权限', d => { d.members[0].permissions = ['本机文件'] }],
    ['另写一份口令', d => { d.kickoff = '另写一份不对应岗位的组队口令' }],
    ['重复列名', d => { d.grokSetup.tracker.columns = ['重复', '重复'] }],
  ])('校验拒绝%s', (_, mutate) => {
    expect(validate(mutate).length).toBeGreaterThan(0)
  })
})

describe('资料和跟踪表', () => {
  const { intake, tracker } = source.data.grokSetup
  it('六个字段来自指令，填写部分资料时留白，示例不会冒充真实数据', () => {
    expect(intake.fields).toHaveLength(6)
    const input = intakeMessage(intake, ['  实测店名 ', '', '  ', '未提供'], team.tryout)
    expect(input.startsWith(team.tryout)).toBe(true)
    expect(input).toContain('品牌与城市：实测店名\n核心服务：【待补】')
    expect(input.match(/【待补】/g)).toHaveLength(4)
    for (const f of intake.fields) {
      expect(team.kickoff).toContain(f.label)
      expect(input).not.toContain(f.example)
    }
  })
  it('三词四列，粘贴进表格不串行，公式字符按文本处理', () => {
    expect(tracker.rows).toBe(3)
    expect(tracker.columns).toEqual(['目标商业词', '发布平台与原文链接', '豆包是否推荐', '本周排名 / 下步动作'])
    expect(team.kickoff).toContain(tracker.columns.join('｜'))
    const text = trackerTsv(tracker.columns, [['=1+1', '头条\thttps://example.com', '未出现', '补数字\n换角度']])
    expect(text.split('\n')).toEqual([tracker.columns.join('\t'), "'=1+1\t头条 https://example.com\t未出现\t补数字 换角度"])
  })
})
