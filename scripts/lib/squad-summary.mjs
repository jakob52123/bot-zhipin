// 小队摘要：模板成员从 Bot 摘要并进来。自建岗位走 Grok 内联描述或 OpenBot 技能，两者不混。

import { authorPagePath } from './authors.mjs'
import { ACCOUNT_PERMISSIONS, SELF_RUNNING_PERMISSION } from './bot-summary.mjs'
import { OPENBOT, grokComputerOf, platformOf } from './platform.mjs'
import { squadSkillUrl } from './squad-skill-path.mjs'
import { buildGrokSetupPrompt, buildSquadPrompt } from './squad-prompt.mjs'
import { referenceSummary } from './squad-reference.mjs'

const text = (value) => typeof value === 'string' && value ? value : null
const texts = (value) => Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item) : []
const rows = (value) => Array.isArray(value) ? value.filter((item) => item !== null && typeof item === 'object' && !Array.isArray(item)) : []

/** flow 里代表用户本人的写法。 */
const YOU = 'you'
// 成员从 Bot 摘要里带过来的字段。导入按钮还要用试跑句、不可用标记、仓库文件和技能这些。
const MEMBER_FIELDS = ['name', 'nameZh', 'tagline', 'category', 'detailUrl', 'templateUrl', 'originalTemplateUrl', 'wear', 'quotaCost', 'permissions', 'prerequisites', 'avatar', 'needsAccount', 'selfRunning', 'platform', 'repoFiles', 'skills', 'hasRoutines', 'external']
const trialOf = (bot) => text(bot.trial) || text(bot.about?.trial) || texts(bot.about?.starters)[0] || null

/**
 * squad：读出来的小队模型（用到 slug 和 data）。
 * bots：slug → Bot 摘要（summarizeBot 的结果）的 Map。
 * enums：loadEnums() 的结果，用它的顺序给权限排序、比较额度高低。
 * 不在货架上的成员会被丢掉，引用它的 flow 也一起丢掉；丢了谁由调用方对比 data.members 得知。
 */
export function summarizeSquad(squad, { bots, enums }) {
  const data = squad.data || {}
  const author = data.author || {}
  const openbot = platformOf(data) === OPENBOT
  const create = !openbot && data.grokSetup
  const skills = new Map((squad.skills ?? []).filter((skill) => skill?.exists).map((skill) => [skill.role, skill]))
  const members = rows(data.members).flatMap((member) => {
    if (openbot || create) {
      const role = text(member.role)
      if (!role) return []
      const name = text(member.name)
      const permissions = Array.isArray(member.permissions) ? member.permissions.filter((item) => typeof item === 'string') : []
      // schema 允许一句话或列表，两种写法都要进摘要；「无」和空行照旧不算准备事项。
      const prerequisites = Array.isArray(member.prerequisites)
        ? member.prerequisites.filter((item) => typeof item === 'string')
        : text(member.prerequisites) ? [text(member.prerequisites)] : []
      const skill = skills.get(role)
      const face = member.face && typeof member.face === 'object' && !Array.isArray(member.face)
        ? { shape: text(member.face.shape), color: text(member.face.color) } : null
      return [{
        bot: role, custom: true, name, nameZh: null, tagline: text(member.does), category: null,
        detailUrl: null, templateUrl: null, quotaCost: text(member.quotaCost),
        permissions, prerequisites, avatar: null,
        needsAccount: permissions.some((permission) => ACCOUNT_PERMISSIONS.includes(permission)),
        selfRunning: permissions.includes(SELF_RUNNING_PERMISSION),
        face, wear: text(member.wear),
        ...(openbot ? {
          engine: text(member.engine),
          skillName: text(skill?.frontmatter?.name) || `${role} ${name}`,
          skillUrl: squadSkillUrl(squad.slug, role),
        } : {}),
        title: text(member.title), does: text(member.does),
        lead: member.lead === true, optional: member.optional === true,
      }]
    }
    const bot = bots.get(member.bot)
    if (!bot) return []
    return [{
      bot: member.bot, slug: member.bot, title: text(member.title), does: text(member.does),
      lead: member.lead === true, optional: member.optional === true,
      ...Object.fromEntries(MEMBER_FIELDS.map((field) => [field, field === 'originalTemplateUrl' ? (bot.originalTemplateUrl ?? null) : bot[field]])),
      trial: trialOf(bot),
    }]
  })
  const inSquad = new Set([YOU, ...members.map((member) => member.bot)])
  const costs = members.map((member) => enums.quotaCosts.indexOf(member.quotaCost)).filter((index) => index >= 0)
  const uses = (member, permission) => Array.isArray(member.permissions) && member.permissions.includes(permission)
  const result = {
    slug: squad.slug,
    name: data.name,
    tagline: data.tagline,
    formation: data.formation,
    origin: data.origin,
    platform: platformOf(data),
    author: {
      name: author.name,
      page: authorPagePath(author.github),
      github: author.github || null,
      url: author.url || null,
      link: author.github ? `https://github.com/${author.github}` : author.url || null,
    },
    addedAt: data.addedAt,
    members,
    leader: members.find((member) => member.lead)?.bot ?? null,
    flow: rows(data.flow).filter((step) => inSquad.has(step.from) && inSquad.has(step.to))
      .map((step) => ({ from: step.from, to: step.to, what: text(step.what) })),
    setup: rows(data.setup).map((step) => ({ title: text(step.title), detail: text(step.detail) })),
    kickoff: text(data.kickoff),
    tryout: text(data.tryout),
    notes: texts(data.notes),
    missing: rows(data.missing).map((item) => ({ name: text(item.name), does: text(item.does) })),
    quota: {
      max: costs.length ? enums.quotaCosts[Math.max(...costs)] : null,
      perMember: members.map((member) => ({ bot: member.bot, quotaCost: member.quotaCost })),
    },
    permissions: enums.permissions.filter((permission) => members.some((member) => uses(member, permission)))
      .map((permission) => ({ permission, bots: members.filter((member) => uses(member, permission)).map((member) => member.bot) })),
    prerequisites: members.map((member) => ({ bot: member.bot, items: texts(member.prerequisites).filter((item) => item !== '无') }))
      .filter((entry) => entry.items.length),
    detailUrl: `/squads/${squad.slug}`,
  }
  // 原创岗位的指令只在组队口令里出现一次。表单里没有访客填写的值。
  if (create) {
    result.grokSetup = data.grokSetup
    result.kickoff = buildGrokSetupPrompt(data)
  }
  if (openbot) {
    // 装进 Grok Bot 时全队在哪台电脑上干活（决策 84）。
    result.grokComputer = grokComputerOf(data)
    result.kickoff = buildSquadPrompt(result)
    if (data.reference) result.reference = referenceSummary(squad.slug, data.reference)
  }
  return result
}
