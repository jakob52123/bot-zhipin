<!--
  小队详情页：合影舞台 → 参考片（写了才有）→ 阵容 → 怎么配合 → 组队步骤 → 整队的代价 → 要知道的事。
  squad 的字段见 scripts/lib/squad-summary.mjs；copy 是权限和额度的说明（和 Bot 详情页同一份），只放在 title 和读屏文本里。
  Grok Bot 没有批量导入：成员逐个导入。点「导入」只记「已打开」，用户自己打勾才算「已导入」（localStorage，键 bz-squad-<slug>；存法和旧数据降级见 theme/squad.ts）。
  自建岗位使用同一段跨工具组队提示词。带 grokSetup 的队另有开工资料和跟踪表。
-->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import SquadLineup from './SquadLineup.vue'
import SquadFlow from './SquadFlow.vue'
import SquadReference from './SquadReference.vue'
import SquadWorksheets from './SquadWorksheets.vue'
import type { GrokSetup } from '../squad-worksheet'
import BotName from './BotName.vue'
import BotPortrait from './BotPortrait.vue'
import SquadStill from './SquadStill.vue'
import BzIcon from './BzIcon.vue'
import ExternalHint from './ExternalHint.vue'
import AuthorAvatar from './AuthorAvatar.vue'
import LiveAnnouncer from './LiveAnnouncer.vue'
import BotActions from './BotActions.vue'
import { SQUAD_COPY } from '../../meta.mjs'
import { memberPortrait, portraitColor, type PortraitMember } from '../avatar'
import { botPalette } from '../color'
import { track } from '../track'
import { reportClick } from '../heat'
import { announce } from '../announce'
import { nextPoke } from '../pitch'
import { isReducedMotion } from '../live/clock'
import { confirmMember, emptyProgress, openMember, parseProgress, progressCount, progressText, serializeProgress, squadStorageKey, type SquadProgress } from '../squad'
// 读屏文本和悬停提示里怎么称呼成员：有中文叫法用中文叫法。
import { displayName } from '../../../../scripts/lib/bot-name.mjs'
import { useTrialName } from '../name-trial'
import { OPENBOT } from '../../../../scripts/lib/platform.mjs'
import { wearsShades } from '../wear'
const named = useTrialName()

interface Member extends PortraitMember {
  title: string | null; does: string | null; lead: boolean; optional: boolean
  /** 自建岗位没有详情页和模板链接，OpenBot 岗位另有示例模型。 */
  slug?: string; detailUrl: string | null; templateUrl: string | null; originalTemplateUrl?: string | null
  engine?: string | null; quotaCost: string; platform?: string; repoFiles?: boolean; skills?: unknown[]; hasRoutines?: boolean; selfRunning?: boolean
  trial?: string | null; external?: boolean
}
interface Squad {
  slug: string; name: string; tagline: string; formation: string; origin: string; addedAt: string; platform?: string
  author: { name: string; github?: string | null; link: string | null; page: string | null }
  members: Member[]; leader: string | null
  grokSetup?: GrokSetup
  flow: { from: string; to: string; what: string | null }[]
  setup: { title: string | null; detail: string | null }[]
  kickoff: string | null; tryout: string | null; notes: string[]
  missing: { name: string | null; does: string | null }[]
  quota: { max: string | null; perMember: { bot: string; quotaCost: string }[] }
  permissions: { permission: string; bots: string[] }[]
  prerequisites: { bot: string; items: string[] }[]
  /** 参考片：只有写了的 OpenBot 小队才有这个键 */
  reference?: { video: string; poster: string; tags: string[]; lines: { at: number; time: string; en: string; zh: string }[] }
}
const props = withDefaults(defineProps<{ squad: Squad; copy?: { permissions: Record<string, string>; quota: Record<string, string> } }>(), {
  copy: () => ({ permissions: {}, quota: {} }),
})

const bySlug = computed(() => new Map(props.squad.members.map((member) => [member.bot, member])))
const member = (slug: string) => bySlug.value.get(slug)!
const leader = computed(() => props.squad.leader ? bySlug.value.get(props.squad.leader) ?? null : null)
const openbot = computed(() => props.squad.platform === OPENBOT)
const byPrompt = computed(() => openbot.value || !!props.squad.grokSetup)
const portrait = (item: Member) => memberPortrait(item, props.squad.slug)
const palette = (item: Member) => botPalette(portraitColor(portrait(item)))
// 名字和岗位一样的只写一遍。
function title(item: Member) {
  if (props.squad.grokSetup && item.title && item.name.endsWith(item.title)) return null
  return openbot.value && item.title === item.name ? null : item.title
}
const hasFlow = computed(() => props.squad.flow.some((step) => step.what))

/* ---------- 组队进度：只在本机记住；打勾才算已导入 ---------- */
const progress = ref<SquadProgress>(emptyProgress())
const done = (slug: string) => progress.value.confirmed.includes(slug)
const opened = (slug: string) => !done(slug) && progress.value.opened.includes(slug)
const slugs = computed(() => props.squad.members.map((item) => item.bot))
const count = computed(() => progressCount(props.squad.members, progress.value))
const progressLine = computed(() => progressText(count.value))
const storageKey = () => squadStorageKey(props.squad.slug)
const actionBot = (item: Member) => ({ ...item, slug: item.slug || item.bot })
/** 改之前先读一遍本机记录：别的标签页刚改过的不被这页的旧状态盖掉。 */
function latest(): SquadProgress {
  try {
    const raw = localStorage.getItem(storageKey())
    if (raw !== null) return parseProgress(raw, slugs.value)
    return emptyProgress()
  } catch { /* 读不了就用这页记着的 */ }
  return progress.value
}
function save(next: SquadProgress) {
  progress.value = next
  try { localStorage.setItem(storageKey(), serializeProgress(next)) } catch { /* 隐私模式存不了：这次访问里照常打勾 */ }
}
function markOpened(slug: string) {
  save(openMember(latest(), slug, slugs.value))
}
function toggle(slug: string) {
  const current = latest()
  save(confirmMember(current, slug, !current.confirmed.includes(slug), slugs.value))
  void announce(progressLine.value)
}
function sync(event: StorageEvent) {
  if (event.key === storageKey()) progress.value = parseProgress(event.newValue, slugs.value)
  else if (event.key === null) progress.value = emptyProgress()
}
function load() {
  try { progress.value = parseProgress(localStorage.getItem(storageKey()), slugs.value) } catch { progress.value = emptyProgress() }
}

/* ---------- 活的：点谁戳谁，导入的那只「嗖」一下 ---------- */
const photo = ref<InstanceType<typeof SquadLineup>>()
const rowPortraits = new Map<string, InstanceType<typeof BotPortrait>>()
const keep = (slug: string) => (el: unknown) => { if (el) rowPortraits.set(slug, el as InstanceType<typeof BotPortrait>); else rowPortraits.delete(slug) }
const hoveredRow = ref<string | null>(null)
function enterRow(event: PointerEvent, slug: string) { if (event.pointerType === 'mouse') hoveredRow.value = slug }
function leaveRow(event: PointerEvent) { if (event.pointerType === 'mouse') hoveredRow.value = null }
function poke(slug: string) { rowPortraits.get(slug)?.play({ state: nextPoke(portrait(member(slug)).slug).state }) }
function launchMember(slug: string) {
  photo.value?.play(slug, { state: 'comet' })
  rowPortraits.get(slug)?.play({ state: 'comet' })
}

/* ---------- 开始组队：滚到组队步骤 ---------- */
const setup = ref<HTMLElement>()
function start() {
  track('squad_start')
  setup.value?.scrollIntoView({ behavior: isReducedMotion() ? 'auto' : 'smooth', block: 'start' })
  setup.value?.focus({ preventScroll: true })
  history.replaceState(history.state, '', '#setup')
}

/* ---------- 复制口令 ---------- */
const copied = ref<string | null>(null)
const manualKickoff = ref(false)
const kickoffSuccess = SQUAD_COPY.copied + '，' + SQUAD_COPY.kickoffNext
let copyPending = false
const blocks = new Map<string, HTMLElement>()
const keepBlock = (key: string) => (el: unknown) => { if (el) blocks.set(key, el as HTMLElement); else blocks.delete(key) }
let timer: ReturnType<typeof setTimeout> | undefined
async function copyText(key: 'kickoff' | 'tryout', fromHead = false) {
  const text = props.squad[key]
  if (!text || copyPending) return
  copyPending = true
  try {
    if (key === 'kickoff') reportClick(props.squad.slug, 'kickoff')
    await navigator.clipboard.writeText(text)
    track('squad_copy', { which: key, ok: true })
    copied.value = key
    manualKickoff.value = false
    // 有人戴墨镜的队：复制组队那一句，全队墨镜再掉一遍；其余照旧是队长眨个眼。
    if (key === 'kickoff' && props.squad.members.some(wearsShades)) photo.value?.drop()
    else if (leader.value) photo.value?.play(leader.value.bot, { state: 'wink' })
    void announce(fromHead && key === 'kickoff' ? kickoffSuccess : SQUAD_COPY.copied)
    clearTimeout(timer)
    timer = setTimeout(() => { copied.value = null }, fromHead && key === 'kickoff' ? 8000 : 1800)
  } catch {
    // 复制不了（权限、旧浏览器）：把这段文字选中，按 ⌘C / Ctrl+C 就能带走。
    track('squad_copy', { which: key, ok: false })
    clearTimeout(timer)
    copied.value = null
    void announce(SQUAD_COPY.copyFailed)
    const block = blocks.get(key)
    if (!block) return
    const disclosure = block.closest('details')
    if (disclosure) {
      manualKickoff.value = true
      disclosure.open = true
    }
    const range = document.createRange()
    range.selectNodeContents(block)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    // 长口令滚到展开栏，留出悬浮导航的高度，首行和手动复制提示都能看见。
    const behavior = isReducedMotion() ? 'auto' : 'smooth'
    if (disclosure) disclosure.scrollIntoView({ behavior, block: 'start' })
    else block.scrollIntoView({ behavior, block: 'nearest' })
  } finally {
    copyPending = false
  }
}

/* ---------- 步骤编号：导入（仅模板队）→ 接线 → 口令 → 试一句或填写资料 ---------- */
const steps = computed(() => {
  const list: ({ kind: 'import' } | { kind: 'setup'; title: string | null; detail: string | null } | { kind: 'kickoff' | 'tryout'; text: string })[] = byPrompt.value ? [] : [{ kind: 'import' }]
  for (const step of props.squad.setup) list.push({ kind: 'setup', ...step })
  if (props.squad.kickoff) list.push({ kind: 'kickoff', text: props.squad.kickoff })
  if (props.squad.tryout && !props.squad.grokSetup?.intake) list.push({ kind: 'tryout', text: props.squad.tryout })
  return list
})

/* ---------- 要知道的事：第一句是要点，单独提出来 ---------- */
const notes = computed(() => props.squad.notes.map((note) => {
  const cut = note.indexOf('。')
  return cut > 0 && cut < note.length - 1 ? { lead: note.slice(0, cut + 1), rest: note.slice(cut + 1) } : { lead: note, rest: '' }
}))

onMounted(() => {
  load()
  window.addEventListener('storage', sync)
})
watch(() => props.squad.slug, () => {
  clearTimeout(timer)
  copied.value = null
  manualKickoff.value = false
  load()
})
onBeforeUnmount(() => {
  window.removeEventListener('storage', sync)
  clearTimeout(timer)
})
</script>

<template>
  <main class="shelf-page squad-detail" data-testid="squad-detail" :data-slug="squad.slug">
    <LiveAnnouncer />
    <a class="bz-btn ghost sm back-link" href="/"><BzIcon name="arrow-left" />返回首页</a>

    <header class="squad-header" data-testid="squad-header">
      <SquadLineup ref="photo" class="squad-stage" data-testid="squad-stage" variant="stage" :squad="squad.slug" :members="squad.members" :formation="squad.formation" />
      <div class="squad-intro">
        <div class="squad-intro-text">
          <p class="squad-tags" data-testid="squad-meta">
            <span class="squad-byline">
              <a v-if="squad.author.page" data-testid="squad-author" class="squad-author has-avatar" :href="squad.author.page"><AuthorAvatar class="byline-avatar" :author="{ key: squad.author.github, name: squad.author.name }" />by {{ squad.author.name }}</a>
              <a v-else-if="squad.author.link" data-track-kind="author" data-testid="squad-author" :href="squad.author.link" target="_blank" rel="noopener noreferrer">by {{ squad.author.name }}<ExternalHint /></a>
              <span v-else data-testid="squad-author">by {{ squad.author.name }}</span>
              <span data-testid="squad-origin"> · {{ squad.origin }}</span>
            </span>
          </p>
          <h1>{{ squad.name }}</h1>
          <p class="squad-tagline" data-testid="squad-tagline">{{ squad.tagline }}</p>
        </div>
        <div v-if="byPrompt" class="squad-prompt-actions">
          <div class="squad-copy-action">
            <button type="button" class="bz-btn primary squad-start" :class="{ copied: copied === 'kickoff' }" data-testid="squad-copy" aria-describedby="squad-copy-hint" @click="copyText('kickoff', true)">
              <BzIcon :name="copied === 'kickoff' ? 'check' : 'copy'" />{{ copied === 'kickoff' ? SQUAD_COPY.copied : SQUAD_COPY.copyKickoff }}
            </button>
            <span id="squad-copy-hint" class="squad-copy-hint" :title="copied === 'kickoff' ? undefined : SQUAD_COPY.harnessHint">
              <template v-if="copied === 'kickoff'">{{ SQUAD_COPY.kickoffNext }}</template>
              <template v-else><BzIcon name="infinity" />{{ SQUAD_COPY.harness }}</template>
            </span>
          </div>
          <a v-if="squad.grokSetup?.intake" class="bz-btn ghost" href="#intake">{{ squad.grokSetup.intake.title }}<BzIcon name="arrow-down" /></a>
        </div>
        <a v-else class="bz-btn primary squad-start" data-testid="squad-start" href="#setup" @click.prevent="start"><BzIcon name="arrow-down" />{{ SQUAD_COPY.start }}</a>
      </div>
    </header>

    <SquadReference v-if="squad.reference" :reference="squad.reference" />

    <!-- 模板成员有详情和导入入口。自建岗位只展示职责和实际配置。 -->
    <section class="squad-section" data-testid="squad-roster" aria-labelledby="squad-roster-title">
      <header class="squad-section-head">
        <h2 id="squad-roster-title">{{ SQUAD_COPY.roster }}</h2>
      </header>
      <ul class="roster">
        <li
          v-for="item in squad.members" :key="item.bot" class="roster-row bz-bot-scope" :class="{ 'is-done': done(item.bot) }" :style="palette(item)"
          data-testid="squad-member" :data-slug="item.bot" :data-lead="String(item.lead)"
          @pointerenter="enterRow($event, item.bot)" @pointerleave="leaveRow"
        >
          <div class="roster-tile bz-tile" aria-hidden="true" @click="poke(item.bot)">
            <BotPortrait :ref="keep(item.bot)" :bot="portrait(item)" :rest="hoveredRow === item.bot ? 'wide' : 'idle'" />
          </div>
          <div class="roster-who">
            <h3 class="roster-name"><a v-if="item.detailUrl" data-testid="member-link" :href="item.detailUrl"><BotName :bot="item" /></a><BotName v-else :bot="item" /></h3>
            <span v-if="title(item)" class="bz-tag" :class="{ solid: item.lead }" data-testid="member-title">{{ title(item) }}</span>
            <span v-if="item.optional" class="bz-tag" data-testid="member-optional">{{ SQUAD_COPY.optional }}</span>
          </div>
          <p class="roster-does" data-testid="member-does">{{ item.does }}</p>
          <span v-if="openbot" class="bz-tag roster-engine" title="常驻建队的示例模型" data-testid="member-engine">{{ item.engine }}</span>
          <BotActions
            v-else-if="!byPrompt" :bot="actionBot(item)" compact from="squad_lineup" :squad="squad.slug" import-testid="member-import" import-class="roster-import" :who="displayName(named(item))" :done="done(item.bot)"
            @launch="launchMember(item.bot)" @opened="markOpened(item.bot)"
          />
        </li>
        <li v-for="item in squad.missing" :key="`missing-${item.name}`" class="roster-row is-missing" data-testid="squad-missing">
          <div class="roster-tile bz-tile" aria-hidden="true"><SquadStill ghost shape="pebble" /></div>
          <div class="roster-who">
            <h3 class="roster-name">{{ item.name }}</h3>
            <span class="bz-tag">{{ SQUAD_COPY.missing }}</span>
          </div>
          <p class="roster-does">{{ item.does }}</p>
        </li>
      </ul>
    </section>

    <!-- 怎么配合：一张图 + 一份同样内容的文字版（窄屏和读屏读文字版）。 -->
    <section v-if="hasFlow" class="squad-section" data-testid="squad-flow" aria-labelledby="squad-flow-title">
      <header class="squad-section-head">
        <h2 id="squad-flow-title">{{ SQUAD_COPY.flow }}</h2>
      </header>
      <SquadFlow :squad="squad" />
    </section>

    <!-- 组队步骤：编号往下走。第一步是把成员逐个导入，带进度；后面是数据里的接线步骤、发给队长的口令、组好以后的第一句。 -->
    <section id="setup" ref="setup" class="squad-section" data-testid="squad-setup" aria-labelledby="squad-setup-title" tabindex="-1">
      <header class="squad-section-head">
        <h2 id="squad-setup-title">{{ SQUAD_COPY.setup }}</h2>
      </header>
      <ol class="setup-steps" :class="{ 'has-worksheets': squad.grokSetup }">
        <li v-for="(step, index) in steps" :key="index" class="setup-step" :class="[`is-${step.kind}`, { 'is-complete': step.kind === 'import' && count.complete }]" :data-step="step.kind">
          <span class="step-no" aria-hidden="true"><BzIcon v-if="step.kind === 'import' && count.complete" name="check" /><template v-else>{{ index + 1 }}</template></span>
          <div v-if="step.kind === 'import'" class="step-body">
            <div class="setup-progress">
              <p class="step-title" data-testid="setup-progress">{{ progressLine }}</p>
              <div class="progress-track" aria-hidden="true">
                <i v-for="item in squad.members" :key="item.bot" class="bz-bot-scope" :class="{ on: done(item.bot), opt: item.optional && !item.lead }" :style="palette(item)" />
              </div>
            </div>
            <ul class="setup-members">
              <li v-for="item in squad.members" :key="item.bot" class="setup-member bz-bot-scope" :class="{ 'is-done': done(item.bot), 'is-opened': opened(item.bot) }" :style="palette(item)" data-testid="setup-member" :data-slug="item.bot">
                <button
                  type="button" class="member-check" data-testid="member-check" :aria-pressed="done(item.bot)"
                  :aria-label="`${displayName(named(item))} ${SQUAD_COPY.importedLabel}`" @click="toggle(item.bot)"
                ><BzIcon name="check" :size="12" /></button>
                <SquadStill :bot="portrait(item)" />
                <span class="setup-member-name"><BotName :bot="item" small /></span>
                <span v-if="item.optional" class="bz-tag" data-testid="setup-optional">{{ SQUAD_COPY.optional }}</span>
                <BotActions :bot="actionBot(item)" compact ghost from="squad_setup" :squad="squad.slug" import-testid="setup-import" :who="displayName(named(item))" @launch="launchMember(item.bot)" @opened="markOpened(item.bot)" />
              </li>
            </ul>
          </div>
          <div v-else-if="step.kind === 'setup'" class="step-body">
            <h3 class="step-title">{{ step.title }}</h3>
            <p class="step-detail">{{ step.detail }}</p>
          </div>
          <!-- 自建岗位的长指令默认收起。两处复制和手动选择都用同一份原文。 -->
          <div v-else class="step-body">
            <div class="squad-message" :data-testid="`squad-${step.kind}`">
              <header>
                <span v-if="byPrompt && step.kind === 'kickoff'" class="message-to"><BzIcon name="send" /><b>{{ SQUAD_COPY.kickoffNext }}</b></span>
                <span v-else-if="leader" class="message-to bz-bot-scope" :style="palette(leader)"><BzIcon name="send" /><SquadStill :bot="portrait(leader)" /><b><BotName :bot="leader" short /></b></span>
                <button type="button" class="bz-btn sm ghost" :class="{ copied: copied === step.kind }" :data-testid="`copy-${step.kind}`" @click="copyText(step.kind)">
                  <BzIcon :name="copied === step.kind ? 'check' : 'copy'" />{{ copied === step.kind ? SQUAD_COPY.copied : SQUAD_COPY.copy }}
                </button>
              </header>
              <details v-if="byPrompt && step.kind === 'kickoff'" class="squad-instructions">
                <summary @click="manualKickoff = false">{{ manualKickoff ? '自动复制失败，请手动复制下方文字' : '查看完整组队提示词' }}</summary>
                <p :ref="keepBlock(step.kind)" class="message-text">{{ step.text }}</p>
              </details>
              <p v-else :ref="keepBlock(step.kind)" class="message-text">{{ step.text }}</p>
            </div>
          </div>
        </li>
        <SquadWorksheets v-if="squad.grokSetup" :key="squad.slug" :sheets="squad.grokSetup" :slug="squad.slug"
          :offset="steps.length" :recipient="squad.members[0].title || squad.members[0].name" :tryout="squad.tryout" />
      </ol>
    </section>

    <!-- 整队的代价：额度、权限并集、导入前准备。档位和权限的含义在 title 和读屏文本里。 -->
    <section class="squad-section" data-testid="squad-cost" aria-labelledby="squad-cost-title">
      <header class="squad-section-head">
        <h2 id="squad-cost-title">{{ SQUAD_COPY.cost }}</h2>
      </header>
      <div class="cost-grid">
        <div class="cost-side">
        <div class="cost-col" data-testid="squad-quota">
          <h3>{{ SQUAD_COPY.quota }}</h3>
          <ul class="cost-list">
            <li v-for="item in squad.quota.perMember" :key="item.bot" class="cost-row" :title="copy.quota[item.quotaCost]">
              <SquadStill :bot="portrait(member(item.bot))" />
              <span class="cost-name"><BotName :bot="member(item.bot)" short /></span>
              <span class="squad-quota" :data-quota="item.quotaCost">
                <span class="squad-quota-bars" aria-hidden="true"><i /><i /><i /></span>{{ item.quotaCost }}
                <span v-if="copy.quota[item.quotaCost]" class="bz-sr-only">：{{ copy.quota[item.quotaCost] }}</span>
              </span>
            </li>
          </ul>
        </div>
        <div class="cost-col" data-testid="squad-permissions">
          <h3>{{ SQUAD_COPY.permissions }}</h3>
          <ul class="cost-list">
            <li v-for="item in squad.permissions" :key="item.permission" class="cost-row" :title="copy.permissions[item.permission]">
              <span class="cost-name">{{ item.permission }}<span v-if="copy.permissions[item.permission]" class="bz-sr-only">：{{ copy.permissions[item.permission] }}</span></span>
              <span class="cost-bots">
                <span v-for="slug in item.bots" :key="slug" :title="displayName(named(member(slug)))"><SquadStill :bot="portrait(member(slug))" /><span class="bz-sr-only">{{ displayName(named(member(slug))) }}</span></span>
              </span>
            </li>
          </ul>
        </div>
        </div>
        <div v-if="squad.prerequisites.length" class="cost-col" data-testid="squad-prereq">
          <h3>{{ openbot ? SQUAD_COPY.prerequisitesOpenbot : byPrompt ? SQUAD_COPY.prerequisitesConversation : SQUAD_COPY.prerequisites }}</h3>
          <ul class="prereq-list">
            <li v-for="entry in squad.prerequisites" :key="entry.bot">
              <p class="prereq-who"><SquadStill :bot="portrait(member(entry.bot))" /><BotName :bot="member(entry.bot)" short /></p>
              <ul><li v-for="(item, index) in entry.items" :key="index">{{ item }}</li></ul>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <section v-if="notes.length" class="squad-section" data-testid="squad-notes" aria-labelledby="squad-notes-title">
      <header class="squad-section-head">
        <h2 id="squad-notes-title">{{ SQUAD_COPY.notes }}</h2>
      </header>
      <ul class="squad-notes">
        <li v-for="(note, index) in notes" :key="index"><strong>{{ note.lead }}</strong>{{ note.rest }}</li>
      </ul>
    </section>
  </main>
</template>
