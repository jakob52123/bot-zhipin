<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId } from 'vue'
import { track } from '../track'
import type { EventProps } from '../../../../functions/_lib/events'
import BzIcon from './BzIcon.vue'
defineOptions({ inheritAttrs: false })
type CopyEvent = 'prompt_copy' | 'skill_copy' | 'squad_copy'
type CopyTracking = { [N in CopyEvent]: { name: N; slug: string; props: EventProps<N> } }[CopyEvent]
const props = defineProps<{ value: string; target?: string; idle?: string; compact?: boolean; track?: CopyTracking }>()
const manual = ref(false)
const dialog = ref<HTMLDialogElement>()
const field = ref<HTMLTextAreaElement>()
const titleId = useId()
const label = ref<'复制'|'已复制'|'未复制'>('复制')
let timer: ReturnType<typeof setTimeout>, version = 0
async function copy() {
  const event = props.track
  const record = (ok: boolean) => { if (event) track(event.name, { ...event.props, ok }, { slug: event.slug }) }
  const id = ++version
  clearTimeout(timer)
  try {
    await navigator.clipboard.writeText(props.value)
    record(true)
    if (id !== version) return
    label.value = '已复制'
  } catch {
    record(false)
    if (id !== version) return
    const node = props.target && document.getElementById(props.target)
    if (node) {
      const range = document.createRange(); range.selectNodeContents(node)
      const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range)
    } else if (!props.target) {
      // 资料表和制表符分隔的跟踪表由输入值拼成，页面上没有可整段选中的正文。
      manual.value = true
      await nextTick()
      if (id !== version) return
      dialog.value?.showModal()
      field.value?.focus()
      field.value?.select()
    }
    label.value = '未复制'
  }
  timer = setTimeout(() => label.value = '复制', 1800)
}
onBeforeUnmount(() => { version++; clearTimeout(timer) })
</script>
<template>
  <button v-bind="$attrs" class="bz-btn copy" type="button" :aria-label="compact ? label : undefined" :class="{copied: label === '已复制', failed: label === '未复制'}" @click="copy">
    <BzIcon :name="label === '复制' ? 'copy' : label === '已复制' ? 'check' : 'x'" /><span role="status">{{ label === '复制' && idle ? idle : label }}</span>
  </button>
  <dialog v-if="manual" ref="dialog" class="prompt-fallback" :aria-labelledby="titleId" @close="manual = false">
    <h2 :id="titleId">没复制成功，请手动复制</h2>
    <textarea ref="field" readonly rows="10" aria-label="要复制的完整内容" :value="value" />
    <button type="button" class="bz-btn" @click="dialog?.close()">关闭</button>
  </dialog>
</template>
