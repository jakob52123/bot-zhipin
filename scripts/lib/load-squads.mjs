// Node 读取适配器：读小队 YAML、OpenBot 岗位技能和参考片文件头，不跟随符号链接。
// 解析和校验由纯内核完成。
import { closeSync, constants, lstatSync, openSync, readSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { BOTS_DIR, ROOT } from './load-bots.mjs'
import { OPENBOT, platformOf } from './platform.mjs'
import { buildSquadModel, buildSquadSkill, parseMapping, SQUAD_SKILL_BYTES, SQUAD_YAML_BYTES } from './squad-model.mjs'
import { SQUAD_MEDIA_LIMIT } from './squad-reference.mjs'
import { imageFormat } from './validate/images.mjs'

/**
 * 小队目录：SQUADS_DIR 指定了就用它；否则取 Bot 目录的兄弟目录 <上级>/squads。
 * 默认 Bot 目录是 bots/，所以默认就是 squads/；只设 BOTS_DIR（比如指到 fixtures）时跟着走。目录不存在就当没有小队。
 */
export function squadsDirFor(botsDir = BOTS_DIR) {
  return process.env.SQUADS_DIR ? resolve(ROOT, process.env.SQUADS_DIR) : join(dirname(resolve(botsDir)), 'squads')
}
export const SQUADS_DIR = squadsDirFor()

export function listSquadDirs(squadsDir = SQUADS_DIR) {
  if (!lstatSync(squadsDir, { throwIfNoEntry: false })?.isDirectory()) return []
  return readdirSync(squadsDir, { withFileTypes: true })
    .filter((d) => (d.isDirectory() || d.isSymbolicLink()) && !d.name.startsWith('_') && !d.name.startsWith('.'))
    .map((d) => d.name).sort()
}

const byName = (a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0

/**
 * 多余层级里的符号链接也要逐层记下来，不能因为已经判成多余文件就漏掉。
 */
function walkExtra(dir, rel, result) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort(byName)) {
    const path = join(dir, entry.name), at = `${rel}/${entry.name}`
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (stat?.isSymbolicLink()) result.symlinks.push(at)
    else {
      result.extras.push({ path: at, problem: '技能的目录层级不对，只认 skills/<role>/SKILL.md' })
      if (stat?.isDirectory()) walkExtra(path, at, result)
    }
  }
}

/** OpenBot 的岗位技能：每个 role 一个 skills/<role>/SKILL.md，其他文件和层级都只用来报错。 */
export function scanSquadSkills(dir, roles) {
  const result = { skills: roles.map((role) => buildSquadSkill(role)), extras: [], symlinks: [], files: [] }
  const root = join(dir, 'skills')
  const stat = lstatSync(root, { throwIfNoEntry: false })
  if (!stat) return result
  if (stat.isSymbolicLink()) {
    result.symlinks.push('skills')
    return result
  }
  if (!stat.isDirectory()) {
    result.extras.push({ path: 'skills', problem: 'skills 必须是文件夹' })
    return result
  }
  const wanted = new Set(roles)
  for (const entry of readdirSync(root, { withFileTypes: true }).sort(byName)) {
    const path = join(root, entry.name), at = `skills/${entry.name}`
    const entryStat = lstatSync(path, { throwIfNoEntry: false })
    if (entryStat?.isSymbolicLink()) {
      result.symlinks.push(at)
      continue
    }
    if (!wanted.has(entry.name)) {
      result.extras.push({ path: at, problem: '孤立的技能目录或文件，没有对应的岗位' })
      if (entryStat?.isDirectory()) walkExtra(path, at, result)
      continue
    }
    if (!entryStat?.isDirectory()) {
      result.extras.push({ path: at, problem: '岗位技能必须是文件夹' })
      continue
    }
    for (const inner of readdirSync(path, { withFileTypes: true }).sort(byName)) {
      const skillPath = join(path, inner.name), innerAt = `${at}/${inner.name}`
      const innerStat = lstatSync(skillPath, { throwIfNoEntry: false })
      if (innerStat?.isSymbolicLink()) {
        result.symlinks.push(innerAt)
        continue
      }
      if (inner.name !== 'SKILL.md') {
        result.extras.push({ path: innerAt, problem: innerStat?.isDirectory() ? '岗位技能目录里不能有子文件夹' : '岗位技能目录里只能放 SKILL.md' })
        if (innerStat?.isDirectory()) walkExtra(skillPath, innerAt, result)
        continue
      }
      if (!innerStat?.isFile()) {
        result.extras.push({ path: innerAt, problem: 'SKILL.md 必须是真实文件' })
        continue
      }
      const size = innerStat.size
      const raw = size > SQUAD_SKILL_BYTES ? null : readFileSync(skillPath, 'utf8')
      const skill = buildSquadSkill(entry.name, { raw, size, tooLarge: size > SQUAD_SKILL_BYTES })
      result.skills[roles.indexOf(entry.name)] = skill
      if (raw !== null || size > SQUAD_SKILL_BYTES) result.files.push({ path: skill.path, size, text: raw })
    }
  }
  return result
}

function mediaFormat(path, size) {
  const head = Buffer.alloc(64)
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  let bytes
  try { bytes = head.subarray(0, readSync(fd, head, 0, head.length, 0)) } finally { closeSync(fd) }
  if (imageFormat(bytes) === 'jpeg') return 'jpeg'
  if (bytes.length < 16 || bytes.toString('latin1', 4, 8) !== 'ftyp') return null
  const boxSize = bytes.readUInt32BE(0)
  if (boxSize < 16 || boxSize > size || boxSize % 4 !== 0) return null
  // ISO BMFF 同时装 MP4、AVIF、QuickTime 等；只认常用的 MP4 品牌，不只看 ftyp 四字节。
  const mp4Brand = /^(?:isom|iso[0-9]|mp4[12]|avc1|dash|M4V |MSNV)$/
  if (mp4Brand.test(bytes.toString('latin1', 8, 12))) return 'mp4'
  for (let at = 16; at + 4 <= Math.min(boxSize, bytes.length); at += 4) {
    if (mp4Brand.test(bytes.toString('latin1', at, at + 4))) return 'mp4'
  }
  return null
}

function scanSquadMedia(dir, reference) {
  return readdirSync(dir).sort().map((name) => {
    const path = join(dir, name)
    const stat = lstatSync(path, { throwIfNoEntry: false })
    const isFile = stat?.isFile() === true
    const size = stat?.size ?? 0
    const field = ['video', 'poster'].find((key) => reference?.[key] === name)
    const format = isFile && field && size <= SQUAD_MEDIA_LIMIT[field] ? mediaFormat(path, size) : null
    return { name, isFile, size, format, symlink: stat?.isSymbolicLink() === true }
  })
}

export function loadSquad(slug, squadsDir = SQUADS_DIR) {
  const dir = join(squadsDir, slug), yamlPath = join(dir, 'squad.yaml')
  const base = { dir, yamlPath, rel: `squads/${slug}`, yamlRel: `squads/${slug}/squad.yaml` }
  // 整个文件夹是符号链接时不进去读。
  if (lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) {
    return { ...buildSquadModel(slug, { raw: null, symlinks: ['.'] }), ...base }
  }
  const extras = [], symlinks = [], files = []
  let raw = null
  const yamlStat = lstatSync(yamlPath, { throwIfNoEntry: false })
  if (yamlStat?.isSymbolicLink()) symlinks.push('squad.yaml')
  // 超限文件不读进内存：给一个刚好超限的占位，让内核报「文件太大」。
  else if (yamlStat?.isFile()) raw = yamlStat.size > SQUAD_YAML_BYTES ? ' '.repeat(SQUAD_YAML_BYTES + 1) : readFileSync(yamlPath, 'utf8')

  let skillsDir = false, roles = [], media = null
  const parsed = parseMapping(raw, SQUAD_YAML_BYTES)
  if (platformOf(parsed.data) === OPENBOT && Array.isArray(parsed.data?.members)) {
    roles = parsed.data.members.map((member) => member?.role).filter((role) => typeof role === 'string')
  }
  for (const name of readdirSync(dir).sort()) {
    const stat = lstatSync(join(dir, name), { throwIfNoEntry: false })
    if (!stat) continue
    if (stat.isSymbolicLink()) symlinks.push(name)
    else if (name === 'squad.yaml' && stat.isFile()) {
      if (raw !== null) files.push({ path: 'squad.yaml', size: stat.size, text: raw })
    } else if (name === 'skills' && stat.isDirectory() && platformOf(parsed.data) === OPENBOT) skillsDir = true
    else if (name === 'media' && stat.isDirectory()) {
      media = scanSquadMedia(join(dir, name), platformOf(parsed.data) === OPENBOT ? parsed.data.reference : null)
    } else extras.push(name)
  }
  const scanned = skillsDir ? scanSquadSkills(dir, roles) : { skills: [], extras: [], symlinks: [], files: [] }
  const model = buildSquadModel(slug, {
    raw, extras, symlinks, media,
    skills: scanned.skills, skillExtras: scanned.extras, skillSymlinks: scanned.symlinks,
    files: [...files, ...scanned.files],
  })
  return { ...model, ...base }
}

export function loadAllSquads(squadsDir = SQUADS_DIR) {
  return listSquadDirs(squadsDir).map((slug) => loadSquad(slug, squadsDir))
}
