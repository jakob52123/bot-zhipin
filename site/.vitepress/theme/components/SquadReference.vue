<!--
  小队页的「参考片」：左边竖屏视频，右边按秒的台词，点哪句从哪句播。数据是 squad.reference，没有就不渲染。
  点之前不碰视频（preload="none"），有声，播完回到开头。界面只跟视频自己报的状态走：放不出来就退回没在播的样子，再点重试。
-->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import BzIcon from './BzIcon.vue'
import { SQUAD_COPY } from '../../meta.mjs'

interface Line { at: number; time: string; en: string; zh: string }
const props = defineProps<{ reference: { video: string; poster: string; tags: string[]; lines: Line[] } }>()

const video = ref<HTMLVideoElement>()
const playing = ref(false)
const time = ref(0)
const duration = ref(0)
// 还没有元数据时跳不了：先记着，元数据一到就跳。连点几句，最后一句算数。
let pending: number | null = null

// 跳过去以后视频报的时间可能差一点点，提前 0.05 秒就算进了这一句。
const current = computed(() => time.value > 0 ? props.reference.lines.findLastIndex((line) => time.value >= line.at - 0.05) : -1)
const progress = computed(() => duration.value > 0 ? Math.min(time.value / duration.value, 1) : 0)

function sync() {
  const el = video.value
  if (!el) return
  playing.value = !el.paused && !el.ended && !el.error
  time.value = pending ?? el.currentTime
  duration.value = Number.isFinite(el.duration) ? el.duration : 0
}
function seek(at: number) {
  const el = video.value!
  if (el.readyState < HTMLMediaElement.HAVE_METADATA) pending = at
  else el.currentTime = at
  sync()
}
function loaded() {
  const el = video.value
  if (el && pending !== null) {
    el.currentTime = pending
    pending = null
  }
  sync()
}
function failed() {
  // 一点都没取到或不让播：记着的那一句也作废，不留一句亮着
  if (video.value && video.value.readyState < HTMLMediaElement.HAVE_METADATA) pending = null
  sync()
}
// play() 必须留在点击里直接调：苹果的浏览器只认用户点的这一下。
function play() {
  const el = video.value!
  // 上次没放出来：重新取一遍，接着刚才的位置。
  if (el.error) {
    pending ??= el.currentTime
    el.load()
  }
  // 被新的一次点击打断（AbortError）不算失败
  el.play().then(sync, (error: DOMException) => error.name === 'AbortError' ? sync() : failed())
}
function toggle() {
  if (playing.value) video.value!.pause()
  else play()
}
function playFrom(at: number) {
  // 先重新取、再记位置：取的那一下会把位置清零。
  if (video.value!.error) video.value!.load()
  seek(at)
  play()
}
function ended() {
  if (video.value) video.value.currentTime = 0
  sync()
}
function pauseHidden() { if (document.hidden) video.value?.pause() }

onMounted(() => document.addEventListener('visibilitychange', pauseHidden))
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', pauseHidden)
  const el = video.value
  if (!el) return
  el.pause()
  // 没下完的也别再下了
  el.removeAttribute('src')
  el.load()
})
</script>

<template>
  <section class="squad-section" data-testid="squad-reference" aria-labelledby="squad-reference-title">
    <header class="squad-section-head ref-head">
      <h2 id="squad-reference-title">{{ SQUAD_COPY.reference }}</h2>
      <p class="ref-tags"><span v-for="tag in reference.tags" :key="tag" class="bz-tag" data-testid="ref-tag">{{ tag }}</span></p>
    </header>
    <div class="ref-grid">
      <div class="ref-video" :class="{ 'is-playing': playing }" data-testid="ref-video" :data-playing="String(playing)">
        <div class="ref-screen">
          <video
            ref="video" :src="reference.video" :poster="reference.poster" preload="none" playsinline aria-hidden="true"
            @play="sync" @playing="sync" @pause="sync" @timeupdate="sync" @seeking="sync" @seeked="sync" @durationchange="sync"
            @error="failed" @loadedmetadata="loaded" @ended="ended"
          />
          <span class="ref-bar" aria-hidden="true"><i data-testid="ref-progress" :style="{ transform: `scaleX(${progress})` }" /></span>
        </div>
        <!-- 整个画面就是一个按钮：键盘能用，播的时候只把中间那颗圆藏起来 -->
        <button type="button" class="ref-toggle" data-testid="ref-toggle" :aria-label="playing ? SQUAD_COPY.referencePause : SQUAD_COPY.referencePlay" @click="toggle">
          <span class="ref-play"><BzIcon name="play" :size="22" /></span>
        </button>
      </div>
      <ol class="ref-lines">
        <li v-for="(line, index) in reference.lines" :key="line.at">
          <button type="button" class="ref-line" :class="{ on: index === current }" data-testid="ref-line" :aria-current="index === current ? 'true' : undefined" @click="playFrom(line.at)">
            <span class="ref-time">{{ line.time }}</span>
            <span class="ref-words"><span class="ref-en" lang="en">{{ line.en }}</span><span class="ref-zh">{{ line.zh }}</span></span>
          </button>
        </li>
      </ol>
    </div>
  </section>
</template>
