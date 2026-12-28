// 名字灰度（决策 90）：同一个 Bot 有新旧两个中文叫法，每个标签页随机看到一种，埋点记下看到的是哪种。
// 常量和纯函数在 scripts/lib/name-trial.mjs；标签页抽签在 name-trial-session.ts；这里只管 Vue 水合。
// 结束灰度：把胜出的名字写进 bot.yaml 的 nameZh，再清空 TRIAL_NAMES。
import { inject, ref } from 'vue'
import { previewMode } from './submit/preview-mode'
import {
  TRIAL_NAMES, TRIAL_STANDALONE_SLUGS, TRIAL_WAIT_CLASS, TRIAL_WAIT_SCRIPT,
  isTrialSlug, armFor, applyTrialName,
} from '../../../scripts/lib/name-trial.mjs'
import {
  assignNameTrial, currentAssignment, startNameTrial as startSession, trackedArm,
  type NameArm,
} from './name-trial-session'

export {
  TRIAL_NAMES, TRIAL_STANDALONE_SLUGS, TRIAL_WAIT_CLASS, TRIAL_WAIT_SCRIPT,
  isTrialSlug, armFor, applyTrialName, trackedArm,
}
export type { NameArm }
/** nick 是外号和梗，plain 是大白话；报告里分开看。 */
export type NameKind = 'nick' | 'plain'

// 水合之前是 null，页面和静态 HTML 一致（都是旧名字）；挂载后才换。
const live = ref<ReturnType<typeof assignNameTrial> | null>(null)

/** 挂载后调用一次：定下这个标签页看到的名字，并放开首屏藏住的名字。 */
export function startNameTrial(): void {
  if (typeof window === 'undefined') return
  startSession()
  live.value = currentAssignment() ?? null
}

type Named = { slug?: string | null; bot?: string | null; name?: string | null; nameZh?: string | null }

/** 界面上显示名字前先过一遍：抽到新名字的换掉叫法，其余原样返回。小队成员的标识在 bot 字段。 */
export function withTrialName<T extends Named | null | undefined>(bot: T): T {
  const slug = bot?.slug ?? bot?.bot
  if (!bot || !live.value || !isTrialSlug(slug)) return bot
  const { seed, force } = live.value
  return applyTrialName(bot, force ?? armFor(seed, slug as string)) as T
}

export const isTrialBot = (bot: Named | null | undefined) => isTrialSlug(bot?.slug ?? bot?.bot)

/** 组件里用这个：投稿预览要照投稿人写的名字显示，不参加灰度。 */
export function useTrialName() {
  const preview = inject(previewMode, false)
  return <T extends Named | null | undefined>(bot: T): T => preview ? bot : withTrialName(bot)
}
