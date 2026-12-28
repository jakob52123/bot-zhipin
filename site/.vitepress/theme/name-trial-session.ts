// 名字灰度的标签页状态：随机号、强制预览、埋点分组。不依赖 Vue，埋点和单测可以直接用。
import { TRIAL_WAIT_CLASS, isTrialSlug, armFor } from '../../../scripts/lib/name-trial.mjs'

export type NameArm = 'new' | 'old'

const SEED_KEY = 'bz-name-seed'
const FORCE_KEY = 'bz-name-force'

export interface Assignment { seed: string; force: NameArm | null }
let assignment: Assignment | undefined

function stored<T>(action: (store: Storage) => T): T | undefined {
  try { return action(sessionStorage) } catch { /* 存不了就只在本页有效 */ }
}

export function assignNameTrial(): Assignment {
  if (assignment) return assignment
  let seed = stored(store => store.getItem(SEED_KEY))
  if (!seed) {
    const fresh = [...crypto.getRandomValues(new Uint8Array(8))].map(byte => byte.toString(16).padStart(2, '0')).join('')
    stored(store => store.setItem(SEED_KEY, fresh))
    seed = fresh
  }
  // 自己看效果用：?names=new 全看新名字，?names=old 全看旧名字，?names=off 恢复随机。这种访问不计入灰度。
  const asked = new URLSearchParams(location.search).get('names')
  if (asked === 'new' || asked === 'old') stored(store => store.setItem(FORCE_KEY, asked))
  else if (asked === 'off') stored(store => store.removeItem(FORCE_KEY))
  const kept = asked === 'new' || asked === 'old' ? asked : stored(store => store.getItem(FORCE_KEY))
  return assignment = { seed, force: kept === 'new' || kept === 'old' ? kept : null }
}

export function currentAssignment(): Assignment | undefined {
  return assignment
}

/** 挂载后调用一次：定下这个标签页看到的名字，并放开首屏藏住的名字。 */
export function startNameTrial(): void {
  if (typeof window === 'undefined') return
  try { assignNameTrial() } catch { /* 定不下来就一直用旧名字 */ }
  // 名字在下一次渲染换好，渲染完再露出来。
  requestAnimationFrame(() => document.documentElement.classList.remove(TRIAL_WAIT_CLASS))
}

/** 埋点用：这个 Bot 在本标签页显示的是哪种名字。没参加灰度、或正在用 ?names= 看效果，都不记。 */
export function trackedArm(slug: unknown): NameArm | undefined {
  if (typeof window === 'undefined' || !isTrialSlug(slug)) return undefined
  const { seed, force } = assignNameTrial()
  return force ? undefined : armFor(seed, slug as string)
}
