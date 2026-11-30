<!-- 一副墨镜，画在 Bot 的 SVG 里（坐标就是头像画布）。位置由 theme/wear.ts 照两只眼睛算；静态头像不传 y，就是戴好的样子。 -->
<script setup lang="ts">
import { computed } from 'vue'
import { GLINTS, LENS, type ShadePose } from '../wear'
import { DROP_FROM, type ShadesPhase } from '../wear-motion'

const props = withDefaults(defineProps<{
  pose: ShadePose
  /** 身体的透明度：变身时跟着身体一起淡 */
  fade?: number
  /** 离眼睛多高：0 戴好，正数往下滑，负数在头顶上 */
  y?: number
  phase?: ShadesPhase
  peek?: boolean
  shine?: boolean
}>(), { fade: 1, y: 0, phase: 'worn' })
defineEmits<{ shone: [] }>()
// 沿着脸的上下方向滑（脸歪着就斜着滑）。
const slide = computed(() => {
  const rad = props.pose.tilt * Math.PI / 180
  return props.y ? `translate(${(-props.y * Math.sin(rad)).toFixed(2)} ${(props.y * Math.cos(rad)).toFixed(2)})` : undefined
})
// 刚从头顶外面下来的那一小段淡入，不会凭空冒出来。
const enter = computed(() => props.y < 0 ? Math.min(1, (props.y - DROP_FROM) / 60) : 1)
</script>

<template>
  <g data-part="shades" class="bz-shades" :class="{ shine }" :data-phase="phase" :data-peek="peek ? 'true' : undefined" :opacity="pose.alpha * fade" @animationend="$emit('shone')">
    <g class="shade-slide" :transform="slide" :opacity="enter">
      <g :transform="pose.zoom">
        <path class="shade-bridge" :d="pose.bridge" />
        <g v-for="(lens, i) in pose.lenses" :key="i" :transform="lens">
          <path data-part="lens" class="shade-lens" :d="LENS" />
          <!-- 左边那片是镜像的，反光再翻回来，两片同一个方向 -->
          <g :transform="i === 0 ? 'scale(-1 1)' : undefined"><path v-for="d in GLINTS" :key="d" class="shade-glint" :d="d" /></g>
        </g>
      </g>
    </g>
  </g>
</template>
