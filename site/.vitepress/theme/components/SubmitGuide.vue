<!-- 投稿页首屏（还没有投稿包）：不写说明，一条竖线把四样东西串起来——提示词卡 → 你的 AI → 链接框 → 货架上的空位。
     画法：虚线 = 空着、等你来填；橙色 = 已经走到这儿；一屏只有一个实心按钮（「复制」，复制过就变描边）。
     状态挂在根上的 data-state：idle 刚进来、copied 复制成功过。规格见 docs/dev/INTERACTION-SUBMIT.md §4。 -->
<script setup lang="ts">
import { ref } from 'vue'
import { SITE, submitPrompt } from '../../meta.mjs'
import SubmitCopyButton from './SubmitCopyButton.vue'
import SubmitGuideShelf from './SubmitGuideShelf.vue'
const emit = defineEmits<{ read: [input: string] }>()

const prompt = submitPrompt()
// 提示词里「带着链接回来」的那个地址加一道虚下划线，和下面空着的链接框是同一种画法；文字本身一字不变。
const back = `${SITE.url}/submit`
const [before, after] = prompt.includes(back) ? [prompt.slice(0, prompt.indexOf(back)), prompt.slice(prompt.indexOf(back) + back.length)] : [prompt, '']
const placeholder = `${SITE.url}/submit#BZB1:…`

const state = ref<'idle' | 'copied'>('idle')
const tags = ref(false)
const input = ref<HTMLInputElement>()
const value = ref('')

// 只有真的复制成功才往下走；失败时弹手动复制的对话框（共享的 SubmitCopyDialog），线不动。
function copied(ok: boolean) { if (ok) state.value = 'copied' }
function send(raw: string) {
  // 交给 read() 的是原文：不 trim、不折行；只用 trim 判断是不是空的。
  if (raw.trim()) emit('read', raw)
  else input.value?.focus()
}
function enter(event: KeyboardEvent) {
  // 输入法正在选字时的回车是确认候选词，不算提交。
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  send(value.value)
}
async function pasteFromClipboard() {
  try { send(await navigator.clipboard.readText()) }
  catch { input.value?.focus() }
}
</script>

<template>
  <section data-testid="guide" class="submit-guide" :data-state="state">
    <div class="submit-guide-card">
      <p data-testid="submit-prompt" class="submit-prompt">{{ before }}<span v-if="before !== prompt" class="submit-prompt-back">{{ back }}</span>{{ after }}</p>
      <SubmitCopyButton id="copy-submit-prompt" class="submit-guide-copy" :text="prompt" label="复制" aria-label="复制投稿提示词" spoken="已复制投稿提示词" :primary="state === 'idle'" @copied="copied" />
    </div>

    <div class="submit-wire w1" aria-hidden="true" />
    <button type="button" class="submit-guide-ai" :aria-expanded="tags" aria-label="把提示词发给你的 AI：Grok Bot、Codex、Claude Code 都行" @click="tags = !tags">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3c.6 4.8 4.2 8.4 9 9-4.8.6-8.4 4.2-9 9-.6-4.8-4.2-8.4-9-9 4.8-.6 8.4-4.2 9-9Z" /></svg>
      <span class="submit-guide-tags" aria-hidden="true"><span>Grok Bot</span><span>Codex</span><span>Claude Code</span></span>
    </button>
    <div class="submit-wire w2" aria-hidden="true" />

    <div data-testid="paste-box" class="submit-guide-in">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
      <input ref="input" v-model="value" data-testid="paste-input" type="text" inputmode="url" enterkeyhint="go" :placeholder="placeholder" aria-label="AI 给你的投稿链接或投稿包，粘贴进来就读取" autocomplete="off" autocapitalize="off" spellcheck="false" @keydown.enter="enter">
      <button type="button" class="submit-guide-paste" data-testid="paste-clipboard" aria-label="从剪贴板粘贴投稿链接" @click="pasteFromClipboard">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="5" width="12" height="16" rx="2.5" /><path d="M9.5 5v-.5A1.5 1.5 0 0 1 11 3h2a1.5 1.5 0 0 1 1.5 1.5V5" /></svg>粘贴
      </button>
    </div>
    <div class="submit-wire w3" aria-hidden="true" />

    <SubmitGuideShelf />

    <footer class="submit-guide-foot">
      <a data-testid="contributing-link" :href="`${SITE.repo}/blob/${SITE.branch}/CONTRIBUTING.md`" target="_blank" rel="noopener noreferrer" aria-label="熟悉 git 的话，也可以照 CONTRIBUTING.md 自己提 PR（合并请求）（在新标签页打开）">
        <!-- 新标签页的意思已经写在 aria-label 里，这里只画箭头。图标画成一条 path：五个以上带属性的元素连在一起时，Vue 会把它们预编译成一段静态 HTML，这一段在投稿页运行时会整段丢掉。 -->
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.8 6a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0M3.8 18a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0M15.8 18a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0M6 8.2v7.6M18 15.8V10a3 3 0 0 0-3-3h-2.5M14.5 4.5l-2.5 2.5 2.5 2.5" /></svg>
        <span>CONTRIBUTING.md</span><span class="external-icon" aria-hidden="true">↗</span>
      </a>
    </footer>
  </section>
</template>
