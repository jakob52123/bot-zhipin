import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import YAML from 'yaml'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { ROOT, loadEnums } from '../../scripts/lib/load-bots.mjs'
import { loadSquad } from '../../scripts/lib/load-squads.mjs'
import { publishSquadMedia } from '../../scripts/lib/squad-media.mjs'
import { SQUAD_MEDIA_LIMIT } from '../../scripts/lib/squad-reference.mjs'
import { summarizeSquad } from '../../scripts/lib/squad-summary.mjs'
import { validateSquads } from '../../scripts/lib/validate/squads.mjs'

const slug = 'ugc-video-team'
const source = join(ROOT, 'squads', slug)
const now = new Date('2026-12-01T00:00:00Z')
const video = 'ref.mp4', poster = 'poster.jpg'
const paths = [`/squad-media/${slug}/${video}`, `/squad-media/${slug}/${poster}`]
let temp, squadsDir, squad, yaml, media, out
beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), 'bot-squad-media-'))
  squadsDir = join(temp, 'squads')
  squad = join(squadsDir, slug)
  cpSync(source, squad, { recursive: true })
  yaml = join(squad, 'squad.yaml')
  media = join(squad, 'media')
  out = join(temp, 'public')
})
afterEach(() => rmSync(temp, { recursive: true, force: true }))

function rewrite(edit) {
  const data = YAML.parse(readFileSync(yaml, 'utf8'))
  edit(data)
  writeFileSync(yaml, YAML.stringify(data))
}
const load = () => loadSquad(slug, squadsDir)
const errors = () => validateSquads([load()], { now }).errors
const publish = () => publishSquadMedia({ squadsDir, out, now })
const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')

it('白名单只发布源文件原字节；四句台词出摘要，已有小队不带 reference 键', () => {
  expect(errors()).toEqual([])
  expect(publish()).toEqual(Object.fromEntries(paths.map((path) => [path, readFileSync(join(media, path.split('/').at(-1))).length])))
  expect(sha(join(out, slug, video))).toBe('9e2088ce4ee0084b1c27a05e01c5af97737ca4335a2692bee074273a537c93f7')
  expect(sha(join(out, slug, poster))).toBe('cc01861fadf770abecbc725c1158d1ec22e65e1d5b1dba94db62eed56aaf6e0f')
  const options = { bots: new Map(), enums: loadEnums() }
  const summary = summarizeSquad(load(), options)
  expect(summary.reference).toMatchObject({ video: paths[0], poster: paths[1], tags: ['AI 生成', 'Wan 3.0', '20 秒'] })
  expect(summary.reference.lines.map(({ at, time }) => [at, time])).toEqual([[0.27, '0:00'], [4.45, '0:04'], [8.7, '0:08'], [15.9, '0:15']])
  expect(summary.reference.lines.map(({ en, zh }) => ({ en, zh }))).toEqual(load().data.reference.lines.map(({ en, zh }) => ({ en, zh })))
  expect(summary.members).toHaveLength(4)
  expect(summary.members.at(-1)).toMatchObject({ bot: 'ugc-edit', optional: true })
  for (const role of summary.members) expect(summary.kickoff).toContain(role.skillUrl)
  for (const oldSlug of ['dev-team', 'startup-kit', 'one-person-marketing']) {
    expect(summarizeSquad(loadSquad(oldSlug), options)).not.toHaveProperty('reference')
  }
})

it('声明、实物与白名单一一对应；拒绝多余文件或目录，改坏不碰旧发布物，移除后清旧产物', () => {
  expect(Object.keys(publish())).toEqual(paths)
  mkdirSync(join(media, 'nested'))
  writeFileSync(join(media, 'extra.mp4'), 'unlisted')
  rmSync(join(media, poster))
  expect(errors()).toEqual(expect.arrayContaining([
    expect.objectContaining({ file: `squads/${slug}/media/nested`, where: '多余文件' }),
    expect.objectContaining({ file: `squads/${slug}/media/extra.mp4`, where: '多余文件' }),
    expect.objectContaining({ where: 'reference.poster' }),
  ]))
  expect(publish).toThrow(/未发布参考片/)
  expect(existsSync(join(out, slug, poster))).toBe(true)
  rewrite((data) => delete data.reference)
  expect(errors()).toEqual(expect.arrayContaining([expect.objectContaining({ where: '多余目录' })]))
  rmSync(media, { recursive: true })
  expect(publish()).toEqual({})
  expect(existsSync(join(out, slug, poster))).toBe(false)
})

it.each(['squad', 'media', 'file'])('拒绝 %s 层符号链接，不发布链接指向的文件', (layer) => {
  const at = { squad, media, file: join(media, video) }[layer]
  const outside = join(temp, 'outside')
  cpSync(at, outside, { recursive: true })
  rmSync(at, { recursive: true })
  symlinkSync(outside, at)
  expect(errors().some(({ problem }) => problem.includes('符号链接'))).toBe(true)
  expect(publish).toThrow(/未发布参考片/)
  expect(existsSync(out)).toBe(false)
})

it('声明的名称对应目录不是实际文件', () => {
  rmSync(join(media, video))
  mkdirSync(join(media, video))
  expect(errors()).toEqual(expect.arrayContaining([expect.objectContaining({ where: '文件类型', problem: expect.stringContaining('真实文件') })]))
})

it.each([['video', video, poster], ['poster', poster, video]])('%s 拒绝冒用扩展名，允许大小上限但拒绝多一个字节', (field, file, other) => {
  const dest = join(media, file)
  writeFileSync(dest, readFileSync(join(media, other)).subarray(0, 64))
  expect(errors()).toEqual(expect.arrayContaining([expect.objectContaining({ file: `squads/${slug}/media/${file}`, where: '文件头' })]))
  cpSync(join(source, 'media', file), dest)
  truncateSync(dest, SQUAD_MEDIA_LIMIT[field])
  expect(errors()).toEqual([])
  truncateSync(dest, SQUAD_MEDIA_LIMIT[field] + 1)
  expect(errors()).toEqual(expect.arrayContaining([expect.objectContaining({ file: `squads/${slug}/media/${file}`, where: '文件大小' })]))
})

it.each([
  ['跨目录文件名', 'reference.video', (ref) => { ref.video = '../ref.mp4' }],
  ['外链文件名', 'reference.video', (ref) => { ref.video = 'https://example.test/ref.mp4' }],
  ['封面不收 PNG', 'reference.poster', (ref) => { ref.poster = 'poster.png' }],
  ['空标签', 'reference.tags.0', (ref) => { ref.tags = [' '] }],
  ['缺少英文', 'reference.lines.0.en', (ref) => { delete ref.lines[0].en }],
  ['负数起点', 'reference.lines.0.at', (ref) => { ref.lines[0].at = -0.01 }],
  ['超过 600 秒', 'reference.lines.3.at', (ref) => { ref.lines[3].at = 600.01 }],
  ['重复起点', 'reference.lines.1.at', (ref) => { ref.lines[1].at = ref.lines[0].at }],
  ['台词倒序', 'reference.lines.2.at', (ref) => { ref.lines[2].at = 1 }],
])('校验 %s', (_, where, edit) => {
  rewrite((data) => edit(data.reference))
  expect(errors()).toEqual(expect.arrayContaining([expect.objectContaining({ where })]))
})

it.each(['Grok Bot', undefined])('%s 不是 OpenBot，不得写 reference', (platform) => {
  rewrite((data) => { data.platform = platform })
  expect(errors()).toEqual(expect.arrayContaining([expect.objectContaining({ where: 'reference' })]))
})
