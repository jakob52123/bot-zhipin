// 只逐字节发布通过校验且在公开小队白名单上的参考片文件。
import { copyFileSync, lstatSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { loadAllSquads } from './load-squads.mjs'
import { OPENBOT, platformOf } from './platform.mjs'
import { isPublicSquad } from './public-bot.mjs'
import { squadMediaPath } from './squad-reference.mjs'
import { validateSquads } from './validate/squads.mjs'

export function publishSquadMedia({ squadsDir, out, botSlugs, openbotSlugs, now }) {
  const loaded = loadAllSquads(squadsDir)
  const { errors } = validateSquads(loaded, { botSlugs, openbotSlugs, now })
  if (errors.length) {
    const first = errors[0]
    throw new Error(`小队校验未通过，未发布参考片：${first.file} ${first.where} ${first.problem}`)
  }
  const published = {}
  // out 是单独的产物目录，不保留撤回或改名的文件。
  rmSync(out, { recursive: true, force: true })
  for (const { slug, data } of loaded.filter(isPublicSquad)) {
    if (platformOf(data) !== OPENBOT || !data.reference) continue
    const squad = join(squadsDir, slug), media = join(squad, 'media')
    const dest = join(out, slug)
    mkdirSync(dest, { recursive: true })
    for (const file of [data.reference.video, data.reference.poster]) {
      const source = join(media, file)
      // copyFileSync 会跟随链接，复制前再对相对路径逐层 lstat。
      if (![squadsDir, squad, media].every((dir) => lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) ||
          !lstatSync(source, { throwIfNoEntry: false })?.isFile()) {
        throw new Error(`参考片 ${slug}/media/${file} 不是可发布的真实文件`)
      }
      const target = join(dest, file)
      copyFileSync(source, target)
      published[squadMediaPath(slug, file)] = lstatSync(target).size
    }
  }
  return published
}
