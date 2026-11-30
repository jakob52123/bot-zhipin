// 岗位技能的公开路径和发布器：只有过了小队校验的 SKILL.md 才会进公开目录。
// 本地 dev 和正式 build 都走 sync-assets 里的同一个发布函数。
import { copyFileSync, lstatSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { SITE } from '../../site/.vitepress/meta.mjs'
import { BOTS_DIR, ROOT, loadAllBots } from './load-bots.mjs'
import { SQUADS_DIR, loadAllSquads, squadsDirFor } from './load-squads.mjs'
import { OPENBOT, platformOf } from './platform.mjs'
import { isPublicSquad } from './public-bot.mjs'
import { validateSquads } from './validate/squads.mjs'

export const SQUAD_SKILLS_PATH = '/squad-skills'
export const SQUAD_SKILLS_DIR = 'site/public/squad-skills'
const rolePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export const squadSkillPath = (squad, role) => `${SQUAD_SKILLS_PATH}/${squad}/${role}/SKILL.md`
export const squadSkillUrl = (squad, role) => `${SITE.url}${squadSkillPath(squad, role)}`

/**
 * 发布可公开读取的岗位技能全文。先校验整份小队数据：有任何错误就抛，公开目录一个字都不写。
 * 重跑时按当次白名单清理旧产物，撤掉的岗位不会留下旧正文或旧链接。
 */
export function publishSquadSkills({
  squadsDir = SQUADS_DIR, out = join(ROOT, SQUAD_SKILLS_DIR),
  botsDir = BOTS_DIR, botSlugs, openbotSlugs, now = new Date(),
} = {}) {
  const bots = loadAllBots(botsDir)
  const slugs = botSlugs ?? bots.map((bot) => bot.data?.slug).filter((slug) => typeof slug === 'string')
  const openbots = openbotSlugs ?? bots.filter((bot) => platformOf(bot.data) === OPENBOT).map((bot) => bot.data.slug)
  // 先校验所有读到的队伍，坏 YAML 不能被「可上架」筛掉后当成没有小队；校验不通过时不做任何发布或清理。
  const loaded = loadAllSquads(squadsDir)
  const { errors } = validateSquads(loaded, { botSlugs: slugs, openbotSlugs: openbots, now })
  if (errors.length) {
    const first = errors[0]
    throw new Error(`小队校验未通过，未发布岗位技能：${first.file} ${first.where} ${first.problem}`)
  }
  const squads = loaded.filter(isPublicSquad)
  const white = new Map()
  for (const squad of squads) {
    if (platformOf(squad.data) !== OPENBOT) continue
    const skills = new Map()
    for (const skill of squad.skills ?? []) {
      if (skill?.exists && rolePattern.test(skill.role)) skills.set(skill.role, skill)
    }
    white.set(squad.slug, skills)
  }
  let files = 0
  for (const [slug, skills] of white) {
    const destSquad = join(out, slug)
    mkdirSync(destSquad, { recursive: true })
    for (const [role] of skills) {
      const source = join(join(squadsDir, slug), 'skills', role, 'SKILL.md')
      // 读盘模型已经逐层拒绝过符号链接，复制前再确认一次，不能把链接目标带进公开目录。
      if (lstatSync(source, { throwIfNoEntry: false })?.isSymbolicLink() || !lstatSync(source, { throwIfNoEntry: false })?.isFile()) {
        throw new Error(`岗位技能 ${slug}/${role}/SKILL.md 不是真实文件，未发布`)
      }
      const dest = join(destSquad, role, 'SKILL.md')
      mkdirSync(join(destSquad, role), { recursive: true })
      copyFileSync(source, dest)
      files++
    }
    for (const entry of readdirSync(destSquad, { withFileTypes: true })) {
      if (!skills.has(entry.name)) rmSync(join(destSquad, entry.name), { recursive: true, force: true })
    }
  }
  mkdirSync(out, { recursive: true })
  for (const entry of readdirSync(out, { withFileTypes: true })) {
    if (!white.has(entry.name)) rmSync(join(out, entry.name), { recursive: true, force: true })
  }
  return { squads: white.size, files }
}

export { squadsDirFor }
