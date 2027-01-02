import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ROOT, loadAllBots } from '../../scripts/lib/load-bots.mjs'
import { loadAllSquads } from '../../scripts/lib/load-squads.mjs'
import { changeKinds, releases, versionOf } from '../../site/.vitepress/changelog.ts'
import { pagePath } from '../../scripts/lib/share.mjs'

describe('更新日志数据', () => {
  it('按发布日期倒序，同日只有一条，版本号来自北京时间日历', () => {
    expect(releases.length).toBeGreaterThan(0)
    const dates = releases.map((item) => item.date)
    expect(dates).toEqual([...dates].sort((a, b) => b.localeCompare(a)))
    expect(new Set(dates).size).toBe(dates.length)
    for (const item of releases) {
      expect(item.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(changeKinds).toContain(item.kind)
      expect(item.title.length).toBeGreaterThan(0)
      expect(versionOf(item.date)).toBe(`v${item.date.slice(2).replaceAll('-', '.')}`)
    }
    expect(versionOf(releases[0].date)).toMatch(/^v\d{2}\.\d{2}\.\d{2}$/)
  })

  it('指向的 Bot 和小队都还在货架上；页面自己加载正文，页眉只拿版本号', () => {
    const bots = new Set(loadAllBots(join(ROOT, 'bots')).map((bot) => `/bots/${bot.slug}`))
    const squads = new Set(loadAllSquads(join(ROOT, 'squads')).map((squad) => `/squads/${squad.slug}`))
    for (const item of releases) {
      if (!item.target) continue
      expect(bots.has(item.target) || squads.has(item.target), item.target).toBe(true)
    }
    const config = readFileSync(join(ROOT, 'site/.vitepress/config.mts'), 'utf8')
    expect(config).toContain('changelogVersion: versionOf(releases[0].date)')
    expect(config).not.toMatch(/themeConfig:[\s\S]*releases,/)
    const theme = readFileSync(join(ROOT, 'site/.vitepress/theme/index.ts'), 'utf8')
    expect(theme).toContain('ChangelogLink')
    expect(theme).not.toContain("from '../../changelog'")
    expect(theme).not.toContain('changelog.ts')
    const page = readFileSync(join(ROOT, 'site/changelog.md'), 'utf8')
    expect(page).toContain('ChangelogPage')
    expect(pagePath('changelog.md')).toBe('/changelog')
    expect(existsSync(join(ROOT, 'site/.vitepress/theme/components/ChangelogPage.vue'))).toBe(true)
  })
})
