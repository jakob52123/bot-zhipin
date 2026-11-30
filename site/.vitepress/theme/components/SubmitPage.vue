<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, provide, reactive, watch } from 'vue'
import { useSubmit, type ReadVia } from '../submit/use-submit'
import { useSubmitCopy, submitCopyKey } from '../submit/copy'
import { avatarColor } from '../avatar'
import { botPalette } from '../color'
import '../submit/submit.css'
import LiveAnnouncer from './LiveAnnouncer.vue'
import SubmitGuide from './SubmitGuide.vue'
import SubmitBundle from './SubmitBundle.vue'
import SubmitPreview from './SubmitPreview.vue'
import SubmitLogin from './SubmitLogin.vue'
import SubmitAuthorization from './SubmitAuthorization.vue'
import SubmitResult from './SubmitResult.vue'
import SubmitCopyButton from './SubmitCopyButton.vue'
import SubmitCopyDialog from './SubmitCopyDialog.vue'
import SubmitIcon from './SubmitIcon.vue'
// ---- 落位：读到链接后，引导先留在屏上，让这只 Bot 落进货架空位，再交给原来的检查与预览 ----
// 业务照常走 read()（解码、校验、清 hash、存草稿都不变）；这里只决定「这一刻显示哪一屏」。
// pending：本页刚开始读，引导先别卸载；landed：真的通过了检查，正在放落位；空：照原样显示。
// 只有新读取（页面粘贴 / 直达链接）才落位；恢复草稿、登录回跳、已有结果都直接进原流程。
// 直达链接：页面本身挂载就要约 0.5 秒，原有约定是 1 秒内看到「检查通过」，落位只给 0.12 秒（实测 0.38 秒在负载下会超时）
const LANDING_MS: Record<'paste' | 'link', number> = { paste: 1500, link: 120 }
const landing = reactive({ stage: '' as '' | 'pending' | 'landed', via: 'paste' as 'paste' | 'link' })
let landingTimer: ReturnType<typeof setTimeout> | undefined
function stopLanding() { clearTimeout(landingTimer); landing.stage = '' }
// 从 GitHub 登录回来（地址带 ?login=）：原流程要把焦点交给授权勾选框，这次读取不落位、直接进原界面。
// 要在 setup 时就记下：useSubmit 挂载时会先把这个参数从地址里删掉，再开始读。
let loginReturn = typeof location !== 'undefined' && new URLSearchParams(location.search).has('login')
function onRead(via: ReadVia) {
  clearTimeout(landingTimer)
  const skip = via === 'resume' || loginReturn
  loginReturn = false
  if (skip) { landing.stage = ''; return }
  landing.stage = 'pending'; landing.via = via
}
const { s, preview, update, taken, valid, blockers, countdown, errorCopy, slugCopy, pageLink, read, reset, login, logout, submit, focus, dismissInapp, retryError } = useSubmit({ onRead })
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
// 同步监听：状态一变就决定显示哪屏，原来的「出错聚焦」在 nextTick 之后找元素时，错误界面已经挂上了。
watch(() => [s.phase, valid.value, !!preview.value, taken.value, s.loadingVisible] as const, ([phase, ok, hasPreview, isTaken, slow]) => {
  if (!landing.stage) return
  // 出错、名字被占、校验后来又不通过、回到引导、解码慢到要显示「正在读取」：立刻交还原界面，取消落位
  if (phase === 'guide' || phase === 'bundle-error' || phase === 'invalid' || isTaken || slow || (phase === 'valid' && !ok)) { stopLanding(); return }
  if (landing.stage === 'pending' && phase === 'valid' && ok && hasPreview) {
    landing.stage = 'landed'
    landingTimer = setTimeout(handOver, reduced() ? 0 : LANDING_MS[landing.via])
  }
}, { flush: 'sync' })
function handOver() {
  landing.stage = ''
  // 引导卸载时键盘焦点跟着丢了：交给页标题（原来就是这页的焦点落点）；焦点还在别处就不动
  void nextTick(() => { if (!document.activeElement || document.activeElement === document.body) document.querySelector<HTMLElement>('#submit-title')?.focus({ preventScroll: true }) })
}
onBeforeUnmount(() => clearTimeout(landingTimer))
const showGuide = computed(() => s.phase === 'guide' || !!landing.stage)
const landedBot = computed(() => landing.stage === 'landed' && preview.value ? preview.value.summary : null)
provide(submitCopyKey, useSubmitCopy())
// 界面是中性的，颜色只来自 Bot：把这只 Bot 的颜色（取法和列表卡一样）交给预览面板和结果面板，垫一团柔光。只用于装饰。
const palette = computed(() => preview.value ? botPalette(preview.value.summary.avatar ? '#8a8a93' : avatarColor(preview.value.summary.slug)) : undefined)
</script>
<template>
  <main class="shelf-page submit-page" :class="{ 'submit-page-guide': showGuide }" data-testid="submit-page">
    <LiveAnnouncer />
    <div v-if="s.inapp" data-testid="inapp-warning" class="submit-notice submit-inapp"><p>你现在是在 {{ s.inapp }} 里打开的。GitHub 登录在这里可能不顺，建议点右上角「…」，选「在浏览器打开」。</p><div class="submit-button-row"><SubmitCopyButton id="inapp-copy-link" :text="pageLink" label="复制本页链接" /><button type="button" class="bz-btn" data-testid="inapp-dismiss" @click="dismissInapp"><SubmitIcon name="arrow-right" />仍然在这里继续</button></div></div>
    <!-- 首屏不写说明，副标题只在后面几屏出现 -->
    <header class="submit-intro"><h1 id="submit-title" class="bz-h1" tabindex="-1">把你的 Bot 挂上货架</h1><p v-if="!showGuide">不用会 git。让你的 AI 把东西都准备好，你只要看一眼预览、登录、点提交。</p></header>
    <SubmitGuide v-if="showGuide" :busy="!!landing.stage" :landed="landedBot" :fast="landing.via === 'link'" @read="read" />
    <div v-else class="submit-grid" :style="palette">
      <SubmitBundle v-if="!s.result" :s="s" :name="preview?.summary.name || s.slug" :taken="taken" :update="update" :existing="!!s.context?.index.some(bot => bot.slug === s.slug)" :slug-copy="slugCopy" @reset="reset" />
      <SubmitResult v-else :s="s" @another="reset(false)" />
      <SubmitPreview v-if="preview" :preview="preview" :copy="s.context?.copy" :update="update" />
      <template v-if="preview && !s.result">
        <SubmitLogin :s="s" @login="login" @logout="logout" />
        <SubmitAuthorization :s="s" :update="update" :blockers="blockers" :error-copy="errorCopy" :countdown="countdown" :page-link="pageLink" @submit="submit" @focus="focus" @retry="retryError" />
      </template>
    </div>
    <SubmitCopyDialog />
  </main>
</template>
