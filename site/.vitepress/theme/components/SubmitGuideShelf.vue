<!-- 投稿页首屏底下的那排货架：中间一个虚线空位，正对着上面那条线；两边站着货架上的真 Bot，眼睛都朝空位看。
     Bot 取自首页同一份货架数据（bots.data.mjs），头像用站里的 DefaultAvatar，不另画。只挑没有自定义头像的，颜色、形状尽量不重样。
     纯装饰，整排 aria-hidden；空位的意思由上面的输入框和读屏播报表达。规格见 docs/dev/INTERACTION-SUBMIT.md。 -->
<script lang="ts">
import { BotEngine } from '../vendor/bloub/engine'
import { EXPRESSION_BY_ID } from '../vendor/bloub/expressions'
import { RAYON } from '../vendor/bloub/repere'
import { shapeRadii } from '../face'

// 空位画成一只圆角方块 Bot 的轮廓：和 LiveBot 同一个镜头、同一双眼睛，只描虚线不填色。
const SLOT = new BotEngine(RAYON, 'idle', shapeRadii('squircle'), EXPRESSION_BY_ID.get('attentif')!).sample(0)
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { data as bots } from '../../data/bots.data.mjs'
import { botFace } from '../face'
import DefaultAvatar from './DefaultAvatar.vue'
import BotPortrait from './BotPortrait.vue'

// 读到的包通过了检查：空位换成这只 Bot（有自定义头像用头像，没有就按 slug 生成），跳一下落定，挨着的两只让一让。
defineProps<{ landed?: { slug: string; name: string; nameZh?: string | null; avatar: string | null; wear?: string | null } | null }>()

interface ShelfBot { slug: string; avatar: string | null; wear?: string | null }
const wears = new Map((bots as ShelfBot[]).map((bot) => [bot.slug, bot.wear]))
// 左右各几只、多大：照定稿的错落排。挨着空位的两只落位时让一让；far 的在窄屏上藏掉。
const LEFT = [{ size: 74, far: true }, { size: 104, far: true }, { size: 94, far: false }, { size: 112, far: false }]
const RIGHT = [{ size: 108, far: false }, { size: 70, far: false }, { size: 120, far: true }, { size: 66, far: true }, { size: 110, far: true }]
const VB = 112

// 确定性地挑：按 slug 排好，先要颜色和形状都没出现过的，不够再放宽到只要颜色不重、最后什么都要。
function pick(list: ShelfBot[], count: number): string[] {
  const pool = list.filter((bot) => !bot.avatar).map((bot) => ({ slug: bot.slug, ...botFace(bot.slug) })).sort((a, b) => a.slug.localeCompare(b.slug))
  const out: typeof pool = []
  for (const strict of [2, 1, 0]) {
    for (const bot of pool) {
      if (out.length >= count) break
      if (out.includes(bot)) continue
      if (strict >= 1 && out.some((other) => other.color === bot.color)) continue
      if (strict >= 2 && out.some((other) => other.shape === bot.shape)) continue
      out.push(bot)
    }
  }
  return out.map((bot) => bot.slug)
}

// 从空位往外、左右交替地填：货架很小（比如测试只有三只）时，两边也一样有人，挨着空位的先站满。
const row = computed(() => {
  const slugs = pick(bots as ShelfBot[], LEFT.length + RIGHT.length)
  const near = (side: typeof LEFT) => [...side.keys()].sort((a, b) => side === LEFT ? b - a : a - b)
  const [l, r] = [near(LEFT), near(RIGHT)]
  const order = Array.from({ length: Math.max(l.length, r.length) }, (_, i) => [['left', l[i]], ['right', r[i]]] as const).flat().filter(([, at]) => at !== undefined)
  const taken = { left: new Map<number, string>(), right: new Map<number, string>() }
  order.forEach(([side, at], i) => { if (slugs[i]) taken[side].set(at!, slugs[i]) })
  const place = (side: typeof LEFT, map: Map<number, string>) => side.flatMap((spot, at) => map.has(at) ? [{ ...spot, slug: map.get(at)! }] : [])
  const left = place(LEFT, taken.left), right = place(RIGHT, taken.right)
  return { left: left.map((spot, i) => ({ ...spot, near: i === left.length - 1 })), right: right.map((spot, i) => ({ ...spot, near: i === 0 })) }
})
// 左边的往右看、右边的往左看，视线略微朝下落在空位上。
const LOOK_RIGHT = { yaw: 13, pitch: 10 }, LOOK_LEFT = { yaw: -13, pitch: 10 }
</script>

<template>
  <div class="submit-shelf" aria-hidden="true">
    <div class="submit-shelf-row">
      <div class="submit-shelf-side left">
        <span v-for="spot in row.left" :key="spot.slug" class="submit-shelf-bot" :class="{ far: spot.far, near: spot.near }" :style="{ '--s': `${spot.size}px` }" :data-slug="spot.slug" data-testid="guide-shelf-bot">
          <DefaultAvatar :slug="spot.slug" :size="spot.size" :look="LOOK_RIGHT" :follow="false" :wear="wears.get(spot.slug)" />
        </span>
      </div>
      <span class="submit-shelf-slot" data-testid="guide-slot" :data-slug="landed?.slug">
        <span v-if="landed" class="submit-shelf-landed"><BotPortrait :bot="landed" /></span>
        <svg class="submit-shelf-slot-art" :viewBox="`${-VB} ${-VB} ${VB * 2} ${VB * 2}`" width="124" height="124">
          <path data-part="body" :d="SLOT.bodyPath" />
          <path v-for="(eye, i) in SLOT.eyes" :key="i" data-part="eye" :d="eye.d" :transform="eye.matrix" />
        </svg>
      </span>
      <div class="submit-shelf-side right">
        <span v-for="spot in row.right" :key="spot.slug" class="submit-shelf-bot" :class="{ far: spot.far, near: spot.near }" :style="{ '--s': `${spot.size}px` }" :data-slug="spot.slug" data-testid="guide-shelf-bot">
          <DefaultAvatar :slug="spot.slug" :size="spot.size" :look="LOOK_LEFT" :follow="false" :wear="wears.get(spot.slug)" />
        </span>
      </div>
    </div>
  </div>
</template>
