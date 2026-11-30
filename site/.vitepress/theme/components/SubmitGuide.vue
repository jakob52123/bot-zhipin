<!-- 投稿页首屏（还没有投稿包）：不写说明，一条竖线把四样东西串起来——提示词卡 → 你的 AI → 链接框 → 货架上的空位。
     画法：虚线 = 空着、等你来填；橙色 = 已经走到这儿；一屏只有一个实心按钮（「复制」，复制过或落位后就变描边）。
     状态挂在根上的 data-state：idle 刚进来、copied 复制成功过、landed 读到的包通过了检查、这只 Bot 正落进空位（由 SubmitPage 决定）。
     规格见 docs/dev/INTERACTION-SUBMIT.md §4。 -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { SITE, submitPrompt } from '../../meta.mjs'
import SubmitCopyButton from './SubmitCopyButton.vue'
import SubmitGuideShelf from './SubmitGuideShelf.vue'
type LandedBot = { slug: string; name: string; nameZh?: string | null; avatar: string | null }
// busy：这一轮正在读（引导先留在屏上），别再接新的粘贴；landed：通过检查的这只 Bot；fast：直达链接进来的，落位压短。
const props = defineProps<{ busy?: boolean; landed?: LandedBot | null; fast?: boolean }>()
const emit = defineEmits<{ read: [input: string] }>()

const prompt = submitPrompt()
// 提示词里「带着链接回来」的那个地址加一道虚下划线，和下面空着的链接框是同一种画法；文字本身一字不变。
const back = `${SITE.url}/submit`
const [before, after] = prompt.includes(back) ? [prompt.slice(0, prompt.indexOf(back)), prompt.slice(prompt.indexOf(back) + back.length)] : [prompt, '']
const placeholder = `${SITE.url}/submit#BZB1:…`

const copiedOnce = ref(false)
const state = computed(() => props.landed ? 'landed' : copiedOnce.value ? 'copied' : 'idle')
const tags = ref(false)
const input = ref<HTMLInputElement>()
const value = ref('')

// 只有真的复制成功才往下走；失败时弹手动复制的对话框（共享的 SubmitCopyDialog），线不动。
function copied(ok: boolean) { if (ok) copiedOnce.value = true }
// 每次要读（粘贴、回车、点「粘贴」）都换一张号：还在等剪贴板的旧「粘贴」按钮回来时号对不上，结果直接丢掉，
// 不会打断后来已经开始的读取或落位，也不会把同一个包再读一遍。
let ticket = 0
function send(raw: string) {
  ticket++
  // 交给 read() 的是原文：不 trim、不折行；只用 trim 判断是不是空的。框里只放一行给人看。
  if (!raw.trim()) { input.value?.focus(); return }
  value.value = raw.replace(/\s+/g, ' ').trim()
  emit('read', raw)
}
function enter(event: KeyboardEvent) {
  // 输入法正在选字时的回车是确认候选词，不算提交。
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  if (!props.busy) send(value.value)
}
async function pasteFromClipboard() {
  if (props.busy || props.landed) return
  const mine = ++ticket
  let raw: string
  try { raw = await navigator.clipboard.readText() } catch { raw = '' }
  if (mine !== ticket || props.busy || props.landed) return
  send(raw)
}

// 粘贴即读取：框里、页面空白处都算，一个监听管两处，一次粘贴只读一次。
// 从粘贴事件里取原文（多行投稿包不经过单行输入框，换行不丢）。别的输入框、对话框、站内搜索里的粘贴不管。
const MODAL = 'dialog[open], [aria-modal="true"], .VPNavBar.screen-open'
const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], dialog, [data-testid="search-panel"]'
function onPaste(event: ClipboardEvent) {
  if (props.busy || props.landed || event.defaultPrevented) return
  const target = event.target instanceof Element ? event.target : null
  if (target !== input.value && (document.querySelector(MODAL) || target?.closest(EDITABLE))) return
  event.preventDefault()
  send(event.clipboardData?.getData('text/plain') ?? '')
}

// 复制过以后，人去 AI 那边转了一圈再切回来：光标已经在链接框里，直接粘贴。
// 只在真离开过（窗口失焦或标签页藏起）之后回来才聚焦；初次进入、复制失败、有对话框时都不抢。
let away = false
function leave() { if (copiedOnce.value) away = true }
function come() {
  if (!away || document.visibilityState !== 'visible' || props.busy || props.landed || document.querySelector(MODAL)) return
  away = false
  input.value?.focus({ preventScroll: true })
}
function visibility() { if (document.visibilityState === 'hidden') leave(); else come() }
onMounted(() => {
  document.addEventListener('paste', onPaste)
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('blur', leave)
  window.addEventListener('focus', come)
})
onBeforeUnmount(() => {
  document.removeEventListener('paste', onPaste)
  document.removeEventListener('visibilitychange', visibility)
  window.removeEventListener('blur', leave)
  window.removeEventListener('focus', come)
})
</script>

<template>
  <section data-testid="guide" class="submit-guide" :class="{ fast }" :data-state="state">
    <div class="submit-guide-card">
      <p data-testid="submit-prompt" class="submit-prompt">{{ before }}<span v-if="before !== prompt" class="submit-prompt-back">{{ back }}</span>{{ after }}</p>
      <SubmitCopyButton id="copy-submit-prompt" class="submit-guide-copy" :text="prompt" label="复制" aria-label="复制投稿提示词" spoken="已复制投稿提示词" :primary="state === 'idle'" @copied="copied" />
    </div>

    <div class="submit-wire w1" aria-hidden="true" />
    <!-- 复制过以后三个标签一直亮着，读屏的「展开」跟着是 true；落位时标签收起，跟着回到手动开合 -->
    <button type="button" class="submit-guide-ai" :aria-expanded="tags || state === 'copied'" aria-label="把提示词发给你的 AI：Grok Bot、Codex、Claude Code 都行" @click="tags = !tags">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3c.6 4.8 4.2 8.4 9 9-4.8.6-8.4 4.2-9 9-.6-4.8-4.2-8.4-9-9 4.8-.6 8.4-4.2 9-9Z" /></svg>
      <span class="submit-guide-tags" aria-hidden="true"><span>Grok Bot</span><span>Codex</span><span>Claude Code</span></span>
    </button>
    <div class="submit-wire w2" aria-hidden="true" />

    <div data-testid="paste-box" class="submit-guide-in">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
      <input ref="input" v-model="value" data-testid="paste-input" :readonly="busy || !!landed" type="text" inputmode="url" enterkeyhint="go" :placeholder="placeholder" aria-label="AI 给你的投稿链接或投稿包，粘贴进来就读取" autocomplete="off" autocapitalize="off" spellcheck="false" @keydown.enter="enter">
      <button v-if="!landed" type="button" class="submit-guide-paste" data-testid="paste-clipboard" aria-label="从剪贴板粘贴投稿链接" @click="pasteFromClipboard">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="5" width="12" height="16" rx="2.5" /><path d="M9.5 5v-.5A1.5 1.5 0 0 1 11 3h2a1.5 1.5 0 0 1 1.5 1.5V5" /></svg>粘贴
      </button>
      <svg v-else class="submit-guide-ok" data-testid="paste-ok" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
    </div>
    <div class="submit-wire w3" aria-hidden="true" />

    <SubmitGuideShelf :landed="landed" />

    <footer class="submit-guide-foot">
      <a data-testid="contributing-link" :href="`${SITE.repo}/blob/${SITE.branch}/CONTRIBUTING.md`" target="_blank" rel="noopener noreferrer" aria-label="熟悉 git 的话，也可以照 CONTRIBUTING.md 自己提 PR（合并请求）（在新标签页打开）">
        <!-- 新标签页的意思已经写在 aria-label 里，这里只画箭头。图标画成一条 path：五个以上带属性的元素连在一起时，Vue 会把它们预编译成一段静态 HTML，这一段在投稿页运行时会整段丢掉。 -->
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.8 6a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0M3.8 18a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0M15.8 18a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0M6 8.2v7.6M18 15.8V10a3 3 0 0 0-3-3h-2.5M14.5 4.5l-2.5 2.5 2.5 2.5" /></svg>
        <span>CONTRIBUTING.md</span><span class="external-icon" aria-hidden="true">↗</span>
      </a>
    </footer>
  </section>
</template>
