// 名字灰度（决策 90）：纯函数和常量，不依赖 Vue 或浏览器。构建脚本、报告和页面共用。
// 只换界面上的名字。排序、网页标题、分享图、catalog.json、/data 都用 bot.yaml 里的旧名字。

/** nick 是外号和梗，plain 是大白话；报告里分开看。old 是当前 displayName。 */
export const TRIAL_NAMES = Object.freeze({
  'dr-eggbot': Object.freeze({ name: 'Bot之母', old: 'Bot 设计师', kind: 'nick' }),
  'project-manager': Object.freeze({ name: '催命bot', old: '项目经理', kind: 'nick' }),
  'video-clip-sop': Object.freeze({ name: '神剪bot', old: '百搭剪辑', kind: 'nick' }),
  'daily-lingo': Object.freeze({ name: '外语bot', old: '外语陪练', kind: 'plain' }),
  'weight-coach': Object.freeze({ name: '减肥bot', old: '减重教练', kind: 'plain' }),
  'red-team': Object.freeze({ name: '杠精bot', old: '反方辩手', kind: 'nick' }),
  critiquito: Object.freeze({ name: '毒舌bot', old: '界面挑刺师', kind: 'nick' }),
  'idea-stress-test': Object.freeze({ name: '泼冷水bot', old: '点子拆解员', kind: 'nick' }),
  'ai-claim-checker': Object.freeze({ name: '打假bot', old: 'AI 说法核查员', kind: 'nick' }),
  'the-interviewer': Object.freeze({ name: '拷问bot', old: '模拟面试官', kind: 'nick' }),
  'competitor-watch': Object.freeze({ name: '狗仔bot', old: '竞品盯梢员', kind: 'nick' }),
  'account-research': Object.freeze({ name: '查户口bot', old: '客户背调员', kind: 'nick' }),
  'steal-this-business': Object.freeze({ name: '吸星大法bot', old: '公司拆解员', kind: 'nick' }),
  'talent-discovery': Object.freeze({ name: '挖墙脚bot', old: '人才搜寻员', kind: 'nick' }),
  'distro-bot': Object.freeze({ name: '吆喝bot', old: '增长操盘手', kind: 'nick' }),
  'pm-bot': Object.freeze({ name: '需求bot', old: '需求撰写员', kind: 'plain' }),
  'copy-humanizer': Object.freeze({ name: '画皮bot', old: '去 AI 味编辑', kind: 'nick' }),
  decoder: Object.freeze({ name: '省流bot', old: '长文解读员', kind: 'nick' }),
  sweeper: Object.freeze({ name: '抠门bot', old: 'Sweeper / 清道夫', kind: 'nick' }),
  'memory-keeper': Object.freeze({ name: '记忆面包bot', old: '记忆管家', kind: 'nick' }),
})

/** 报告里单独成组，不并进「全部」和「外号与梗」。 */
export const TRIAL_STANDALONE_SLUGS = new Set(['video-clip-sop'])

/** 首屏等名字定下来之前先藏住参加灰度的名字，免得旧名字闪一下变成新的；脚本没起来时 1.5 秒后照常显示。 */
export const TRIAL_WAIT_CLASS = 'bz-name-wait'
export const TRIAL_WAIT_SCRIPT = `(function(c){c.add('${TRIAL_WAIT_CLASS}');setTimeout(function(){c.remove('${TRIAL_WAIT_CLASS}')},1500)})(document.documentElement.classList)`

export function isTrialSlug(slug) {
  return typeof slug === 'string' && Object.hasOwn(TRIAL_NAMES, slug)
}

/** 同一个随机号下，每个 Bot 各自抽签。末尾要充分打散：直接取 FNV 的最低位，不同 Bot 的结果会绑在一起。 */
export function armFor(seed, slug) {
  let h = 0x811c9dc5
  for (const char of `${seed}:${slug}`) h = Math.imul(h ^ char.codePointAt(0), 0x01000193)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 31) ? 'new' : 'old'
}

const hasNameZh = (bot) => typeof bot?.nameZh === 'string' && Boolean(bot.nameZh.trim())

/**
 * 抽到新名字时换界面上的叫法。
 * 有 nameZh 的：只换中文叫法，英文原名仍作灰色副标题。
 * 没有 nameZh 的：换 name 本身，不填 nameZh，避免旧中文名露成副标题。
 */
export function applyTrialName(bot, arm) {
  const slug = bot?.slug ?? bot?.bot
  if (!bot || arm !== 'new' || !isTrialSlug(slug)) return bot
  const entry = TRIAL_NAMES[slug]
  return hasNameZh(bot) ? { ...bot, nameZh: entry.name } : { ...bot, name: entry.name }
}
