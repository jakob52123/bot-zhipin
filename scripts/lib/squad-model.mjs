// 与存储无关的小队和策展模型：只解析 YAML，不读盘。读盘在 load-squads.mjs、load-curation.mjs。
import YAML from 'yaml'
import { utf8Bytes } from './yaml-limits.mjs'
import { parseFrontmatter } from './bot-model.mjs'

export const SQUAD_YAML_BYTES = 16 * 1024
export const CURATION_YAML_BYTES = 64 * 1024
// SKILL.md 按密钥扫描的同一条文本上限处理：超限不读进内存，交给校验器报错。
export const SQUAD_SKILL_BYTES = 100 * 1024

/** raw 为 null 表示文件不存在。allowEmpty：只有注释或空白的文件当成空映射。 */
export function parseMapping(raw, limit, { allowEmpty = false } = {}) {
  if (raw === null) return { data: null, yamlError: '找不到文件', yamlTooLarge: false }
  if (utf8Bytes(raw) > limit) return { data: null, yamlError: null, yamlTooLarge: true }
  const doc = YAML.parseDocument(raw, { prettyErrors: true })
  if (doc.errors.length) return { data: null, yamlError: doc.errors[0].message, yamlTooLarge: false }
  let data
  // 别名过多时 toJS 会抛错，当成格式错误处理。
  try { data = doc.toJS() } catch { return { data: null, yamlError: '别名（&、*）展开失败', yamlTooLarge: false } }
  if (data === null && allowEmpty) return { data: {}, yamlError: null, yamlTooLarge: false }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return { data: null, yamlError: '不是「键: 值」的格式', yamlTooLarge: false }
  }
  return { data, yamlError: null, yamlTooLarge: false }
}

/**
 * extras 是顶层多余文件，symlinks 是全部层级里的符号链接；skills 是 OpenBot 岗位逐一对应的技能模型。
 * files 供密钥、隐私扫描复用；不传时只放 squad.yaml。media 为 null 表示无目录，否则是该目录的条目。
 */
export function buildSquadModel(slug, { raw, extras = [], symlinks = [], files, skills = [], skillExtras = [], skillSymlinks = [], media = null }) {
  const scanned = files ?? (raw === null ? [] : [{ path: 'squad.yaml', size: utf8Bytes(raw), text: raw }])
  return {
    slug, raw, ...parseMapping(raw, SQUAD_YAML_BYTES),
    extras: [...extras], symlinks: [...symlinks], media: media?.map((file) => ({ ...file })) ?? null,
    skills: [...skills], skillExtras: [...skillExtras], skillSymlinks: [...skillSymlinks],
    files: scanned.map((file) => ({ ...file })),
  }
}

/** 岗位技能的纯模型：raw 为 null 表示缺文件或文件太大，frontmatter 用和 Bot 技能相同的解析器。 */
export function buildSquadSkill(role, { raw = null, size = 0, tooLarge = false } = {}) {
  const path = `skills/${role}/SKILL.md`
  const parsed = raw === null ? { data: null, body: '', error: null } : parseFrontmatter(raw)
  return {
    role, path, exists: raw !== null, raw, size, tooLarge,
    frontmatter: parsed.data, frontmatterError: parsed.error,
    frontmatterTooLarge: parsed.tooLarge === true, body: parsed.body,
  }
}

/** 策展文件不存在是正常情况（当空）：exists 为 false，data 是空映射。 */
export function buildCurationModel({ raw, symlink = false }) {
  if (raw === null) return { exists: false, raw, data: {}, yamlError: null, yamlTooLarge: false, symlink }
  return { exists: true, raw, ...parseMapping(raw, CURATION_YAML_BYTES, { allowEmpty: true }), symlink }
}
