// 小队和策展的校验内核：纯函数，不读盘。只有模板队和策展引用货架 Bot。
import { validate as checkSquad, schema as squadSchema } from './generated/squad-schema.mjs'
import { validate as checkCuration, schema as curationSchema } from './generated/curation-schema.mjs'
import { reportSchemaErrors } from './schema.mjs'
import { validateDate } from './core.mjs'
import { CLOUD_FILES, GROK_GROUP_MAX, LOCAL_FILES, OPENBOT, platformOf } from '../platform.mjs'
import { redact, scanSecrets } from './secrets.mjs'
import { scanPersonalInfo } from './pii.mjs'
import { SQUAD_MEDIA_LIMIT } from '../squad-reference.mjs'

/** flow 里代表用户本人的写法；它不是成员，所以也不能拿来当成员的 slug。 */
export const YOU = 'you'
/** schema 允许 2 到 7 个成员（给 OpenBot 小队放宽）；Grok Bot 一个群最多 6 个 Bot，Grok 小队仍卡在 6 个。 */
export const GROK_SQUAD_MAX = GROK_GROUP_MAX

// 和 Bot 校验同一套口径：同一个文件同一个位置只出一条，后来的问题并进去。
export function reporter(prefix, errors, warnings) {
  const seen = new Map()
  return (path, where, problem, fix, warning = false) => {
    const item = { file: redact(`${prefix}${path}`), where: redact(where), problem: redact(problem), fix: redact(fix) }
    const key = `${warning}|${item.file}|${item.where}`
    const previous = seen.get(key)
    if (previous) {
      if (!previous.problem.includes(item.problem)) previous.problem += `；${item.problem}`
      if (!previous.fix.includes(item.fix)) previous.fix += ` ${item.fix}`
      return
    }
    seen.set(key, item)
    ;(warning ? warnings : errors).push(item)
  }
}

export function reportYaml(model, name, report, { tooLarge, missing }) {
  if (model.yamlTooLarge) {
    report(name, '文件大小', tooLarge.problem, tooLarge.fix)
    return false
  }
  if (model.yamlError) {
    const line = Number(/at line (\d+)/.exec(model.yamlError)?.[1] || 1)
    if (model.raw === null) report(name, `第 ${line} 行`, `YAML 格式错误（第 ${line} 行）：找不到 ${name}`, missing)
    else report(name, `第 ${line} 行`, `YAML 格式错误（第 ${line} 行）：无法解析为合法的「键: 值」映射`, '检查这一行及上一行的缩进、冒号、引号、括号和重复字段；顶层必须是「键: 值」映射。')
    return false
  }
  return true
}

// 策展和收录库也复用密钥规则；只有小队投稿启用隐私提醒。
export function scanFiles(files, report, { personalInfo = false } = {}) {
  for (const file of files ?? []) {
    if (typeof file.text !== 'string' && file.text !== null) continue
    const model = { files: [file] }
    scanSecrets(model, report)
    if (personalInfo) scanPersonalInfo(model, report)
  }
}

export function scan(name, raw, report, options = {}) {
  if (typeof raw !== 'string') return
  scanFiles([{ path: name, size: new TextEncoder().encode(raw).length, text: raw }], report, options)
}

const isMap = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const rows = (value) => Array.isArray(value) ? value.map((item, index) => [item, index]).filter(([item]) => isMap(item)) : []
const nth = (index) => `第 ${index + 1} 个`

/** OpenBot 岗位技能：一个 role 一份 SKILL.md，多了、少了、链到外面都拦住。 */
function validateRoleSkills(squad, data, report) {
  for (const link of squad.skillSymlinks ?? []) {
    report(link, '文件类型', '技能目录的这一层不允许符号链接（文件或文件夹）', `把 ${link} 换成真实的文件夹或文件；岗位技能只放在 squads/${squad.slug}/skills/<role>/SKILL.md。`)
  }
  for (const extra of squad.skillExtras ?? []) {
    report(extra.path, '多余文件', extra.problem, `skills/ 下只保留和岗位一一对应的 <role>/SKILL.md；删掉或改名 ${extra.path}。`)
  }
  const roles = Array.isArray(data.members)
    ? data.members.map((member) => typeof member?.role === 'string' ? member.role : null).filter((role) => role !== null)
    : []
  const byRole = new Map((squad.skills ?? []).map((skill) => [skill.role, skill]))
  for (const role of roles) {
    const skill = byRole.get(role)
    const path = `skills/${role}/SKILL.md`
    const create = `创建 squads/${squad.slug}/${path}，开头写 name 和 description 的 frontmatter，后面写这个岗位的实际技能正文。`
    if (!skill || !skill.exists) {
      report(path, '文件', `岗位 ${role} 缺少 SKILL.md`, create)
      continue
    }
    if (skill.tooLarge) {
      report(path, '文件大小', 'SKILL.md 超过 100KB', '技能正文写到 100KB 以内；长材料拆到别处，别放进公开技能文件。')
      continue
    }
    if (skill.frontmatterTooLarge) {
      report(path, 'frontmatter', 'SKILL.md 的 frontmatter 超过 4KB', 'frontmatter 只放技能名称和简介，长内容写进 SKILL.md 正文。')
    } else if (skill.frontmatterError) {
      const line = Number(/at line (\d+)/.exec(skill.frontmatterError)?.[1] || 1) + 1
      report(path, 'frontmatter', `frontmatter YAML 格式错误（第 ${line} 行），必须是合法的「键: 值」映射`, '检查 --- 之间的 YAML 缩进、冒号、引号和重复字段；name 和 description 都要有非空文字。')
    } else if (!skill.frontmatter) {
      report(path, 'frontmatter', '缺少 frontmatter', `在文件最开头添加（每个 \\n 表示换行）：---\\nname: ${role}\\ndescription: 说明这个岗位做什么、什么时候调用\\n---`)
    } else {
      for (const field of ['name', 'description']) {
        const value = skill.frontmatter[field]
        if (typeof value !== 'string' || !value.trim()) {
          report(path, `frontmatter.${field}`, `frontmatter 缺少 ${field} 或值为空/不是文字`, `在开头的 --- 之间填写 ${field}: ${field === 'name' ? '这个岗位在 OpenBot 里的完整技能名' : '说明这个岗位做什么、什么时候调用'}。`)
        }
      }
    }
    if (typeof skill.body !== 'string' || !skill.body.trim()) {
      report(path, '正文', 'SKILL.md 去掉 frontmatter 后没有正文', '在 frontmatter 下面写清这个岗位怎么接活、怎么交付、什么时候找人；不能只留标题。')
    }
  }
}

function validateReference(squad, reference, openbot, report) {
  const entries = squad.media
  if (!isMap(reference) || !openbot) {
    if (!openbot && reference !== undefined) report('squad.yaml', 'reference', '只允许维护者给 OpenBot 小队收录参考片', '从这个小队的 squad.yaml 移除 reference。')
    if (entries != null) report('media', '多余目录', '只有写了 reference 的 OpenBot 小队可以放 media/', '删掉 media/；维护者收录参考片时在 squad.yaml 填写 reference。')
    return
  }
  if (Array.isArray(reference.lines)) {
    let previous = -Infinity
    for (const [line, index] of rows(reference.lines)) {
      if (!Number.isFinite(line.at)) continue // 类型和上下限由 schema 检查。
      if (line.at <= previous) report('squad.yaml', `reference.lines.${index}.at`, '台词起点必须按秒严格递增', '按起点升序排列台词，且不要使用重复秒数。')
      previous = line.at
    }
  }
  const expected = new Set([reference.video, reference.poster])
  const byName = new Map((entries ?? []).map((entry) => [entry.name, entry]))
  for (const entry of byName.values()) {
    const path = `media/${entry.name}`
    if (entry.symlink) report(path, '文件类型', '参考片不允许符号链接', '换成真实的文件，或删除多余的链接。')
    if (!expected.has(entry.name)) report(path, '多余文件', 'media/ 只允许 reference 指定的两份文件', '从 media/ 移除这个条目。')
  }
  for (const [field, format] of [['video', 'mp4'], ['poster', 'jpeg']]) {
    const filename = reference[field]
    const entry = byName.get(filename)
    if (typeof filename !== 'string') continue // 白名单、扩展名和必填由 schema 检查。
    if (!entry) report('squad.yaml', `reference.${field}`, 'media/ 中找不到声明的文件', '把对应文件放进这支小队的 media/，并核对文件名。')
    else if (entry.symlink) continue // 已报链接。
    else if (!entry.isFile) report(`media/${entry.name}`, '文件类型', '参考片和封面必须是真实文件', '换成真实文件，不能放目录或其他类型的条目。')
    else if (entry.size > SQUAD_MEDIA_LIMIT[field]) report(`media/${entry.name}`, '文件大小', `超过 ${SQUAD_MEDIA_LIMIT[field]} 字节上限`, '换成符合大小限制的文件。')
    else if (entry.format !== format) report(`media/${entry.name}`, '文件头', `文件头与扩展名要求的 ${format.toUpperCase()} 不符`, '使用真实的 MP4 或 JPEG，不要只改扩展名。')
  }
}

/** squads 是 buildSquadModel 的结果；botSlugs 是货架上全部 Bot 的 slug。 */
export function validateSquads(squads, { botSlugs = [], openbotSlugs = [], now = new Date() } = {}) {
  const errors = [], warnings = []
  const shelf = new Set(botSlugs)
  // 模板队、Grok 自建队、OpenBot 队三种成员不能混写。
  const openbots = new Set(openbotSlugs)
  const taken = new Map()
  for (const squad of squads) {
    const report = reporter(`squads/${squad.slug}/`, errors, warnings)
    const name = 'squad.yaml'
    const openbot = platformOf(squad.data) === OPENBOT
    const create = !openbot && isMap(squad.data?.grokSetup)
    // YAML 写坏时读不出平台，skills/ 是否合法无从判断：先报 YAML 错，别把技能目录误报成多余文件。
    const parsed = reportYaml(squad, name, report, {
      tooLarge: { problem: 'squad.yaml 超过 16KB', fix: '精简 kickoff、setup、notes 的文字；长说明写进成员 Bot 自己的文件。' },
      missing: '在这个小队文件夹里创建 squad.yaml，可参考 squads/ 下已有的小队，填写真实信息。',
    })
    for (const link of squad.symlinks ?? []) {
      report(link, '文件类型', '不允许符号链接（文件或目录）', openbot
        ? '删除符号链接；只放真实的 squad.yaml、skills/<role>/SKILL.md 和 reference 声明的 media 文件。'
        : '删除符号链接；小队文件夹里只放一个真实的 squad.yaml。')
    }
    if (parsed) {
      for (const extra of squad.extras ?? []) {
        report(extra, '多余文件', openbot ? 'OpenBot 小队文件夹里只能有 squad.yaml、skills/ 和按 reference 声明的 media/' : '小队文件夹里只能有 squad.yaml 这一个文件', `删除 squads/${squad.slug}/${extra}；Bot 自己的文件放在 bots/<slug>/ 里。`)
      }
      const data = squad.data
      reportSchemaErrors({
        check: checkSquad, schema: squadSchema, data, doc: name, schemaFile: 'schema/squad.schema.json',
        report: (where, problem, fix) => report(name, where, problem, fix),
      })
      if (typeof data.slug === 'string') {
        if (data.slug !== squad.slug) report(name, 'slug', `slug ${data.slug} 和文件夹名不一致（文件夹是 ${squad.slug}）`, `将 slug 改为 ${squad.slug}，或把文件夹改成与 slug 一致的合法名称。`)
        const first = taken.get(data.slug)
        if (first) report(name, 'slug', `slug 重复，与 squads/${first}/squad.yaml 相同`, '给这支小队换一个没人用过的 slug，并把文件夹改成与 slug 一致的合法名称。')
        else taken.set(data.slug, squad.slug)
      }
      validateDate({ data, yamlPath: name }, now, report)
      if (!openbot && Array.isArray(data.members) && data.members.length > GROK_SQUAD_MAX) {
        report(name, 'members', `Grok Bot 小队现在有 ${data.members.length} 个成员，最多 ${GROK_SQUAD_MAX} 个（Grok Bot 一个群最多 6 个 Bot）`,
          `删到 ${GROK_SQUAD_MAX} 个以内：先拿掉可以不装的成员，或者拆成两支小队。`)
      }
      // OpenBot 小队也要能装进 Grok Bot（决策 84）：超出一个群的部分只能是可以不装的岗位，装进 Grok Bot 时不建。
      if (openbot && Array.isArray(data.members) && data.members.length > GROK_SQUAD_MAX) {
        const extra = data.members.length - GROK_SQUAD_MAX
        const optional = data.members.filter((member) => member?.optional === true).length
        if (optional < extra) {
          report(name, 'members', `OpenBot 小队有 ${data.members.length} 个岗位，装进 Grok Bot 时一个群最多 ${GROK_SQUAD_MAX} 个，要有 ${extra} 个可以不装的岗位，现在只有 ${optional} 个`,
            `给 ${extra} 个岗位加 optional: true（装进 Grok Bot 时从后往前不建），或者删到 ${GROK_SQUAD_MAX} 个以内。`)
        }
      }

      const members = rows(data.members).map(([member, index]) => [member, index,
        typeof member.role === 'string' ? member.role : typeof member.bot === 'string' ? member.bot : null,
      ]).filter(([, , key]) => typeof key === 'string')
      const position = new Map()
      const roleNames = new Set()
      for (const [member, index, key] of members) {
        const isRole = typeof member.role === 'string'
        const where = `members.${index}.${isRole ? 'role' : 'bot'}`
        if (isRole && typeof member.bot === 'string') {
          report(name, `members.${index}`, `${nth(index)}成员同时写了 bot 和 role`, '模板小队写 bot，队内岗位写 role，删掉另一个。')
          continue
        }
        if (isRole !== (openbot || create)) {
          if (create) report(name, where, 'Grok 自建小队不能引用模板 Bot', '写 role、name 和完整的 instruction。')
          else if (openbot) report(name, where, `${nth(index)}成员写的是 bot；OpenBot 小队只能写 role，不能引用货架 Bot`, '把 bot 换成 role，并补齐 name、engine 和对应的 SKILL.md。')
          else report(name, where, '模板小队只能引用货架 Bot', '把 role 改成货架上已有的 bot。')
          continue
        }
        if (create && typeof member.name === 'string') {
          const label = member.name.trim().toLowerCase()
          if (!label || roleNames.has(label)) report(name, `members.${index}.name`, '自建岗位名字为空或重名', '为每位成员填写不同的可搜索名称。')
          roleNames.add(label)
        }
        if (key === YOU) {
          report(name, where, `${nth(index)}岗位写的是 ${YOU}；${YOU} 在 flow 里代表用户本人，不能当成员`, '换一个不是 you 的岗位代号；用户本人不用写进 members。')
          continue
        }
        if (position.has(key)) {
          report(name, where, `成员 ${key} 写了两次（${nth(position.get(key))}和${nth(index)}）`, '每个 Bot 或岗位在一支队里只能出现一次，删掉重复的那一项。')
          continue
        }
        position.set(key, index)
        if (!isRole && !shelf.has(key)) {
          report(name, where, `${nth(index)}成员 ${key} 不在货架上`, '改成 bots/ 里已有的 slug；这个 Bot 还没上架的话，先把它投稿上架，再编进小队。')
        } else if (!isRole && openbots.has(key)) {
          report(name, where, `${nth(index)}成员 ${key} 是 OpenBot 的 Bot，Grok 小队暂时只能编 Grok Bot`, '换成货架上的 Grok Bot，或者把这一项删掉；要用本机岗位就改成 OpenBot 小队。')
        }
        const permissions = Array.isArray(member.permissions) ? member.permissions : []
        if (openbot && permissions.includes(CLOUD_FILES)) {
          report(name, `members.${index}.permissions`, `OpenBot 岗位跑在用户自己的电脑上，权限里不能有「${CLOUD_FILES}」`, `把「${CLOUD_FILES}」换成「${LOCAL_FILES}」。`)
        }
        if (!openbot && permissions.includes(LOCAL_FILES)) {
          report(name, `members.${index}.permissions`, `「${LOCAL_FILES}」只给 OpenBot 的岗位用`, `把「${LOCAL_FILES}」换成「${CLOUD_FILES}」；这是 OpenBot 的话，在 squad.yaml 加 platform: OpenBot 并改写岗位。`)
        }
      }

      const leads = members.filter(([member, , key]) => member.lead === true && position.get(key) !== undefined).map(([, , key]) => key)
      if (leads.length > 1) {
        report(name, 'members', `有 ${leads.length} 个成员标了 lead: true（${leads.join('、')}），一支队只能有一个队长`, '只在队长那一项保留 lead: true，其余的删掉这一行。')
      } else if (data.formation === '带队' && !leads.length && members.length) {
        report(name, 'members', '队形是「带队」，但没有成员标 lead: true', '在队长那一项加一行 lead: true；没有队长的话，把 formation 改成「接力」或「搭伙」。')
      }

      for (const [step, index] of rows(data.flow)) {
        for (const side of ['from', 'to']) {
          const who = step[side]
          if (typeof who !== 'string' || who === YOU || position.has(who)) continue
            report(name, `flow.${index}.${side}`, `flow 第 ${index + 1} 条的 ${side} 写的是 ${who}，它不是这支队的成员`, `改成 members 里某个成员的 ${openbot || create ? 'role' : 'bot'}；代表用户本人就写 ${YOU}。`)
        }
        if (typeof step.from === 'string' && step.from === step.to) {
          report(name, `flow.${index}`, `flow 第 ${index + 1} 条的 from 和 to 都是 ${step.from}，自己交给自己没有意义`, '改成两个不同的成员，或者删掉这一条。')
        }
      }
      if (openbot) validateRoleSkills(squad, data, report)
      validateReference(squad, data.reference, openbot, report)
    }
    scanFiles(squad.files, report, { personalInfo: true })
  }
  return { errors, warnings }
}

/** curation 是 buildCurationModel 的结果；文件不存在时什么都不报。 */
export function validateCuration(curation, { botSlugs = [] } = {}) {
  const errors = [], warnings = []
  const shelf = new Set(botSlugs)
  const report = reporter('curation/', errors, warnings)
  const name = 'shelf.yaml'
  if (curation.symlink) {
    report(name, '文件类型', '策展文件不能是符号链接或文件夹', '删掉它，换成一个真实的 curation/shelf.yaml 文件。')
    return { errors, warnings }
  }
  if (!curation.exists) return { errors, warnings }
  const parsed = reportYaml(curation, name, report, {
    tooLarge: { problem: 'shelf.yaml 超过 64KB', fix: '策展文件只放 slug 和一两句话，删掉用不到的专题和点评。' },
    missing: '创建 curation/shelf.yaml；暂时不策展的话，删掉这个文件也可以。',
  })
  if (parsed) {
    const data = curation.data
    reportSchemaErrors({
      check: checkCuration, schema: curationSchema, data, doc: name, schemaFile: 'schema/curation.schema.json',
      report: (where, problem, fix) => report(name, where, problem, fix),
    })
    const offShelf = '改成 bots/ 里已有的 slug；这个 Bot 已经下架的话，把这一项删掉。'
    const featured = new Map()
    for (const [item, index] of rows(data.featured)) {
      if (typeof item.bot !== 'string') continue
      const where = `featured.${index}.bot`
      if (featured.has(item.bot)) report(name, where, `主推里 ${item.bot} 写了两次（${nth(featured.get(item.bot))}和${nth(index)}）`, '每个 Bot 只主推一次，删掉重复的那一项。')
      else featured.set(item.bot, index)
      if (!shelf.has(item.bot)) report(name, where, `主推的${nth(index)} Bot ${item.bot} 不在货架上`, offShelf)
    }
    if (Array.isArray(data.picks)) data.picks.forEach((slug, index) => {
      if (typeof slug === 'string' && !shelf.has(slug)) report(name, `picks.${index}`, `推荐排序里的${nth(index)} Bot ${slug} 不在货架上`, offShelf)
    })
    const collections = new Map()
    for (const [collection, index] of rows(data.collections)) {
      const label = typeof collection.title === 'string' ? `专题「${collection.title}」` : `${nth(index)}专题`
      if (typeof collection.slug === 'string') {
        if (collections.has(collection.slug)) report(name, `collections.${index}.slug`, `专题的 slug ${collection.slug} 重复（${nth(collections.get(collection.slug))}和${nth(index)}专题）`, '给其中一个专题换一个没用过的 slug。')
        else collections.set(collection.slug, index)
      }
      if (Array.isArray(collection.bots)) collection.bots.forEach((slug, at) => {
        if (typeof slug === 'string' && !shelf.has(slug)) report(name, `collections.${index}.bots.${at}`, `${label}里的 ${slug} 不在货架上`, offShelf)
      })
    }
    if (isMap(data.editorNotes)) for (const slug of Object.keys(data.editorNotes)) {
      if (!shelf.has(slug)) report(name, `editorNotes.${slug}`, `编辑点评写给了 ${slug}，但它不在货架上`, offShelf)
    }
  }
  scan(name, curation.raw, report)
  return { errors, warnings }
}
