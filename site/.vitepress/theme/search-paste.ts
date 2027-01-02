// 搜索框里粘进来的安装提示词、组队提示词或本站地址：认出是哪一条，不走普通检索。
// 纯函数，不碰 DOM。换行在输入框里会变成空格；全角标点用 NFKC 收成半角。

const SLUG = '([a-z0-9]+(?:-[a-z0-9]+)*)'
const BOT_REPO = new RegExp(`github\\.com/jakob52123/bot-zhipin/tree/[^/\\s]+/bots/${SLUG}`, 'i')
const BOT_PAGE = new RegExp(`(?:bot\\.jiachengbo\\.com|bot-zhipin\\.pages\\.dev)/bots/${SLUG}|/bots/${SLUG}(?:[^a-z0-9-]|$)`, 'i')
const SQUAD_PAGE = new RegExp(`(?:bot\\.jiachengbo\\.com|bot-zhipin\\.pages\\.dev)/squads/${SLUG}|/squads/${SLUG}(?:[^a-z0-9-]|$)`, 'i')
const SQUAD_SKILL = new RegExp(`/squad-skills/${SLUG}/`, 'i')
const INSTALL_HEAD = /^(?:请帮我装上这个 Bot|请帮我安装一个 Bot)/
const SQUAD_HEAD = /请为我建一支「([^」]+)」|请在我的 Grok Bot 里创建「([^」]+)」/

export interface PasteBot { slug: string; platform?: string | null; repoFiles?: boolean }
export interface PasteSquad { slug: string; name: string; platform?: string | null }
export interface PasteHit {
  kind: 'bot' | 'squad'
  slug: string
  /** 粘进来的是提示词正文（不只是网址）时，面板上方要提示发给谁 */
  prompt: boolean
  openbot: boolean
}

const fold = (query: string) => query.normalize('NFKC').replace(/\s+/g, ' ').trim()

const slugOf = (text: string, pattern: RegExp) => {
  const match = text.match(pattern)
  return match?.[1] ?? match?.[2] ?? null
}

/** 从粘贴内容里认出货架上的 Bot 或小队；认不出或 slug 不在货架上时返回 null，交给普通搜索。 */
export function recognizeShelfPaste(query: string, bots: readonly PasteBot[], squads: readonly PasteSquad[]): PasteHit | null {
  const text = fold(query)
  if (!text) return null

  const botSlug = slugOf(text, BOT_REPO) ?? slugOf(text, BOT_PAGE)
  if (botSlug) {
    const bot = bots.find((item) => item.slug === botSlug)
    if (!bot) return null
    return { kind: 'bot', slug: bot.slug, prompt: bot.repoFiles !== false && INSTALL_HEAD.test(text) && BOT_REPO.test(text), openbot: bot.platform === 'OpenBot' }
  }

  const squadSlug = slugOf(text, SQUAD_PAGE) ?? slugOf(text, SQUAD_SKILL)
  if (squadSlug) {
    const squad = squads.find((item) => item.slug === squadSlug)
    if (!squad) return null
    const prompt = SQUAD_SKILL.test(text) || SQUAD_HEAD.test(text)
    return { kind: 'squad', slug: squad.slug, prompt, openbot: squad.platform === 'OpenBot' }
  }

  const named = text.match(SQUAD_HEAD)
  const name = named?.[1] ?? named?.[2]
  if (!name) return null
  const hits = squads.filter((item) => item.name === name)
  if (hits.length !== 1) return null
  return { kind: 'squad', slug: hits[0].slug, prompt: true, openbot: hits[0].platform === 'OpenBot' }
}

export function pasteHint(hit: PasteHit) {
  if (hit.kind === 'squad') return '把组队提示词粘贴到你的 AI 对话'
  return hit.openbot ? '这段话要发给 OpenBot 或 Grok Bot' : '这段话要发给 Grok Bot'
}
