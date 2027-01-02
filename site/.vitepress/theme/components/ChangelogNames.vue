<script setup lang="ts">
import { computed, ref } from 'vue'
import { TRIAL_NAMES } from '../../../../scripts/lib/name-trial.mjs'
import { avatarColor } from '../avatar'
import { botPalette } from '../color'
import BzIcon from './BzIcon.vue'
import DefaultAvatar from './DefaultAvatar.vue'

// 只在这张图里对照名字，不读写货架的灰度分组。
const first = ['decoder', 'ai-claim-checker', 'project-manager']
const slugs = [...new Set([...first, ...Object.keys(TRIAL_NAMES)])].filter(slug => Object.hasOwn(TRIAL_NAMES, slug))
const offset = ref(0)
const original = ref(false)
const group = computed(() => first.map((_, index) => {
  const slug = slugs[(offset.value + index) % slugs.length]
  const { name, old } = TRIAL_NAMES[slug as keyof typeof TRIAL_NAMES]
  return { slug, label: original.value ? old : name, other: original.value ? name : old, palette: botPalette(avatarColor(slug)) }
}))

function nextGroup() {
  offset.value = (offset.value + first.length) % slugs.length
}
function toggle(slug: string) {
  original.value = !original.value
  queueMicrotask(() => document.querySelector<HTMLButtonElement>(`[data-testid="changelog-name"][data-slug="${slug}"]`)?.focus({ preventScroll: true }))
}
</script>

<template>
  <div v-if="slugs.length >= first.length" class="gallery" :class="{ original }" data-testid="changelog-names">
    <div class="sparkles" aria-hidden="true"><span>✦</span><span>✦</span><span>✦</span><span>✦</span></div>
    <div class="names">
      <button
        v-for="(bot, index) in group" :key="bot.slug" type="button" class="bot bz-bot-scope"
        :style="[bot.palette, { '--delay': `${index * 55}ms` }]" :data-slug="bot.slug" data-testid="changelog-name"
        :aria-label="`${bot.label}，切换到${original ? '新名' : '原名'}`" :title="bot.other"
        @click="toggle(bot.slug)"
      >
        <span class="balloon">{{ bot.label }}</span>
        <span class="drawing"><DefaultAvatar :key="bot.label" :slug="bot.slug" /></span>
      </button>
    </div>
    <span class="bz-sr-only" role="status" aria-atomic="true">{{ original ? '原名' : '新名' }}：{{ group.map(bot => bot.label).join('、') }}</span>
    <div class="tools">
      <button type="button" class="bz-btn ghost" @click="original = !original">
        <BzIcon name="swap" class="swap" />{{ original ? '看新名' : '看原名' }}
      </button>
      <button type="button" class="bz-btn ghost" @click="nextGroup"><BzIcon name="shuffle" />换一组</button>
    </div>
  </div>
</template>

<style scoped>
.gallery {
  --art: color-mix(in srgb, var(--bz-surface-soft) 98.5%, var(--bz-ink));
  --glow: .13;
  --shadow: .24;
  container-type: inline-size;
  position: relative; isolation: isolate; overflow: hidden;
  color: var(--bz-ink); background: var(--art); border-radius: var(--bz-r-panel);
  box-shadow: inset 0 0 0 1px var(--bz-hairline), inset 0 1px 0 var(--bz-hairline);
}
.dark .gallery {
  --art: color-mix(in srgb, var(--bz-surface-soft) 60%, var(--bz-page));
  --glow: .25;
  --shadow: .33;
}
.gallery::before {
  content: ''; position: absolute; z-index: -2; inset: 0; pointer-events: none;
  background: radial-gradient(circle, var(--bz-border-strong) .8px, transparent 1px) center / 16px 16px;
  mask-image: linear-gradient(to bottom, #000a, black 45%, #0006 76%, transparent 93%);
}
.sparkles { position: absolute; inset: 0 0 20%; z-index: -1; color: var(--bz-text-2); opacity: .65; pointer-events: none; }
.sparkles span { position: absolute; line-height: 1; }
.sparkles span:nth-child(1) { left: 6%; top: 50%; }
.sparkles span:nth-child(2) { left: 34%; top: 76%; }
.sparkles span:nth-child(3) { right: 33%; top: 23%; }
.sparkles span:nth-child(4) { right: 5%; top: 64%; }
.names {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); padding: 0 5%; min-height: 188px;
  isolation: isolate; --size: 100px;
}
.bot {
  --tilt: 0deg; --rise: -4px; --slant: -2deg; --width: var(--size);
  position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: var(--bz-sp-3); min-width: 0; padding: 0; color: inherit; cursor: pointer;
  border-radius: var(--bz-r-panel); -webkit-tap-highlight-color: transparent;
}
.bot:first-child { --tilt: -7deg; --width: calc(var(--size) - 12px); --rise: 8px; --slant: -5deg; }
.bot:last-child { --tilt: 7deg; --width: calc(var(--size) - 8px); --rise: 4px; --slant: 5deg; }
.bot::before, .bot::after {
  content: ''; position: absolute; z-index: -1; pointer-events: none;
  background: radial-gradient(closest-side, var(--bz-bot-color), transparent 93%);
}
.bot::before { top: 0; width: 168%; height: 135%; opacity: var(--glow); }
.bot::after { bottom: 4%; width: 50%; height: 15px; opacity: var(--shadow); filter: blur(4px); }
.bot:is(:hover, :focus-visible)::before { opacity: calc(var(--glow) + .11); }
.bot:focus-visible { outline-offset: -5px; }
.balloon {
  position: relative; z-index: 2; min-width: 64px; max-width: calc(100% - 6px); padding: 7px 12px;
  font: 600 var(--bz-fs-btn)/1.25 var(--bz-font-display); letter-spacing: -.005em; text-align: center; text-wrap: balance;
  transform: translateY(var(--rise)) rotate(var(--slant)); border-radius: var(--bz-r-card); background: var(--bz-paper);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--bz-bot-color) 54%, var(--art)),
    0 3px 0 color-mix(in srgb, var(--bz-bot-color) 44%, var(--art));
}
.balloon::before {
  content: ''; position: absolute; bottom: -4px; left: calc(50% - 5px); width: 10px; height: 10px;
  background: var(--bz-paper); transform: rotate(45deg); border-radius: 0 0 2px 0;
  box-shadow: 2px 2px 0 color-mix(in srgb, var(--bz-bot-color) 48%, var(--art));
}
.drawing { flex: none; width: min(var(--width), 83%); aspect-ratio: 1; transform: translateY(var(--rise)) rotate(var(--tilt)); pointer-events: none; }
.drawing :deep(.bz-live) { display: block; width: 100%; height: 100%; transform-origin: 50% 96%; }
.original .drawing { --tilt: 0deg; }
.original .balloon { font-size: var(--bz-fs-sm); padding-inline: 8px; }
.original .swap { transform: scaleX(-1); }
.tools { position: relative; display: flex; justify-content: center; align-items: center; gap: 12px; padding: 4px 8px 12px; }
.tools::after { content: ''; width: 1px; height: 12px; background: var(--bz-border-strong); order: 2; }
.tools .bz-btn { padding-inline: 12px; font-size: var(--bz-fs-sm); font-weight: 550; }
.tools .bz-btn:last-child { order: 3; }

@media (prefers-reduced-motion: no-preference) {
  .bot::before { transition: opacity var(--bz-dur-slow); }
  .balloon, .drawing { transition: transform var(--bz-dur-slow) var(--bz-ease-spring); }
  .drawing :deep(.bz-live) { animation: bz-bounce .5s ease-out var(--delay) both; }
  .bot:is(:hover, :focus-visible) .drawing { transform: translateY(calc(var(--rise) - 3px)) rotate(0deg) scale(1.08); }
  .bot:is(:hover, :focus-visible) .balloon { transform: translateY(calc(var(--rise) - 6px)) rotate(0deg); }
  .bot:active .drawing { transform: translateY(5px) scale(1.05, .89); }
}
@container (min-width: 650px) {
  .names { min-height: 212px; --size: 112px; }
  .balloon { font-size: var(--bz-fs-title); padding: 8px 14px; }
  .tools { padding-bottom: 16px; }
}
@container (max-width: 530px) {
  .names { min-height: 178px; --size: 92px; }
}
@container (max-width: 460px) {
  .names { padding-inline: 2%; min-height: 156px; --size: 88px; }
  .balloon { font-size: var(--bz-fs-sm); padding: 6px 8px; }
  .tools { padding-block: 8px; }
}
@container (max-width: 390px) {
  .names { padding-inline: 4px; min-height: 140px; --size: 76px; }
  .bot:first-child { --rise: 4px; }
  .balloon, .original .balloon { font-size: var(--bz-fs-xs); padding: 6px 5px; min-width: 54px; }
  .sparkles { opacity: .38; }
  .tools { gap: 8px; padding-block: 4px 8px; }
  .tools .bz-btn { height: 40px; padding-inline: 8px; }
}
</style>
