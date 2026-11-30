import { describe, expect, it } from 'vitest'
import { GLINTS, LENS, shadePose, wearsShades } from '../../site/.vitepress/theme/wear'
import { avatarColor, faceOf, memberPortrait, portraitColor, usesImage } from '../../site/.vitepress/theme/avatar'
import { XAI_SHAPE_IDS, botFace, shapeRadii } from '../../site/.vitepress/theme/face'
import { BotEngine } from '../../site/.vitepress/theme/vendor/bloub/engine'
import { EXPRESSION_BY_ID } from '../../site/.vitepress/theme/vendor/bloub/expressions'
import { RAYON } from '../../site/.vitepress/theme/vendor/bloub/repere'
import { STATE_BY_ID } from '../../site/.vitepress/theme/vendor/bloub/states'
import { botOgInput, squadOgInput } from '../../scripts/lib/share.mjs'
import { stage } from '../../scripts/og/stage.mjs'

const eye = (x, y, { a = 1, k = 1, alpha = 1 } = {}) => ({ matrix: `matrix(${a},0,0,${k},${x},${y})`, alpha })
const pair = (options = {}, dx = 0, dy = 0) => [eye(-27 + dx, -8 + dy, options), eye(27 + dx, -8 + dy, options)]
const at = (lens) => lens.match(/translate\(([-\d.]+) ([-\d.]+)\)/).slice(1).map(Number)
const scale = (lens) => lens.match(/scale\(([-\d.]+) ([-\d.]+)\)/).slice(1).map(Number)
const first = (radii) => new BotEngine(RAYON, 'idle', radii, EXPRESSION_BY_ID.get('attentif'))

describe('镜架的几何', () => {
  it('两片镜片在两只眼睛的中心，跟着平移', () => {
    const still = shadePose(pair()), moved = shadePose(pair({}, 12, -5))
    expect(still.lenses.map(at)).toEqual([[-27, -8], [27, -8]])
    expect(moved.lenses.map(at)).toEqual([[-15, -13], [39, -13]])
    expect(moved.lenses.map(scale)).toEqual(still.lenses.map(scale))
  })
  it('两眼连线斜了，镜架跟着斜', () => {
    expect(shadePose(pair()).tilt).toBe(0)
    expect(shadePose([eye(-27, 0), eye(27, 54)]).tilt).toBeCloseTo(45)
    expect(shadePose([eye(-27, 10), eye(27, -10)]).tilt).toBeLessThan(0)
  })
  it('同样的中心，眨到几成都是同一副镜架：高度不跟着扁', () => {
    const open = shadePose(pair())
    for (const k of [.8, .4, .06]) expect(shadePose(pair({ k }))).toEqual(open)
  })
  it('转过去的一侧变窄，高度不变；挨得近的眼睛两片不叠', () => {
    const turned = shadePose([eye(-27, 0, { a: .6 }), eye(27, 0)])
    const [l, r] = turned.lenses.map(scale)
    expect(Math.abs(l[0])).toBeLessThan(r[0])
    expect(l[1]).toBe(r[1])
    const near = shadePose([eye(-15, 0), eye(15, 0)])
    expect(2 * 25 * scale(near.lenses[1])[0]).toBeLessThanOrEqual(30)
  })
  it('跟着眼睛淡出；少于两只眼睛、眼睛缩到一处就没有', () => {
    expect(shadePose(pair({ alpha: .3 })).alpha).toBeCloseTo(.3)
    expect(shadePose([eye(-27, 0, { alpha: .2 }), eye(27, 0)]).alpha).toBeCloseTo(.2)
    expect(shadePose(pair({ alpha: 0 }))).toBeNull()
    expect(shadePose([eye(0, 0)])).toBeNull()
    expect(shadePose([])).toBeNull()
    expect(shadePose([eye(-2, 0), eye(2, 0)])).toBeNull()
  })
  it('25 种形状的首帧都戴得上，两片镜片都在身体范围里', () => {
    for (const id of XAI_SHAPE_IDS) {
      const pose = shadePose(first(shapeRadii(id)).sample(0).eyes)
      expect(pose?.alpha, id).toBe(1)
      for (const [x, y] of pose.lenses.map(at)) expect(Math.hypot(x, y), id).toBeLessThan(100)
    }
  })
  it('眼睛看不见的变身，墨镜也不见；变回来又戴着', () => {
    for (const id of ['sleep', 'thinking', 'exclaim', 'alert']) {
      const engine = first(shapeRadii('squircle'))
      engine.setState(id, 1)
      expect(shadePose(engine.sample(1 + STATE_BY_ID.get(id).duration * .5 + .5).eyes), id).toBeNull()
      engine.setState('idle', 10)
      expect(shadePose(engine.sample(13).eyes)?.alpha, id).toBe(1)
    }
  })
})

describe('跟着 Bot 走', () => {
  const shelf = { slug: 'idea-stress-test', avatar: null }
  const role = { bot: 'idea-stress-test', custom: true, name: '岗位', avatar: null, wear: '墨镜', face: { shape: 'hex', color: '#1084FE' } }
  it('只认写在它自己身上的墨镜', () => {
    expect(wearsShades({ wear: '墨镜' })).toBe(true)
    for (const value of [{}, { wear: null }, { wear: '围巾' }, null, undefined]) expect(wearsShades(value)).toBe(false)
  })
  it('戴墨镜的不用位图（追不到眼睛），没戴的照旧用', () => {
    expect(usesImage({ ...shelf, avatar: '/a.png' })).toBe(true)
    expect(portraitColor({ ...shelf, avatar: '/a.png' })).toBe('#8a8a93')
    expect(usesImage({ ...shelf, avatar: '/a.png', wear: '墨镜' })).toBe(false)
    expect(portraitColor({ ...shelf, avatar: '/a.png', wear: '墨镜' })).toBe(avatarColor(shelf.slug))
  })
  it('岗位用自己的脸和颜色；和货架上的 Bot 撞了 slug 也不用人家的官方脸', () => {
    const portrait = memberPortrait(role, 'dev-team')
    expect(portrait.slug).toBe('dev-team/idea-stress-test')
    expect(faceOf(portrait)).toMatchObject({ shape: 'hex', color: '#1084fe', source: 'own' })
    expect(faceOf(portrait).radii).toBe(shapeRadii('hex'))
    expect(botFace(role.bot).source).toBe('official')
    expect(faceOf(memberPortrait({ ...role, face: null }, 'dev-team')).source).toBe('seed')
    expect(memberPortrait({ ...role, custom: false, face: undefined }, 'dev-team').slug).toBe(role.bot)
  })
  it('分享图：合影画上岗位自己的脸和墨镜；戴没戴、什么脸都算进版本号，没写的输入不变', () => {
    const squad = { slug: 'dev-team', name: '队', tagline: '一句', members: [role, { ...role, bot: 'b', wear: null }] }
    const svg = stage('squad', squad)
    expect(svg.split(LENS)).toHaveLength(3)
    expect(svg).toContain(GLINTS[0])
    expect(svg).toContain('#1084fe')
    expect(stage('bot', { slug: shelf.slug })).not.toContain(LENS)
    expect(stage('bot', { slug: shelf.slug, wear: '墨镜' })).toContain(LENS)
    const faces = { [role.bot]: { color: '#000000', shape: 'blob' } }
    expect(squadOgInput(squad, faces).members).toEqual([
      { bot: role.bot, name: '岗位', nameZh: null, face: { color: '#1084FE', shape: 'hex' }, wear: '墨镜' },
      { bot: 'b', name: '岗位', nameZh: null, face: { color: '#1084FE', shape: 'hex' } },
    ])
    expect(botOgInput({ slug: 'x', name: 'X', tagline: '一句', wear: null }, faces)).not.toHaveProperty('wear')
    expect(botOgInput({ slug: 'x', name: 'X', tagline: '一句', wear: '墨镜' }, faces).wear).toBe('墨镜')
  })
})
