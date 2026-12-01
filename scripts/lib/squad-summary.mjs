// 小队摘要：纯函数，不读盘。Grok 成员从 Bot 摘要并进来；OpenBot 岗位用自己的字段和固定技能地址。

import { authorPagePath } from './authors.mjs'
import { ACCOUNT_PERMISSIONS, SELF_RUNNING_PERMISSION } from './bot-summary.mjs'
import { OPENBOT, platformOf } from './platform.mjs'
import { squadSkillUrl } from './squad-skill-path.mjs'
import { buildSquadPrompt } from './squad-prompt.mjs'
import { referenceSummary } from './squad-reference.mjs'

const text = (value) => typeof value === 'string' && value ? value : null
const texts = (value) => Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item) : []
const rows = (value) => Array.isArray(value) ? value.filter((item) => item !== null && typeof item === 'object' && !Array.isArray(item)) : []

/** flow 里代表用户本人的写法。 */
const YOU = 'you'
// 成员从 Bot 摘要里带过来的字段。
const MEMBER_FIELDS = ['name', 'nameZh', 'tagline', 'category', 'detailUrl', 'templateUrl', 'wear', 'quotaCost', 'permissions', 'prerequisites', 'avatar', 'needsAccount', 'selfRunning']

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
  const skills = new Map((squad.skills ?? []).filter((skill) => skill?.exists).map((skill) => [skill.role, skill]))
  const members = rows(data.members).flatMap((member) => {
    if (openbot) {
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
        engine: text(member.engine), face, wear: text(member.wear),
        skillName: text(skill?.frontmatter?.name) || `${role} ${name}`,
        skillUrl: squadSkillUrl(squad.slug, role),
        title: text(member.title), does: text(member.does),
        lead: member.lead === true, optional: member.optional === true,
      }]
    }
    const bot = bots.get(member.bot)
    if (!bot) return []
    return [{
      bot: member.bot, title: text(member.title), does: text(member.does),
      lead: member.lead === true, optional: member.optional === true,
      ...Object.fromEntries(MEMBER_FIELDS.map((field) => [field, bot[field]])),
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
  // OpenBot 的完整组队口令比 squad.yaml 的 500 字上限长，按摘要现场生成。
  if (openbot) {
    result.kickoff = buildSquadPrompt(result)
    if (data.reference) result.reference = referenceSummary(squad.slug, data.reference)
  }
  return result
}
