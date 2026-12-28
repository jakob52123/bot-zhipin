import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { join } from 'node:path'
import { displayName, originalName, hasChinese } from '../../scripts/lib/bot-name.mjs'
import { ROOT, loadAllBots } from '../../scripts/lib/load-bots.mjs'
import {
  TRIAL_NAMES, TRIAL_STANDALONE_SLUGS, TRIAL_WAIT_CLASS, TRIAL_WAIT_SCRIPT,
  isTrialSlug, armFor, applyTrialName,
} from '../../scripts/lib/name-trial.mjs'

const slugs = Object.keys(TRIAL_NAMES)
const noNameZh = ['video-clip-sop', 'weight-coach', 'sweeper', 'memory-keeper']

describe('名单', () => {
  const bots = new Map(loadAllBots(join(ROOT, 'bots')).map((bot) => [bot.slug, bot]))

  it('正好 20 个，且和 bots/ 里的旧 displayName 一致', () => {
    expect(slugs).toHaveLength(20)
    expect(Object.isFrozen(TRIAL_NAMES)).toBe(true)
    expect([...TRIAL_STANDALONE_SLUGS]).toEqual(['video-clip-sop'])
    for (const slug of slugs) {
      const bot = bots.get(slug)
      expect(bot, slug).toBeDefined()
      const entry = TRIAL_NAMES[slug]
      expect(entry.old, slug).toBe(displayName(bot.data))
      expect(hasChinese(entry.name), slug).toBe(true)
      expect(entry.name, slug).not.toBe(entry.old)
      expect(['nick', 'plain']).toContain(entry.kind)
      expect(isTrialSlug(slug)).toBe(true)
    }
    expect(isTrialSlug('demo-prd-reviewer')).toBe(false)
    expect(TRIAL_WAIT_CLASS).toBe('bz-name-wait')
    expect(TRIAL_WAIT_SCRIPT).toContain(TRIAL_WAIT_CLASS)
  })

  it('四个没有 nameZh 的 Bot 仍在名单里', () => {
    for (const slug of noNameZh) {
      expect(bots.get(slug).data.nameZh ?? null, slug).toBe(null)
    }
    expect(slugs.filter((slug) => TRIAL_NAMES[slug].kind === 'plain')).toHaveLength(3)
    expect(slugs.filter((slug) => TRIAL_NAMES[slug].kind === 'nick' && !TRIAL_STANDALONE_SLUGS.has(slug))).toHaveLength(16)
  })
})

describe('armFor', () => {
  it('同一种子和 slug 结果稳定，换种子会换签', () => {
    expect(armFor('abcd', 'dr-eggbot')).toBe(armFor('abcd', 'dr-eggbot'))
    const seen = new Set(Array.from({ length: 40 }, (_, i) => armFor(`seed-${i}`, 'dr-eggbot')))
    expect(seen).toEqual(new Set(['new', 'old']))
  })

  it('多种子下接近一半一半，不同 Bot 不绑在一起', () => {
    const n = 4000
    for (const slug of slugs) {
      let neu = 0
      for (let i = 0; i < n; i++) if (armFor(`s${i}`, slug) === 'new') neu++
      expect(neu / n, slug).toBeGreaterThan(0.45)
      expect(neu / n, slug).toBeLessThan(0.55)
    }
    let same = 0
    for (let i = 0; i < n; i++) if (armFor(`s${i}`, 'dr-eggbot') === armFor(`s${i}`, 'memory-keeper')) same++
    expect(same / n).toBeGreaterThan(0.4)
    expect(same / n).toBeLessThan(0.6)
  })
})

describe('applyTrialName', () => {
  const egg = { slug: 'dr-eggbot', name: 'dr eggbot', nameZh: 'Bot 设计师' }
  const clip = { slug: 'video-clip-sop', name: '百搭剪辑' }
  const member = { bot: 'project-manager', name: 'Project Manager', nameZh: '项目经理' }

  it('非新名组、非名单、空对象都原样返回', () => {
    expect(applyTrialName(egg, 'old')).toBe(egg)
    expect(applyTrialName({ slug: 'other', name: '其他' }, 'new')).toEqual({ slug: 'other', name: '其他' })
    expect(applyTrialName(null, 'new')).toBe(null)
    expect(applyTrialName(undefined, 'new')).toBe(undefined)
  })

  it('有 nameZh 的只换中文叫法，英文原名仍作副标题', () => {
    const named = applyTrialName(egg, 'new')
    expect(named).toEqual({ ...egg, nameZh: 'Bot之母' })
    expect(displayName(named)).toBe('Bot之母')
    expect(originalName(named)).toBe('dr eggbot')
  })

  it.each(noNameZh)('%s 新名组不漏旧名，originalName 为 null', (slug) => {
    const bot = { slug, name: TRIAL_NAMES[slug].old }
    const named = applyTrialName(bot, 'new')
    expect(named).toEqual({ slug, name: TRIAL_NAMES[slug].name })
    expect(named).not.toHaveProperty('nameZh')
    expect(displayName(named)).toBe(TRIAL_NAMES[slug].name)
    expect(originalName(named)).toBe(null)
    expect(JSON.stringify(named)).not.toContain(TRIAL_NAMES[slug].old)
  })

  it('小队成员用 bot 字段识别，规则相同', () => {
    expect(applyTrialName(member, 'new')).toEqual({ ...member, nameZh: '催命bot' })
    expect(applyTrialName({ bot: 'sweeper', name: 'Sweeper / 清道夫' }, 'new')).toEqual({ bot: 'sweeper', name: '抠门bot' })
  })
})

describe('name-trial.ts 浏览器状态', () => {
  let store, loc
  beforeEach(() => {
    vi.resetModules()
    store = new Map()
    loc = { search: '' }
    vi.stubGlobal('window', {})
    vi.stubGlobal('location', loc)
    vi.stubGlobal('document', { createElement: () => ({}), documentElement: { classList: { remove: vi.fn() } } })
    vi.stubGlobal('requestAnimationFrame', (fn) => { fn(); return 1 })
    vi.stubGlobal('sessionStorage', {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, val) => store.set(key, val),
      removeItem: (key) => store.delete(key),
    })
    vi.stubGlobal('crypto', { getRandomValues: (bytes) => bytes.fill(7) })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  async function load() {
    return import('../../site/.vitepress/theme/name-trial.ts')
  }

  it('随机号写入 sessionStorage，同一标签页复用', async () => {
    const trial = await load()
    trial.startNameTrial()
    const seed = store.get('bz-name-seed')
    expect(seed).toMatch(/^[0-9a-f]{16}$/)
    expect(trial.trackedArm('dr-eggbot')).toBe(armFor(seed, 'dr-eggbot'))
    trial.startNameTrial()
    expect(store.get('bz-name-seed')).toBe(seed)
  })

  it('?names=new|old 强制预览并写入 bz-name-force，trackedArm 不记；off 恢复随机', async () => {
    loc.search = '?names=new'
    let trial = await load()
    trial.startNameTrial()
    expect(store.get('bz-name-force')).toBe('new')
    expect(trial.trackedArm('dr-eggbot')).toBeUndefined()
    expect(trial.withTrialName({ slug: 'dr-eggbot', name: 'dr eggbot', nameZh: 'Bot 设计师' }).nameZh).toBe('Bot之母')

    vi.resetModules()
    loc.search = ''
    trial = await load()
    trial.startNameTrial()
    expect(store.get('bz-name-force')).toBe('new')
    expect(trial.trackedArm('dr-eggbot')).toBeUndefined()

    vi.resetModules()
    loc.search = '?names=old'
    trial = await load()
    trial.startNameTrial()
    expect(store.get('bz-name-force')).toBe('old')
    expect(trial.withTrialName({ slug: 'weight-coach', name: '减重教练' }).name).toBe('减重教练')

    vi.resetModules()
    loc.search = '?names=off'
    trial = await load()
    trial.startNameTrial()
    expect(store.has('bz-name-force')).toBe(false)
    expect(trial.trackedArm('dr-eggbot')).toBe(armFor(store.get('bz-name-seed'), 'dr-eggbot'))
  })

  it('SSR 下 trackedArm 为 undefined，startNameTrial 不报错', async () => {
    vi.stubGlobal('window', undefined)
    const trial = await load()
    expect(trial.trackedArm('dr-eggbot')).toBeUndefined()
    expect(() => trial.startNameTrial()).not.toThrow()
  })
})
