// 把每个 Bot 的截图和头像复制到 site/public/bot-assets/<slug>/，网站用 /bot-assets/<slug>/<文件名> 引用。
// 同时生成 site/public/api-data/slugs.json（全部 slug），计数接口靠它判断 slug 是否存在，见 docs/dev/API.md；
// 以及 squad-slugs.json（全部小队 slug），小队页的下架兜底（functions/squads/[slug].ts）靠它；
// prompt-slugs.json、skill-slugs.json 同理，给 functions/prompts/[slug].ts、functions/skills/[slug].ts 用。
// authors.json 是头像转发接口和作者页下架兜底共用的作者白名单。
// squad-media 清单给 Pages Function，参考片文件用 /squad-media/<slug>/<文件名> 引用。
// bot-assets、api-data 和各媒体目录都是生成物，已 gitignore；每次 dev / build 前重建。
import { copyFileSync, lstatSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { ROOT, BOTS_DIR, loadAllBots, loadBot } from './lib/load-bots.mjs'
import { SCHEMA_SHA256 } from './lib/validate/generated/bot-schema.mjs'
import { MAX_IMAGE_BYTES } from './lib/validate/images.mjs'
import { LIMITS } from './submission/bundle-core.mjs'
import { explanations, shelfData } from '../site/.vitepress/data/bots.mjs'
import { buildAuthors } from './lib/authors.mjs'
import { isPublicBot, isPublicSquad } from './lib/public-bot.mjs'
import { OPENBOT, platformOf } from './lib/platform.mjs'
import { publishSquadSkills, SQUAD_SKILLS_DIR } from './lib/squad-skills.mjs'
import { publishSquadMedia } from './lib/squad-media.mjs'
import { loadAllSquads, squadsDirFor } from './lib/load-squads.mjs'
import { promptsDirFor, skillsDirFor, loadEntries } from './lib/load-prompts-skills.mjs'
import { syncMedia } from './lib/media-assets.mjs'
import { isPublicEntry } from './lib/entry-summary.mjs'

const OUT = join(ROOT, 'site', 'public', 'bot-assets')
const API_DATA = join(ROOT, 'site', 'public', 'api-data')
function safeFile(root, file) {
  const parts = relative(root, file).split(sep)
  if (parts.includes('..') || !lstatSync(root, { throwIfNoEntry: false })?.isDirectory()) return false
  let path = root
  return parts.every((part, index) => {
    path = join(path, part)
    const stat = lstatSync(path, { throwIfNoEntry: false })
    return index === parts.length - 1 ? stat?.isFile() : stat?.isDirectory()
  })
}

export function syncAssets({
  botsDir = BOTS_DIR, squadsDir = squadsDirFor(botsDir), promptsDir = promptsDirFor(botsDir), skillsDir = skillsDirFor(botsDir),
  out = OUT, apiData = API_DATA, squadMediaOut = resolve(out, '../squad-media'),
} = {}) {
  const bots = loadAllBots(botsDir).filter(isPublicBot)
  // 小队校验失败就抛，不更新任何公开产物。
  const squadOptions = {
    squadsDir, botSlugs: bots.map((bot) => bot.data.slug),
    openbotSlugs: bots.filter((bot) => platformOf(bot.data) === OPENBOT).map((bot) => bot.data.slug),
  }
  const published = publishSquadSkills({ ...squadOptions, botsDir, out: join(ROOT, SQUAD_SKILLS_DIR) })
  const mediaManifest = publishSquadMedia({ ...squadOptions, out: squadMediaOut })
  rmSync(out, { recursive: true, force: true })
  mkdirSync(apiData, { recursive: true })
  writeFileSync(join(apiData, 'squad-media.json'), JSON.stringify(mediaManifest) + '\n')
  writeFileSync(join(apiData, 'slugs.json'), JSON.stringify(bots.map((b) => b.slug)) + '\n')
  // 和网站生成页面用同一个口径（shelfData），清单里有的小队才有页面。
  const models = loadAllSquads(squadsDir)
  const shelf = shelfData(bots, { squads: models.filter(isPublicSquad), curation: {} })
  const { squads } = shelf
  writeFileSync(join(apiData, 'squad-slugs.json'), JSON.stringify(squads.map((squad) => squad.slug)) + '\n')
  const keys = buildAuthors(shelf).map(author => author.key)
  writeFileSync(join(apiData, 'authors.json'), JSON.stringify(keys) + '\n')
  // 收录的 Prompt 和 Skill：和网站生成页面同一个口径（isPublicEntry），有页面的才进清单。
  syncMedia(promptsDir, resolve(out, '../media/prompts'))
  const slugsByKind = {}
  for (const [kind, dir] of [['prompt', promptsDir], ['skill', skillsDir]]) {
    slugsByKind[kind] = loadEntries(kind, dir).filter(isPublicEntry).map((entry) => entry.slug)
    writeFileSync(join(apiData, `${kind}-slugs.json`), JSON.stringify(slugsByKind[kind]) + '\n')
  }
  let commit = process.env.CF_PAGES_COMMIT_SHA
  if (!commit) {
    try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { /* 仓库导出包没有 git 元数据 */ }
  }
  commit ||= 'local'
  const template = loadBot('_template', join(ROOT, 'bots'))
  const context = {
    v: 1, commit, schemaSha256: SCHEMA_SHA256,
    index: bots.map(({ slug, data }) => ({
      slug, name: data.name, templateUrl: data.templateUrl, authorGithub: data.author?.github || null,
      addedAt: data.addedAt, external: data.external === true,
      // 中文叫法只在写了的时候带上（投稿预览里「改编自」那一行用）
      ...(typeof data.nameZh === 'string' && data.nameZh ? { nameZh: data.nameZh } : {}),
    })).sort((a, b) => a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0),
    template: { files: Object.fromEntries(template.files.filter((file) => file.text !== null && /\.(?:yaml|md)$/.test(file.path))
      .map((file) => [relative(template.dir, file.path).split('\\').join('/'), file.text])) },
    copy: explanations(),
    limits: { files: LIMITS.files, fileBytes: LIMITS.fileBytes, totalBytes: LIMITS.totalBytes, imageBytes: MAX_IMAGE_BYTES },
  }
  writeFileSync(join(apiData, 'submit-context.json'), JSON.stringify(context) + '\n')
  writeFileSync(join(apiData, 'build.json'), JSON.stringify({ commit, builtAt: new Date().toISOString() }) + '\n')
  let n = 0
  for (const bot of bots) {
    const dest = join(out, bot.slug)
    const files = [...bot.screenshots.filter((s) => s.isImage).map((s) => s.path), ...(bot.avatar ? [bot.avatar.path] : [])]
    for (const file of files) {
      // 复制前再次检查整个相对路径，不能经过符号链接目录或复制链接文件。
      if (!safeFile(botsDir, file)) continue
      mkdirSync(dest, { recursive: true })
      copyFileSync(file, join(dest, basename(file)))
      n++
    }
  }
  return { bots: bots.length, squads: squads.length, prompts: slugsByKind.prompt.length, skills: slugsByKind.skill.length, images: n, squadSkillFiles: published.files, squadMediaFiles: Object.keys(mediaManifest).length }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { bots, squads, prompts, skills, images, squadSkillFiles, squadMediaFiles } = syncAssets()
  console.log(`[sync-assets] ${bots} 个 Bot、${squads} 支小队、${prompts} 条 Prompt、${skills} 个 Skill；已复制 ${images} 个图片文件到 site/public/bot-assets/、${squadSkillFiles} 份岗位技能到 site/public/squad-skills/、${squadMediaFiles} 个参考片文件到 site/public/squad-media/，已写 site/public/api-data/ 清单`)
}
