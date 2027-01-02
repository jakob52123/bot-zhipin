<!--
  搜索命令面板：⌘K / Ctrl+K、「/」或 window 事件 bz-search-open 打开。
  关着的时候不渲染任何东西（SSR 也是），所以条目里的 LiveBot 只在打开期间存在。
  原检索在公用脚本里，打开面板就能搜。拆词单独成块：页面空闲时预加载，打开面板不等它。Prompt、Skills 的数据第一次打开时才加载。
-->
<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vitepress'
import { searchBots, searchLibrary, searchSquads, type SplitTerms } from '../search'
import { pasteHint, recognizeShelfPaste } from '../search-paste'
import { data as bots } from '../../data/bots.data.mjs'
import { data as squadData } from '../../data/squads.data.mjs'
import { data as collectionIndex } from '../../data/search-collections.data.mjs'
import { matchCollections } from '../shelf'
import BzIcon from './BzIcon.vue'
import { SHELF_COPY, SQUAD_COPY } from '../../meta.mjs'
import { track } from '../track'
import { previewMode } from '../submit/preview-mode'
import { EVENTS } from '../../../../functions/_lib/events'
import { displayName } from '../../../../scripts/lib/bot-name.mjs'
import { TRIAL_NAMES } from '../name-trial'
import { memberPortrait, portraitColor, usesImage, type PortraitMember } from '../avatar'
import { faceColors } from '../face'
import { markFor, type Kind } from '../library-marks'
import BotName from './BotName.vue'
import BotPortrait from './BotPortrait.vue'
import SquadStill from './SquadStill.vue'
import LibraryTile from './LibraryTile.vue'

interface PaletteBot {
  slug: string
  name: string
  nameZh?: string | null
  tagline: string
  category: string
  addedAt: string
  avatar: string | null
  wear?: string | null
  detailUrl: string
  platform?: string | null
  repoFiles?: boolean
  aliases?: string[]
}

interface PaletteSquad {
  slug: string
  name: string
  tagline: string
  formation: string
  detailUrl: string
  author: { name: string }
  platform?: string
  members: (PortraitMember & { bot?: string; name?: string | null; nameZh?: string | null; title: string | null; lead: boolean })[]
}

/** 收录条目（Prompt、Skill）里面板要用的字段，见 data/library-search.data.mjs。 */
interface PaletteEntry {
  slug: string
  title: string
  titleOriginal?: string
  name?: string
  purpose: string
  category: string
  author: { name: string }
  scenarios: string[]
  tags: string[]
  agents?: string[]
  detailUrl: string
}
interface PaletteLibrary { prompts: PaletteEntry[]; skills: PaletteEntry[] }

// 初始只露每组前几条，展开后继续用同一组结果、排序和键盘索引。
type ResultKind = 'bot' | 'squad' | Kind
const expanded = ref(new Set<ResultKind>())
const LIMIT = 8
const SQUAD_LIMIT = 3
const LIBRARY_LIMIT = 4
const LIST_ID = 'bz-search-list'
const optionId = (slug: string) => `bz-search-option-${slug}`
const squadOptionId = (slug: string) => `bz-search-squad-${slug}`
const entryOptionId = (kind: Kind, slug: string) => `bz-search-${kind}-${slug}`
// 小标题和导航栏（config.mts 的 modules）一致。
const LIBRARY_TITLES: Record<Kind, string> = { prompt: 'Prompt', skill: 'Skills' }
const squads = squadData as PaletteSquad[]
const squadBySlug = new Map(squads.map((squad) => [squad.slug, squad]))
// 搜索小队时，成员的灰度新名也能命中；命中后还原成原来的小队数据用于展示。
const searchableSquads = squads.map((squad) => ({
  ...squad,
  members: squad.members.map((member) => {
    const slug = member.bot
    if (!slug || !Object.hasOwn(TRIAL_NAMES, slug)) return member
    const extra = TRIAL_NAMES[slug].name
    const nameZh = [member.nameZh, extra].filter((value) => typeof value === 'string' && value.trim()).join(' ')
    return { ...member, nameZh }
  }),
}))
/** 小队条目前面的小合影：队长在前，再带两个队员。 */
function faces(squad: PaletteSquad) {
  const lead = squad.members.find((member) => member.lead)
  const rest = squad.members.filter((member) => member !== lead)
  return [...(lead ? [lead] : []), ...rest].slice(0, 3).map((member) => memberPortrait(member, squad.slug))
}
// 空状态里睡着的那只：固定 slug，种子配色算出来是蓝色（货架空状态的 empty-shelf 是红色，放在这里像报错）。
const SLEEPER = { slug: 'search-empty', name: '', avatar: null }

// 键帽里的箭头用 SVG 画：各系统字体里的 ↑ ↓ ↵ 粗细、宽度都不一样。
const GLYPHS = {
  up: 'M8 12.5v-9M4.5 7 8 3.5 11.5 7',
  down: 'M8 3.5v9M4.5 9 8 12.5 11.5 9',
  enter: 'M12.5 3.5v4a2 2 0 0 1-2 2H3M6 6.5l-3 3 3 3',
} as const
const HINTS = [
  { keys: ['up', 'down'], label: '选择' },
  { keys: ['enter'], label: '打开' },
  { keys: ['esc'], label: '关闭' },
] as const

// 没输入时列的是「全部 Bot」，顺序和货架的「最新」一致：新上架的在前，同一天按显示出来的名字。
const byName = new Intl.Collator('zh-CN')
const shelf: PaletteBot[] = [...(bots as PaletteBot[])].sort((a, b) =>
  String(b.addedAt).localeCompare(String(a.addedAt)) || byName.compare(displayName(a), displayName(b)))
  // 名字灰度期间，新旧名字都能搜到，不管这个人看到的是哪种。
  .map((bot) => Object.hasOwn(TRIAL_NAMES, bot.slug) ? { ...bot, aliases: [TRIAL_NAMES[bot.slug].name] } : bot)

const router = useRouter()
const route = useRoute()
const preview = inject(previewMode, false)
const open = ref(false)
let openedVia: (typeof EVENTS.search.via.values)[number]
const query = ref('')
const active = ref(0)
const panel = ref<HTMLElement>()
const input = ref<HTMLInputElement>()
const scroller = ref<HTMLElement>()

// Prompt、Skills 的数据：第一次打开面板时 import()，之后一直用这一份。没到之前这两组先不出现，到了再补在最后，
// 前面的条目和选中项都不动。加载失败只影响收录库，允许原地重试。
const library = shallowRef<PaletteLibrary | null>(null)
const loadingLibrary = ref(false)
async function loadLibrary() {
  if (loadingLibrary.value || library.value) return
  loadingLibrary.value = true
  try {
    library.value = (await import('../../data/library-search.data.mjs')).data as PaletteLibrary
  } catch {
    // 部署后还开着的旧标签页：带 hash 的数据块可能已经没了，改读每次部署都是最新的 /data/index.json。
    // 两样都失败才算失败。开发时没有这个文件，不退。
    try {
      if (!import.meta.env.PROD) throw new Error('开发环境没有 /data/index.json')
      library.value = await fetchIndex()
    } catch {
      library.value = null
    }
  } finally {
    loadingLibrary.value = false
  }
}

/** /data/index.json 里的一条（字段见那份清单）；只取 Prompt、Skill，映射成面板用的形状。 */
interface IndexItem {
  kind?: unknown; slug?: unknown; title?: unknown; titleOriginal?: unknown; name?: unknown; agents?: unknown
  category?: unknown; purpose?: unknown; scenarios?: unknown; tags?: unknown; author?: unknown; detailUrl?: unknown
}
async function fetchIndex(): Promise<PaletteLibrary> {
  const response = await fetch('/data/index.json')
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const { items } = (await response.json()) as { items?: unknown }
  if (!Array.isArray(items)) throw new Error('index.json 没有 items')
  const text = (value: unknown) => typeof value === 'string' ? value : ''
  const texts = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
  const pick = (kind: string) => (items as IndexItem[])
    .filter((item) => item?.kind === kind && text(item.slug) && text(item.title) && text(item.detailUrl))
    .map((item): PaletteEntry => {
      const agents = texts(item.agents)
      return {
        slug: text(item.slug), title: text(item.title),
        ...(text(item.titleOriginal) ? { titleOriginal: text(item.titleOriginal) } : {}),
        ...(text(item.name) ? { name: text(item.name) } : {}),
        purpose: text(item.purpose), category: text(item.category), author: { name: text(item.author) },
        scenarios: texts(item.scenarios), tags: texts(item.tags), ...(agents.length ? { agents } : {}),
        // 清单里是绝对地址（正式域名），面板里用站内路径。
        detailUrl: new URL(text(item.detailUrl), location.origin).pathname,
      }
    })
  return { prompts: pick('prompt'), skills: pick('skill') }
}

// 拆词：页面空闲时预加载；打开面板时没有就再试。失败就静默退回原检索，下次打开再试。
const split = shallowRef<SplitTerms | null>(null)
const termsLoading = ref(false)
const termsSettled = ref(false)
let termsLoad: Promise<void> | null = null
function loadTerms() {
  if (split.value) return Promise.resolve()
  if (termsLoad) return termsLoad
  termsLoading.value = true
  termsSettled.value = false
  termsLoad = import('../search-terms.ts')
    .then((mod) => { split.value = mod.fallbackTerms })
    .catch(() => { /* 拆词没到就继续用原检索 */ })
    .finally(() => {
      termsLoading.value = false
      termsSettled.value = true
      termsLoad = null
    })
  return termsLoad
}

const typed = computed(() => query.value.trim() !== '')
// 粘进来的是本站条目地址或安装/组队提示词时，直接列出那一条，不走普通检索。
const pasted = computed(() => typed.value ? recognizeShelfPaste(query.value, shelf, squads) : null)
const collections = computed(() => pasted.value ? [] : matchCollections(collectionIndex, query.value))
const botStart = computed(() => collections.value.length)
// 没输入时列全部 Bot 和小队。有输入时先走原检索；拆词到了再给原来为零的组补结果。
const splitArg = computed(() => split.value ?? undefined)
const matches = computed(() => {
  if (!typed.value) return shelf
  if (pasted.value?.kind === 'bot') return shelf.filter((bot) => bot.slug === pasted.value!.slug)
  if (pasted.value?.kind === 'squad') return []
  return searchBots(shelf, query.value, Infinity, splitArg.value)
})
const results = computed(() => expanded.value.has('bot') ? matches.value : matches.value.slice(0, LIMIT))
const botMore = computed(() => matches.value.length > results.value.length)
const squadStart = computed(() => botStart.value + results.value.length + (botMore.value ? 1 : 0))
const squadMatches = computed(() => {
  if (!typed.value) return squads
  if (pasted.value?.kind === 'squad') return squads.filter((squad) => squad.slug === pasted.value!.slug)
  if (pasted.value?.kind === 'bot') return []
  return searchSquads(searchableSquads, query.value, Infinity, splitArg.value).map((squad) => squadBySlug.get(squad.slug) ?? squad)
})
const squadResults = computed(() => expanded.value.has('squad') ? squadMatches.value : squadMatches.value.slice(0, SQUAD_LIMIT))
const squadMore = computed(() => squadMatches.value.length > squadResults.value.length)
const botTitle = computed(() => typed.value ? 'Bot' : '全部 Bot')
// 输入了字、收录数据还没到，或原检索某组为零而拆词还在路上：先不下「没找到」的结论。
const libraryPending = computed(() => typed.value && loadingLibrary.value)
const libraryFailed = computed(() => !library.value && !loadingLibrary.value)
const termsPending = computed(() => typed.value && !split.value && !termsSettled.value)
const promptMatches = computed(() => pasted.value ? [] : searchLibrary(library.value?.prompts ?? [], query.value, Infinity, splitArg.value))
const skillMatches = computed(() => pasted.value ? [] : searchLibrary(library.value?.skills ?? [], query.value, Infinity, splitArg.value))
const expandLabel = (kind: ResultKind, total: number) =>
  kind === 'bot' ? `全部 ${total} 个 Bot`
    : kind === 'squad' ? `全部 ${total} 支小队`
    : kind === 'prompt' ? `全部 ${total} 条 Prompt`
    : `全部 ${total} 个 Skills`
const expandId = (kind: ResultKind) => `bz-search-expand-${kind}`
/** 收录的两组，start 是这组第一条在整串选项里的位置。 */
const libraryGroups = computed(() => {
  let start = squadStart.value + squadResults.value.length + (squadMore.value ? 1 : 0)
  return (['prompt', 'skill'] as const).map((kind) => {
    const all = (kind === 'prompt' ? promptMatches : skillMatches).value
    const items = expanded.value.has(kind) ? all : all.slice(0, LIBRARY_LIMIT)
    const more = all.length > items.length
    const group = { kind, title: LIBRARY_TITLES[kind], items, start, total: all.length, more }
    start += items.length + (more ? 1 : 0)
    return group
  })
})
const expandable = computed(() => [
  { kind: 'bot' as const, title: 'Bot', items: results.value, total: matches.value.length, start: botStart.value, more: botMore.value },
  { kind: 'squad' as const, title: SQUAD_COPY.title, items: squadResults.value, total: squadMatches.value.length, start: squadStart.value, more: squadMore.value },
  ...libraryGroups.value,
].filter(group => group.more))
function expand(group: typeof expandable.value[number]) {
  const firstNew = group.start + group.items.length
  expanded.value = new Set(expanded.value).add(group.kind)
  active.value = firstNew
  input.value?.focus({ preventScroll: true })
  revealActive()
}
function tryTask(task: string) {
  query.value = task
  input.value?.focus({ preventScroll: true })
}
// 只在输入命中时展示专题，沿用已有专题筛选链接。
const options = computed(() => [
  ...collections.value.map(({ slug }) => ({ id: `bz-search-collection-${slug}`, url: `/?c=${encodeURIComponent(slug)}#all`, kind: 'collection' as const, slug })),
  ...results.value.map((bot) => ({ id: optionId(bot.slug), url: bot.detailUrl, kind: 'bot' as const, slug: bot.slug })),
  ...(botMore.value ? [{ id: expandId('bot'), url: '', kind: 'expand' as const, slug: 'bot', group: expandable.value.find((group) => group.kind === 'bot') }] : []),
  ...squadResults.value.map((squad) => ({ id: squadOptionId(squad.slug), url: squad.detailUrl, kind: 'squad' as const, slug: squad.slug })),
  ...(squadMore.value ? [{ id: expandId('squad'), url: '', kind: 'expand' as const, slug: 'squad', group: expandable.value.find((group) => group.kind === 'squad') }] : []),
  ...libraryGroups.value.flatMap((group) => [
    ...group.items.map((entry) => ({ id: entryOptionId(group.kind, entry.slug), url: entry.detailUrl, kind: group.kind, slug: entry.slug })),
    ...(group.more ? [{ id: expandId(group.kind), url: '', kind: 'expand' as const, slug: group.kind, group }] : []),
  ]),
])
const activeId = computed(() => options.value[active.value]?.id)
const emptyText = computed(() => typed.value ? '没找到，换个词试试' : '货架上还没有 Bot')
const showEmpty = computed(() => !options.value.length && !libraryPending.value && !libraryFailed.value && !termsPending.value)
const showLibraryFail = computed(() => libraryFailed.value)
// 读屏播报和埋点共用完整命中数，不取列表截断后的条数。
const hitCounts = computed(() => ({
  collections: collections.value.length, bots: matches.value.length, squads: squadMatches.value.length,
  prompts: promptMatches.value.length, skills: skillMatches.value.length,
}))
/** 念给读屏用户听的结果数。这个节点一直在，只换文字，读屏才会稳定播报。 */
const status = computed(() => {
  const { collections: topics, bots: total, squads: teams, prompts, skills } = hitCounts.value
  if (!options.value.length) return showEmpty.value ? emptyText.value : ''
  const parts = [
    ...(topics ? [`${topics} 个专题`] : []),
    ...(total ? [`${total} 个 Bot${total > results.value.length ? `（列出前 ${LIMIT} 个）` : ''}`] : []),
    ...(teams ? [`${teams} 支小队${teams > squadResults.value.length ? `（列出前 ${SQUAD_LIMIT} 支）` : ''}`] : []),
    ...(prompts ? [`${prompts} 条 Prompt${prompts > libraryGroups.value[0].items.length ? `（列出前 ${LIBRARY_LIMIT} 条）` : ''}`] : []),
    ...(skills ? [`${skills} 个 Skill${skills > libraryGroups.value[1].items.length ? `（列出前 ${LIBRARY_LIMIT} 个）` : ''}`] : []),
  ]
  return `${typed.value ? '找到' : '共'} ${parts.join('，')}`
})

/** 分类标签染上 Bot 自己的颜色；自定义头像没有 Bot 色，用中性灰（CSS 里的回退值）。 */
function tint(bot: PaletteBot) {
  if (usesImage(bot)) return undefined
  const { light, dark } = faceColors(portraitColor(bot))
  return { '--sp-tint-light': light, '--sp-tint-dark': dark }
}
/** 收录条目的分类标签和砖底柔光用分类色，和收录库页面同一套（library-marks.ts）。 */
function entryTint(kind: Kind, entry: PaletteEntry) {
  const { color } = markFor(kind, entry.category)
  return { '--sp-tint-light': color, '--sp-tint-dark': color, '--bz-bot-color': color }
}

let opener: HTMLElement | null = null
let unlock: (() => void) | null = null

function lockScroll() {
  const { body, documentElement } = document
  const before = { overflow: body.style.overflow, paddingRight: body.style.paddingRight }
  // 滚动条占位置的系统（Windows 等）：补上它的宽度，页面不会在面板背后横跳。
  const gutter = window.innerWidth - documentElement.clientWidth
  if (gutter > 0) body.style.paddingRight = `${parseFloat(getComputedStyle(body).paddingRight) + gutter}px`
  body.style.overflow = 'hidden'
  return () => {
    body.style.overflow = before.overflow
    body.style.paddingRight = before.paddingRight
  }
}

let selectOnOpen = false

function focusInput() {
  input.value?.focus({ preventScroll: true })
  if (selectOnOpen && query.value) input.value?.select()
  selectOnOpen = false
  if (active.value > 0) revealActive()
}

function retryLoad() {
  if (!library.value) void loadLibrary()
  input.value?.focus({ preventScroll: true })
}

function show(via: typeof openedVia) {
  if (open.value) return
  openedVia = via
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  unlock = lockScroll()
  selectOnOpen = !!query.value
  open.value = true
  void loadTerms()
  loadLibrary()
  void nextTick(focusInput)
}

const showFromButton = () => show('button')

const resultRank = (index: number) => options.value.slice(0, index).filter((option) => option.kind !== 'expand').length
const pathOf = (url: string) => url.split(/[?#]/)[0] || '/'

// 所有关闭路径（包括 choose）只从这里记一次，在跳转前保留来源页和当前面板的数据。
function hide(index?: number) {
  if (!open.value) return
  const q = (input.value?.value ?? query.value).trim().replace(/\s+/g, ' ')
  if (q && !preview) {
    const pick = index === undefined ? undefined : options.value[index]
    const rank = index === undefined || !pick || pick.kind === 'expand' ? undefined : resultRank(index)
    track('search', {
      q: [...q].slice(0, EVENTS.search.q.max).join(''),
      ...(library.value ? { results: Object.values(hitCounts.value).reduce((sum, n) => sum + n, 0) } : {}),
      via: openedVia, picked: !!pick && pick.kind !== 'expand',
      ...(pick && pick.kind !== 'expand' ? { pick_type: pick.kind, pick_rank: rank } : {}),
    }, { slug: pick && pick.kind !== 'expand' ? pick.slug : null })
  }
  open.value = false
  // 只在选中跳转时保留查询、展开组和行号，不写地址或浏览器存储。
  if (index !== undefined) active.value = index
  else {
    query.value = ''
    expanded.value = new Set()
    active.value = 0
  }
  unlock?.()
  unlock = null
  const target = opener
  opener = null
  if (target?.isConnected) target.focus({ preventScroll: true })
}

// 选中跳转自己会改 path；这次变化不要再走「换页就清空」。跳完之前如果又打开面板，也不能被这次换页关掉。
let skipPathHide = false

function choose(index: number) {
  const option = options.value[index]
  if (!option) return
  if (option.kind === 'expand') {
    if (option.group) expand(option.group)
    return
  }
  hide(index)
  if (option.kind === 'collection' && route.path === '/') {
    // 首页只改查询参数时不会重新挂载，交给首页已有的筛选逻辑。
    window.dispatchEvent(new CustomEvent('bz-collection-pick', { detail: option.slug }))
    return
  }
  // 只有目标路径真的会变时才跳过「换页就收起」；停在当前页时不能把标记留下。
  if (pathOf(option.url) !== route.path) skipPathHide = true
  void router.go(option.url)
}

function move(step: number) {
  const count = options.value.length
  if (!count) return
  active.value = (active.value + step + count) % count
  input.value?.focus({ preventScroll: true })
  revealActive()
}
function revealActive() {
  void nextTick(() => {
    const node = activeId.value ? document.getElementById(activeId.value) : null
    const box = scroller.value
    if (!node || !box) return
    node.scrollIntoView({ block: 'nearest' })
    const heading = node.closest('.sp-group')?.querySelector('.sp-heading')
    if (!(heading instanceof HTMLElement)) return
    // 吸顶组名的 getBoundingClientRect 会停在滚动区顶上，scrollIntoView 会以为它已经到位。
    // 用组名在滚动内容里的位置，把当前组的组名滚到顶上，再保证选中行露出来。
    const top = heading.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    if (Math.abs(box.scrollTop - top) > 1) box.scrollTop = Math.max(0, top)
    node.scrollIntoView({ block: 'nearest' })
  })
}

// sync：同一次输入里先归零再渲染，不会闪一帧旧的选中项。
watch(query, () => {
  expanded.value = new Set()
  active.value = 0
  if (scroller.value) scroller.value.scrollTop = 0
}, { flush: 'sync' })
// 浏览器前进、后退换了页面：面板跟着收起。选中结果引起的那一次换页除外。
watch(() => route.path, () => {
  if (skipPathHide) {
    skipPathHide = false
    return
  }
  hide()
})

function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement
    && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
}

function onKeydown(event: KeyboardEvent) {
  // 输入法选字时的回车、Esc 归输入法管（Safari 只给 keyCode 229）。
  if (event.isComposing || event.keyCode === 229) return
  const mod = event.metaKey || event.ctrlKey
  if (mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    if (open.value) hide()
    else show('shortcut')
    return
  }
  if (!open.value) {
    if (event.key === '/' && !mod && !event.shiftKey && !event.altKey && !isTyping(event.target)) {
      if (document.querySelector('.VPNavBar.screen-open, [aria-modal="true"], dialog[open]')) return
      event.preventDefault()
      const localSearch = document.querySelector<HTMLInputElement>('#library-search')
      if (localSearch) localSearch.focus()
      else show('slash')
    }
    return
  }
  switch (event.key) {
    case 'Escape':
      event.preventDefault()
      hide()
      break
    case 'ArrowDown':
    case 'ArrowUp':
      event.preventDefault()
      move(event.key === 'ArrowDown' ? 1 : -1)
      break
    case 'Enter':
      // 焦点在按钮上时交给按钮自身处理。
      if (event.target === input.value) {
        event.preventDefault()
        choose(active.value)
      }
      break
    case 'Tab': {
      // Tab 可达示例和重试，方向键始终交给结果列表（含组内展开行）。
      event.preventDefault()
      const stops = Array.from(panel.value?.querySelectorAll<HTMLElement>('input, button') ?? [])
      const at = stops.indexOf(document.activeElement as HTMLElement)
      stops[(at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus()
      break
    }
  }
}

/** 焦点被别的脚本带到面板外面时，拉回输入框。 */
function onFocusin(event: FocusEvent) {
  if (open.value && panel.value && !panel.value.contains(event.target as Node)) {
    input.value?.focus({ preventScroll: true })
  }
}

/** 点面板里不可交互的地方（条目、小标题、提示条）不抢走输入框的焦点。 */
function keepFocus(event: MouseEvent) {
  if (!(event.target as Element).closest('input, button')) event.preventDefault()
}

// 只有按下和松开都落在遮罩上才算「点遮罩」：在输入框里拖选文字、拖出面板再松手不会误关。
let pressedBackdrop = false
function onBackdropDown(event: PointerEvent) {
  pressedBackdrop = event.target === event.currentTarget
}
function onBackdropClick(event: MouseEvent) {
  if (pressedBackdrop && event.target === event.currentTarget) hide()
  pressedBackdrop = false
}

function onHover(event: PointerEvent, index: number) {
  // 用 pointermove 而不是 mouseenter：键盘翻页让列表滚动时，停着不动的鼠标不会抢走选中项。
  if (event.pointerType !== 'touch' && active.value !== index) active.value = index
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('bz-search-open', showFromButton)
  document.addEventListener('focusin', onFocusin)
  const idle = window.requestIdleCallback?.bind(window) ?? ((cb: () => void) => window.setTimeout(cb, 1))
  idle(() => { void loadTerms() })
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('bz-search-open', showFromButton)
  document.removeEventListener('focusin', onFocusin)
  hide()
})
</script>

<template>
  <Teleport v-if="open" to="body">
    <div
      class="sp" data-testid="search-palette" role="dialog" aria-modal="true" aria-label="搜索 Bot、Prompt 和 Skills"
      @pointerdown="onBackdropDown" @click="onBackdropClick"
    >
      <div ref="panel" class="sp-panel" data-testid="search-panel" @mousedown="keepFocus">
        <div class="sp-field">
          <span class="sp-glass" aria-hidden="true">
            <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
              <circle cx="9" cy="9" r="5.5" /><path d="m13.2 13.2 3.3 3.3" />
            </svg>
          </span>
          <input
            ref="input" v-model="query" class="sp-input" data-testid="search-input" type="text"
            role="combobox" aria-label="搜索 Bot、Prompt 和 Skills" aria-expanded="true" aria-haspopup="listbox" aria-autocomplete="list"
            :aria-controls="LIST_ID" :aria-activedescendant="activeId"
            :placeholder="SHELF_COPY.searchPlaceholder"
            autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go"
          >
          <button type="button" class="sp-esc" aria-label="关闭搜索" @click="hide()"><kbd class="sp-key">esc</kbd></button>
        </div>

        <div ref="scroller" class="sp-scroll">
          <div v-if="!typed" class="sp-tools" role="group" aria-label="试试这些任务">
            <button v-for="task in ['剪视频', '改简历', '旅游攻略']" :key="task" type="button" data-testid="search-task" @click="tryTask(task)">{{ task }}</button>
          </div>
          <div v-if="showLibraryFail" class="sp-tools" role="alert" data-testid="search-library-fail">
            <span>Prompt 和 Skills 暂时无法搜索</span>
            <button type="button" data-testid="search-retry" @click="retryLoad">重试</button>
          </div>
          <div v-if="pasted?.prompt" class="sp-tools" data-testid="search-paste-hint">
            <span>{{ pasteHint(pasted) }}</span>
            <a v-if="pasted.kind === 'bot'" href="https://x.ai/bot#download" target="_blank" rel="noopener noreferrer">下载 Grok Bot</a>
          </div>
          <div :id="LIST_ID" class="sp-list" role="listbox" :aria-label="typed ? '结果' : '全部 Bot 和小队'">
            <div v-if="collections.length" class="sp-group" role="group" aria-label="专题" data-group="collection">
              <div class="sp-heading" aria-hidden="true" :data-count="collections.length">专题</div>
              <div v-for="(topic, index) in collections" :id="options[index].id" :key="topic.slug" class="sp-item" data-testid="search-collection" :data-slug="topic.slug"
                role="option" :aria-selected="index === active" @pointermove="onHover($event, index)" @click="choose(index)">
                <span class="sp-topic" aria-hidden="true"><BzIcon name="grid" /></span>
                <span class="sp-text"><span data-part="name">{{ topic.title }}</span><span data-part="tagline">{{ topic.blurb }}</span></span>
                <span class="sp-enter" aria-hidden="true">
                  <kbd class="sp-key"><svg class="sp-glyph" viewBox="0 0 16 16"><path :d="GLYPHS.enter" /></svg></kbd>
                </span>
              </div>
            </div>
            <div v-if="results.length" class="sp-group" role="group" :aria-label="botTitle" data-group="bot">
              <div class="sp-heading" aria-hidden="true" :data-count="matches.length">{{ botTitle }}</div>
              <div
                v-for="(bot, index) in results" :id="optionId(bot.slug)" :key="bot.slug"
                class="sp-item" data-testid="search-item" :data-slug="bot.slug" :style="tint(bot)"
                role="option" :aria-selected="botStart + index === active"
                @pointermove="onHover($event, botStart + index)" @click="choose(botStart + index)"
              >
                <span class="sp-face" aria-hidden="true">
                  <BotPortrait :bot="bot" :rest="botStart + index === active ? 'wide' : 'idle'" />
                </span>
                <span class="sp-text">
                  <span data-part="name"><BotName :bot="bot" small /></span>
                  <span data-part="tagline">{{ bot.tagline }}</span>
                </span>
                <span class="sp-tag">{{ bot.category }}</span>
                <span class="sp-enter" aria-hidden="true">
                  <kbd class="sp-key"><svg class="sp-glyph" viewBox="0 0 16 16"><path :d="GLYPHS.enter" /></svg></kbd>
                </span>
              </div>
              <div v-if="botMore" :id="expandId('bot')" class="sp-item sp-expand" data-testid="search-expand" data-kind="bot"
                role="option" :aria-selected="botStart + results.length === active"
                @pointermove="onHover($event, botStart + results.length)" @click="choose(botStart + results.length)">
                <span class="sp-face" aria-hidden="true"></span>
                <span class="sp-text"><span data-part="name">{{ expandLabel('bot', matches.length) }}</span></span>
                <span class="sp-expand-icon" aria-hidden="true"><BzIcon name="chevron-down" /></span>
              </div>
            </div>
            <!-- 小队单独一组，排在 Bot 后面；条目前面是一小张合影。 -->
            <div v-if="squadResults.length" class="sp-group" role="group" :aria-label="SQUAD_COPY.title" data-group="squad">
              <div class="sp-heading" aria-hidden="true" :data-count="squadMatches.length">{{ SQUAD_COPY.title }}</div>
              <div
                v-for="(squad, index) in squadResults" :id="squadOptionId(squad.slug)" :key="squad.slug"
                class="sp-item" data-testid="search-squad" :data-slug="squad.slug"
                role="option" :aria-selected="squadStart + index === active"
                @pointermove="onHover($event, squadStart + index)" @click="choose(squadStart + index)"
              >
                <span class="sp-face sp-team" aria-hidden="true">
                  <SquadStill v-for="face in faces(squad)" :key="face.slug" :bot="face" />
                </span>
                <span class="sp-text">
                  <span data-part="name">{{ squad.name }}</span>
                  <span data-part="tagline">{{ squad.tagline }}</span>
                </span>
                <span class="sp-enter" aria-hidden="true">
                  <kbd class="sp-key"><svg class="sp-glyph" viewBox="0 0 16 16"><path :d="GLYPHS.enter" /></svg></kbd>
                </span>
              </div>
              <div v-if="squadMore" :id="expandId('squad')" class="sp-item sp-expand" data-testid="search-expand" data-kind="squad"
                role="option" :aria-selected="squadStart + squadResults.length === active"
                @pointermove="onHover($event, squadStart + squadResults.length)" @click="choose(squadStart + squadResults.length)">
                <span class="sp-face" aria-hidden="true"></span>
                <span class="sp-text"><span data-part="name">{{ expandLabel('squad', squadMatches.length) }}</span></span>
                <span class="sp-expand-icon" aria-hidden="true"><BzIcon name="chevron-down" /></span>
              </div>
            </div>
            <!-- Prompt、Skills 各一组，排在小队后面；条目前面是收录库同款的分类砖，标签用分类色。 -->
            <template v-for="group in libraryGroups" :key="group.kind">
              <div v-if="group.items.length" class="sp-group" role="group" :aria-label="group.title" :data-group="group.kind">
                <div class="sp-heading" aria-hidden="true" :data-count="group.total">{{ group.title }}</div>
                <div
                  v-for="(entry, index) in group.items" :id="entryOptionId(group.kind, entry.slug)" :key="entry.slug"
                  class="sp-item" :data-testid="`search-${group.kind}`" :data-slug="entry.slug" :style="entryTint(group.kind, entry)"
                  role="option" :aria-selected="group.start + index === active"
                  @pointermove="onHover($event, group.start + index)" @click="choose(group.start + index)"
                >
                  <span class="sp-mark" aria-hidden="true">
                    <LibraryTile :kind="group.kind" :category="entry.category" :size="28" />
                  </span>
                  <span class="sp-text">
                    <span data-part="name">{{ entry.title }}</span>
                    <span data-part="tagline">{{ entry.purpose }}</span>
                  </span>
                  <span class="sp-tag">{{ entry.category }}</span>
                  <span class="sp-enter" aria-hidden="true">
                    <kbd class="sp-key"><svg class="sp-glyph" viewBox="0 0 16 16"><path :d="GLYPHS.enter" /></svg></kbd>
                  </span>
                </div>
                <div v-if="group.more" :id="expandId(group.kind)" class="sp-item sp-expand" data-testid="search-expand" :data-kind="group.kind"
                  role="option" :aria-selected="group.start + group.items.length === active"
                  @pointermove="onHover($event, group.start + group.items.length)" @click="choose(group.start + group.items.length)">
                  <span class="sp-mark" aria-hidden="true"></span>
                  <span class="sp-text"><span data-part="name">{{ expandLabel(group.kind, group.total) }}</span></span>
                  <span class="sp-expand-icon" aria-hidden="true"><BzIcon name="chevron-down" /></span>
                </div>
              </div>
            </template>
          </div>
          <p v-if="libraryPending && !options.length" class="sp-tools" aria-live="polite">正在搜索 Prompt 和 Skills…</p>
          <div v-if="showEmpty" class="sp-empty" data-testid="search-empty">
            <span class="sp-sleeper" aria-hidden="true"><BotPortrait :bot="SLEEPER" rest="sleep" /></span>
            <span>{{ emptyText }}</span>
          </div>
        </div>
        <p class="sp-sr" role="status">{{ status }}</p>

        <div class="sp-foot" aria-hidden="true">
          <span v-for="hint in HINTS" :key="hint.label" class="sp-hint">
            <kbd v-for="key in hint.keys" :key="key" class="sp-key">
              <template v-if="key === 'esc'">esc</template>
              <svg v-else class="sp-glyph" viewBox="0 0 16 16"><path :d="GLYPHS[key]" /></svg>
            </kbd>
            {{ hint.label }}
          </span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
/*
  颜色全部走主题 token（--bz-*），浅色、深色跟着主题走。
  只有遮罩和面板投影写死黑色：它们是压在页面上的暗层，两种主题下都该是黑的。
*/
.sp {
  --sp-top: min(15vh, 120px);
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: var(--sp-top) 16px 16px;
  background: rgba(0, 0, 0, .6);
  -webkit-backdrop-filter: blur(4px);
  backdrop-filter: blur(4px);
  color: var(--bz-ink);
  font-size: 14px;
  line-height: 20px;
  text-align: left;
  -webkit-tap-highlight-color: transparent;
  animation: sp-fade 160ms ease-out;
}
.sp-panel {
  flex: none;
  display: flex;
  flex-direction: column;
  width: min(640px, calc(100vw - 32px));
  max-height: calc(100vh - var(--sp-top) - 16px);
  max-height: calc(100dvh - var(--sp-top) - 16px);
  overflow: hidden;
  border: 1px solid var(--bz-border);
  border-radius: 16px;
  background: var(--bz-card);
  box-shadow: 0 32px 80px -16px rgba(0, 0, 0, .5), 0 12px 28px -12px rgba(0, 0, 0, .3);
  animation: sp-rise 160ms cubic-bezier(.2, .9, .3, 1);
}

/* 输入行：放大镜占一个头像的宽度，输入的字和下面条目的名字左对齐。 */
.sp-field {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  height: 56px;
  padding: 0 12px 0 18px;
  border-bottom: 1px solid var(--bz-border);
}
.sp-glass { flex: none; display: grid; place-items: center; width: 32px; color: var(--bz-text-3); }
.sp-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--bz-ink);
  font: inherit;
  font-size: 16px;
  line-height: 24px;
}
.sp-input::placeholder { color: var(--bz-text-3); opacity: 1; }
.sp-esc { flex: none; display: grid; place-items: center; min-width: 40px; height: 36px; border-radius: 8px; cursor: pointer; }
.sp-esc:hover .sp-key { color: var(--bz-ink); }
.sp-esc:focus-visible { outline: 2px solid var(--bz-ink); outline-offset: -2px; }

.sp-key {
  display: inline-grid;
  place-items: center;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border: 1px solid color-mix(in srgb, var(--bz-ink) 14%, transparent);
  border-radius: 4px;
  background: color-mix(in srgb, var(--bz-ink) 3%, transparent);
  box-shadow: 0 1px 0 color-mix(in srgb, var(--bz-ink) 8%, transparent);
  color: var(--bz-text-3);
  font: 500 11px/1 var(--vp-font-family-base);
  letter-spacing: .02em;
}
.sp-glyph { display: block; width: 12px; height: 12px; margin: 0 -2px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }

.sp-scroll {
  flex: 0 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  /* 顶上留出吸顶组名的高度（32px）：键盘翻到的条目不会藏在组名下面。 */
  scroll-padding: 40px 0 8px;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--bz-ink) 18%, transparent) transparent;
}
/* 组名：高 32px，吸在滚动区顶上，实底盖住滚过去的条目；下一组的组名到了会把它顶走。 */
.sp-heading {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 10px 10px 6px;
  background: var(--bz-card);
  font-size: 12px;
  line-height: 16px;
  color: var(--bz-text-3);
}
.sp-list { padding: 4px 8px 8px; }

/*
  每一行自成一层（isolation）：行里 Bot 名字（.bz-name 的 z-index 2）、队长小头像（z-index 1）只在行内比高低，
  不会压到吸顶的组名上，也不会隔着组名接住鼠标。
*/
.sp-item {
  --sp-tint: var(--sp-tint-light);
  isolation: isolate;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  padding: 8px 10px;
  border-radius: 10px;
  cursor: pointer;
}
.dark .sp-item { --sp-tint: var(--sp-tint-dark); }
.sp-item + .sp-item { margin-top: 2px; }
.sp-item[aria-selected="true"] { background: color-mix(in srgb, var(--bz-ink) 7%, transparent); }

/*
  LiveBot 的画布（viewBox ±112）四周只留一圈放动效的余量，身体约占 89%。
  画布放到 36px 并居中，身体正好撑满 32px 的头像位；溢出的 2px 在行内留白里。
*/
.sp-face { position: relative; flex: none; width: 32px; height: 32px; }
.sp-face :deep(svg) { position: absolute; top: -2px; left: -2px; width: 36px; height: 36px; pointer-events: none; }
.sp-face :deep(img) { display: block; width: 100%; height: 100%; border: 1px solid var(--bz-border); border-radius: 50%; object-fit: cover; }
.sp-item[aria-selected="true"] .sp-face { animation: sp-hop 360ms var(--bz-ease-pop); }

.sp-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.sp-text > span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.sp-text [data-part="name"] { font: 600 14px/20px var(--bz-font-display); color: var(--bz-ink); }
.sp-text [data-part="tagline"] { font-size: 13px; line-height: 18px; color: var(--bz-text-2); }

.sp-tag {
  flex: none;
  padding: 0 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--sp-tint, var(--bz-text-3)) 16%, transparent);
  color: var(--bz-text-2);
  font: 600 11px/20px var(--bz-font-display);
  white-space: nowrap;
}
/*
  选中（悬停）行底色又加深一层，深色主题下二级灰字压在亮色（琥珀、薄荷绿）的标签底上不到 4.5。
  照 §1b 标签的规矩，字换成「该色 40% 混 ink」：浅色下是深一档的同色，深色下是浅一档的同色。
*/
.sp-item[aria-selected="true"] .sp-tag { color: color-mix(in srgb, var(--sp-tint, var(--bz-text-3)) 40%, var(--bz-ink)); }
/* 「↵」的位置一直留着，选中项换来换去时分类标签不会左右跳。 */
.sp-enter { flex: none; display: grid; visibility: hidden; }
.sp-item[aria-selected="true"] .sp-enter { visibility: visible; }

.sp-heading::after { content: ' · ' attr(data-count); font-variant-numeric: tabular-nums; }
.sp-topic { flex: none; display: grid; place-items: center; width: 32px; height: 32px; background: var(--bz-surface-3); border-radius: var(--bz-r-control); }
.sp-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0; padding: 12px 16px 0; font-size: 13px; color: var(--bz-text-2); }
.sp-tools a { margin-left: auto; color: var(--bz-ink); }
.sp-tools button { min-height: 32px; padding: 4px 10px; border: 1px solid var(--bz-border-strong); border-radius: var(--bz-r-control); color: var(--bz-ink); cursor: pointer; }
.sp-tools button:hover, .sp-tools button:focus-visible { background: var(--bz-surface-3); }
.sp-tools button:focus-visible { outline: 2px solid var(--bz-ink); outline-offset: 2px; }
.sp-tools[role="alert"], p.sp-tools { padding-bottom: 12px; }
.sp-expand { color: var(--bz-text-2); }
.sp-expand .sp-text [data-part="name"] { font-weight: 500; color: var(--bz-text-2); }
.sp-expand-icon { flex: none; display: grid; place-items: center; margin-left: auto; color: var(--bz-text-3); }
@media (pointer: coarse) { .sp-tools button { min-height: 44px; } }
@media (max-height: 480px) {
  .sp { --sp-top: 8px; }
  .sp .sp-foot { display: none; }
}
/* 小合影：32px 的头像位里放三只小 Bot，队长在前面正中，两个队员在后面左右 */
.sp-team :deep(.squad-still) { position: absolute; width: 18px; height: 18px; pointer-events: none; }
.sp-team :deep(.squad-still:nth-child(1)) { z-index: 1; left: 5px; top: 12px; width: 22px; height: 22px; }
.sp-team :deep(.squad-still:nth-child(2)) { left: -2px; top: 0; }
.sp-team :deep(.squad-still:nth-child(3)) { left: 16px; top: 0; }
.sp-team :deep(.squad-still:nth-child(1):last-child) { left: 2px; top: 2px; width: 28px; height: 28px; }
/*
  Prompt、Skills 的分类砖：28px 的砖（砖的固定档位）居中放在 32px 的头像位里，方砖比圆头像显大，
  小一号看起来和 Bot 一样重。吉祥物占砖的 74%，和收录库左栏的分类砖一样。
*/
.sp-mark { flex: none; display: grid; place-items: center; width: 32px; height: 32px; }
.sp-mark :deep(.bz-tile > svg) { width: 74%; height: 74%; }
.sp-item[aria-selected="true"] .sp-mark { animation: sp-hop 360ms var(--bz-ease-pop); }
.sp-item[aria-selected="true"] .sp-mark :deep(.bz-tile::before) { opacity: 1; }
.sp-empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 16px 16px 36px; color: var(--bz-text-2); }
/*
  睡着的 Bot 是一颗上下弹的小球，一有输入会惊醒成「!」再睡回去。
  画布 94px（viewBox ±112）：小球 13px、「!」53px；只给它留 72px 的行高，画布透明的余量叠在上下留白里。
*/
.sp-sleeper { position: relative; display: block; width: 72px; height: 72px; }
.sp-sleeper :deep(svg) { position: absolute; top: -11px; left: -11px; width: 94px; height: 94px; pointer-events: none; }
/* 地上的影子：小球悬在它上面弹，「!」正好站在它上面。用 ::before，画在 Bot 下面。 */
.sp-sleeper::before {
  content: '';
  position: absolute;
  left: calc(50% - 16px);
  top: 59px;
  width: 32px;
  height: 7px;
  border-radius: 50%;
  background: radial-gradient(ellipse, color-mix(in srgb, var(--bz-ink) 16%, transparent), transparent 70%);
}
/* 深色主题的 ink 是亮色，拿来当影子会发白；换成比面板更暗的页面底色。 */
.dark .sp-sleeper::before { background: radial-gradient(ellipse, var(--bz-page), transparent 70%); }

.sp-sr {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
}

.sp-foot {
  flex: none;
  display: flex;
  align-items: center;
  gap: 16px;
  height: 40px;
  padding: 0 18px;
  border-top: 1px solid var(--bz-border);
  background: color-mix(in srgb, var(--bz-ink) 2.5%, transparent);
  color: var(--bz-text-3);
  font-size: 12px;
  line-height: 16px;
  white-space: nowrap;
}
.sp-hint { display: inline-flex; align-items: center; gap: 4px; }
.sp-hint .sp-key:last-of-type { margin-right: 2px; }

@keyframes sp-fade { from { opacity: 0; } }
@keyframes sp-rise { from { transform: scale(.98); } }
@keyframes sp-hop {
  40% { transform: translateY(-2px) scale(1.12); }
  70% { transform: translateY(0) scale(.97); }
}

@media (max-width: 480px) {
  .sp-field { padding: 0 8px 0 14px; gap: 10px; }
  .sp-foot { padding-inline: 14px; }
  .sp-heading { padding-inline: 8px; }
  .sp-tools { padding-inline: 14px; }
  .sp-list { padding-inline: 6px; }
  .sp-item { gap: 10px; padding-inline: 8px; }
}
@media (pointer: coarse) {
  .sp-esc { min-width: 44px; height: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  .sp-panel, .sp-item[aria-selected="true"] .sp-face, .sp-item[aria-selected="true"] .sp-mark { animation: none; }
  /* 减少动效时 LiveBot 停在醒着的静态脸，比小球大得多：画布缩一号，去掉给小球配的影子。 */
  .sp-sleeper :deep(svg) { top: -1px; left: -1px; width: 74px; height: 74px; }
  .sp-sleeper::before { display: none; }
}
</style>
