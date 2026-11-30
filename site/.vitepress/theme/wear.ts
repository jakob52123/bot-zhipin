// 墨镜：Bot 的一种形象，写在 bot.yaml 或 OpenBot 岗位的 wear 上（取值在 schema 里定义）。
// 这里只有纯几何：动的、静的、分享图三处画的是同一副镜架。

export const SHADES = '墨镜'
export const wearsShades = (bot: { wear?: string | null } | null | undefined) => bot?.wear === SHADES

/** 一片镜片，圆心在眼睛正中。 */
export const LENS = 'M-25 -17C-25 -21 -22 -23 -18 -23H19C23 -23 26 -21 26 -17V-4C26 12 17 22 2 22C-15 22 -25 11 -25 -4Z'
/** 镜片上的两道反光。 */
export const GLINTS = ['M-12 -17 L-2 -17 L-14 6 L-20 -2 Z', 'M4 -17 L9 -17 L-5 10 L-9 7 Z'] as const

export interface ShadeEye { matrix: string; alpha?: number }
export interface ShadePose {
  /** 整副绕两眼中点放大一档：远看也是墨镜，不是两个小黑点 */
  zoom: string
  lenses: [string, string]
  bridge: string
  /** 跟着眼睛淡出 */
  alpha: number
  /** 两眼连线的角度（度） */
  tilt: number
}

const ZOOM = 1.32
// 两只眼睛挨得比这还近，是在变身（缩成一点、转到侧面）：镜片跟着淡出，不糊成一团。
const GAP_GONE = 14, GAP_FULL = 24
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const numbers = (matrix: string) => matrix.slice(7, -1).split(',').map(Number)

/**
 * 两只眼睛在哪、转到哪，镜片就在哪；少于两只眼睛就没有墨镜。
 * 只读眼睛的中心和横向透视（matrix 的 a）：眨眼改的是纵向那一列，镜片高度不跟着扁。
 */
export function shadePose(eyes: readonly ShadeEye[]): ShadePose | null {
  if (eyes.length !== 2) return null
  const [l, r] = eyes.map((eye) => numbers(eye.matrix))
  const dx = r[4] - l[4], dy = r[5] - l[5], gap = Math.hypot(dx, dy)
  const alpha = Math.min(eyes[0].alpha ?? 1, eyes[1].alpha ?? 1) * clamp((gap - GAP_GONE) / (GAP_FULL - GAP_GONE), 0, 1)
  if (!(alpha > 0)) return null
  const rad = Math.atan2(dy, dx), tilt = rad * 180 / Math.PI
  // 转过去的那一侧镜片变窄；再按两眼距离收一点，眼睛挨得近的脸（水滴）两片不会叠成一条。高度收得少，盖得住眼睛。
  const fit = clamp(gap / 55, .8, 1.08)
  const width = (m: number[]) => clamp(Math.abs(m[0]), .42, 1) * clamp(gap / 55, .5, 1.08)
  const place = (m: number[], flip: number) => `translate(${m[4].toFixed(2)} ${m[5].toFixed(2)}) rotate(${tilt.toFixed(2)}) scale(${(flip * width(m)).toFixed(3)} ${fit.toFixed(3)})`
  const cos = Math.cos(rad), sin = Math.sin(rad)
  const edge = (m: number[], side: number) => {
    const w = 24 * width(m), up = 13 * fit
    return [m[4] + side * w * cos + up * sin, m[5] + side * w * sin - up * cos]
  }
  const a = edge(l, 1), b = edge(r, -1)
  const top = [(a[0] + b[0]) / 2 + 4 * sin, (a[1] + b[1]) / 2 - 4 * cos]
  const mx = (l[4] + r[4]) / 2, my = (l[5] + r[5]) / 2
  return {
    zoom: `translate(${(mx * (1 - ZOOM)).toFixed(2)} ${(my * (1 - ZOOM)).toFixed(2)}) scale(${ZOOM})`,
    lenses: [place(l, -1), place(r, 1)],
    bridge: `M${a[0].toFixed(2)} ${a[1].toFixed(2)}Q${top[0].toFixed(2)} ${top[1].toFixed(2)} ${b[0].toFixed(2)} ${b[1].toFixed(2)}`,
    alpha,
    tilt,
  }
}
