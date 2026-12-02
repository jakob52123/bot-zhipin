import { faceColors, shapeRadii } from '../../site/.vitepress/theme/face.ts'
import { faceOf, memberPortrait } from '../../site/.vitepress/theme/avatar.ts'
import { GLINTS, LENS, shadePose, wearsShades } from '../../site/.vitepress/theme/wear.ts'
import { BotEngine } from '../../site/.vitepress/theme/vendor/bloub/engine.ts'
import { EXPRESSION_BY_ID } from '../../site/.vitepress/theme/vendor/bloub/expressions.ts'
import { RAYON } from '../../site/.vitepress/theme/vendor/bloub/repere.ts'
import { HERO_MASCOTS } from '../../site/.vitepress/meta.mjs'

// 和页面上同一副镜架（BotShades.vue 戴好的样子）。
function shades(eyes) {
  const pose = shadePose(eyes)
  if (!pose) return ''
  const glints = GLINTS.map((d, i) => `<path fill="#fff" opacity="${i ? .13 : .2}" d="${d}"/>`).join('')
  const lenses = pose.lenses.map((at, i) => `<g transform="${at}"><path fill="#131317" stroke="#fff" stroke-opacity=".14" stroke-width="1.5" d="${LENS}"/><g${i ? '' : ' transform="scale(-1 1)"'}>${glints}</g></g>`).join('')
  return `<g opacity="${pose.alpha}" transform="${pose.zoom}"><path fill="none" stroke="#131317" stroke-width="8" stroke-linecap="round" d="${pose.bridge}"/>${lenses}</g>`
}
function face({ color, radii, wear }, { x, y, size }) {
  const frame = new BotEngine(RAYON, 'idle', radii, EXPRESSION_BY_ID.get('attentif')).sample(0)
  const eyes = frame.eyes.map(e => `<path fill="#16161b" d="${e.d}" transform="${e.matrix}" opacity="${e.alpha}"/>`).join('')
  return `<g transform="translate(${x} ${y}) scale(${size / 224})"><path fill="${faceColors(color).dark}" d="${frame.bodyPath}"/>${eyes}${wearsShades({ wear }) ? shades(frame.eyes) : ''}</g>`
}
function glow(id, x, y, rx, ry, color, opacity) {
  return `<defs><radialGradient id="${id}"><stop stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#${id})"/>`
}
export function squadPositions(n) {
  if (n <= 3) return Array.from({ length: n }, (_, i) => ({ size: 200, x: 330 + (i - (n - 1) / 2) * 170, y: 315 }))
  const top = Math.ceil(n / 2)
  // 上排四个（七个人）照原样会伸到右边的字底下：整组等比缩到和上排三个一样宽；六个人以内不变。
  const k = Math.min(1, 470 / ((top - 1) * 150 + 170))
  // 以左侧格点为起点，下行总是错半格；再把整组的包围盒对准舞台中央。
  const width = Math.max((top - 1) * 150, (n - top - 1) * 150 + 75) * k
  return Array.from({ length: n }, (_, i) => ({ size: 170 * k, x: 330 - width / 2 + (i < top ? i * 150 : (i - top) * 150 + 75) * k, y: 315 + (i < top ? -70 : 70) * k }))
}
export function stage(kind, data) {
  if (kind === 'bot') {
    const f = { ...faceOf({ slug: data.slug }), wear: data.wear }
    return glow('halo', 330, 315, 340, 340, faceColors(f.color).dark, .45) + face(f, { x: 330, y: 315, size: 340 })
  }
  if (kind === 'squad') {
    const faces = data.members.map(m => { const bot = memberPortrait(m, data.slug); return { ...faceOf(bot), wear: bot.wear } }), positions = squadPositions(faces.length)
    return faces.slice(0, 2).map((f, i) => glow(`halo${i}`, 240 + 180 * i, 315, 300, 300, faceColors(f.color).dark, .4)).join('') + faces.map((f, i) => face(f, positions[i])).join('')
  }
  return glow('halo', 600, 190, 300, 145, '#fff', .06) + HERO_MASCOTS.map(({ shape, color }, i) => face({ radii: shapeRadii(shape), color }, { x: 600 + (i - (HERO_MASCOTS.length - 1) / 2) * 112, y: 190, size: 88 })).join('')
}
