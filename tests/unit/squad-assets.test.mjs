// 岗位技能的公开导出：白名单、原字节、重跑清理，以及未校验数据绝不落盘。
import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import YAML from 'yaml'
import { ROOT } from '../../scripts/lib/load-bots.mjs'
import { squadSkillPath, squadSkillUrl, publishSquadSkills } from '../../scripts/lib/squad-skills.mjs'
import { syncAssets } from '../../scripts/sync-assets.mjs'

const now = '2026-11-29T04:00:00Z'
const skill = (role) => `---\nname: ${role} 岗位\ndescription: 说明这个岗位怎么接活和怎么交付\n---\n\n# ${role}\n\n按契约完成，写完自检再交付。\n`
const data = (roles) => ({
  slug: 'dev-team', name: '开发专业团队', tagline: '软件外包组：一句需求进去，验收过的 PR 出来',
  formation: '带队', origin: '原作者成套', platform: 'OpenBot',
  author: { name: '作者', github: 'someone' }, addedAt: '2026-11-10',
  members: roles.map((role, index) => ({ role, name: role, title: index ? '成员' : '队长', does: '按约定完成分工', engine: 'GPT', lead: index === 0 })),
})
const write = (root, roles, extra = {}) => {
  const dir = join(root, 'dev-team')
  mkdirSync(join(dir, 'skills'), { recursive: true })
  writeFileSync(join(dir, 'squad.yaml'), YAML.stringify(data(roles)))
  for (const role of roles) {
    mkdirSync(join(dir, 'skills', role), { recursive: true })
    writeFileSync(join(dir, 'skills', role, 'SKILL.md'), skill(role))
  }
  for (const [rel, text] of Object.entries(extra)) {
    mkdirSync(join(dir, dirname(rel)), { recursive: true })
    writeFileSync(join(dir, rel), text)
  }
  return dir
}
const opts = (root, out) => ({ squadsDir: join(root, 'squads'), out, botsDir: join(ROOT, 'tests/fixtures/bots'), now })
const temps = []
afterEach(() => { for (const temp of temps.splice(0)) rmSync(temp, { recursive: true, force: true }) })

describe('岗位技能公开导出', () => {
  it('地址是站点固定路径，发布只写白名单里的原文', () => {
    const root = mkdtempSync(join(tmpdir(), 'squad-skills-')); temps.push(root)
    const source = write(join(root, 'squads'), ['dev-lead', 'dev-coder'])
    const out = join(root, 'public')
    const result = publishSquadSkills(opts(root, out))
    expect(result).toEqual({ squads: 1, files: 2 })
    expect(squadSkillPath('dev-team', 'dev-lead')).toBe('/squad-skills/dev-team/dev-lead/SKILL.md')
    expect(squadSkillUrl('dev-team', 'dev-lead')).toBe('https://bot.jiachengbo.com/squad-skills/dev-team/dev-lead/SKILL.md')
    for (const role of ['dev-lead', 'dev-coder']) {
      expect(readFileSync(join(out, 'dev-team', role, 'SKILL.md'))).toEqual(readFileSync(join(source, 'skills', role, 'SKILL.md')))
    }
  })
  it('重跑删掉已撤岗位的旧文件和其他多余目录', () => {
    const root = mkdtempSync(join(tmpdir(), 'squad-skills-')); temps.push(root)
    const squadDir = write(join(root, 'squads'), ['dev-lead', 'dev-review', 'dev-front'])
    const out = join(root, 'public')
    expect(publishSquadSkills(opts(root, out)).files).toBe(3)
    expect(existsSync(join(out, 'dev-team/dev-review/SKILL.md'))).toBe(true)
    rmSync(join(squadDir, 'skills/dev-review'), { recursive: true })
    writeFileSync(join(squadDir, 'squad.yaml'), YAML.stringify(data(['dev-lead', 'dev-front'])))
    mkdirSync(join(out, 'gone-squad'), { recursive: true })
    const result = publishSquadSkills(opts(root, out))
    expect(result.files).toBe(2)
    expect(existsSync(join(out, 'dev-team/dev-review'))).toBe(false)
    expect(existsSync(join(out, 'gone-squad'))).toBe(false)
    expect(existsSync(join(out, 'dev-team/dev-lead/SKILL.md'))).toBe(true)
  })
  it('小队没过校验时抛错，公开目录一个字都不写', () => {
    const root = mkdtempSync(join(tmpdir(), 'squad-skills-')); temps.push(root)
    write(join(root, 'squads'), ['dev-lead', 'dev-coder'], { 'skills/dev-coder/notes.md': '多余文件' })
    const out = join(root, 'public')
    expect(() => publishSquadSkills(opts(root, out))).toThrow(/未发布岗位技能/)
    expect(existsSync(out)).toBe(false)
  })
})

it('坏 YAML 不会被筛成没有小队；已发布的技能一份都不删', () => {
  const root = mkdtempSync(join(tmpdir(), 'squad-skills-')); temps.push(root)
  const squadDir = write(join(root, 'squads'), ['dev-lead', 'dev-coder'])
  const out = join(root, 'public')
  expect(publishSquadSkills(opts(root, out)).files).toBe(2)
  writeFileSync(join(squadDir, 'squad.yaml'), 'slug: dev-team\nname: [没闭合\n')
  expect(() => publishSquadSkills(opts(root, out))).toThrow(/未发布岗位技能/)
  expect(() => publishSquadSkills(opts(root, out))).toThrow(/YAML 格式错误/)
  expect(existsSync(join(out, 'dev-team/dev-lead/SKILL.md'))).toBe(true)
  expect(existsSync(join(out, 'dev-team/dev-coder/SKILL.md'))).toBe(true)
})

it('坏 YAML 时先校验，公开清单和产物一个字都不写', () => {
  const root = mkdtempSync(join(tmpdir(), 'squad-sync-')); temps.push(root)
  const squadsDir = join(root, 'squads')
  write(squadsDir, ['dev-lead'])
  writeFileSync(join(squadsDir, 'dev-team', 'squad.yaml'), 'slug: dev-team\nname: [没闭合\n')
  const out = join(root, 'assets'), apiData = join(root, 'api')
  expect(() => syncAssets({ botsDir: join(ROOT, 'tests/fixtures/bots'), squadsDir, out, apiData })).toThrow(/YAML 格式错误/)
  expect(existsSync(out)).toBe(false)
  expect(existsSync(apiData)).toBe(false)
})
