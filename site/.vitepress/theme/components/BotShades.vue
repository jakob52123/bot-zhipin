<!-- 一副墨镜，画在 Bot 的 SVG 里（坐标就是头像画布）。位置由 theme/wear.ts 照两只眼睛算。 -->
<script setup lang="ts">
import { GLINTS, LENS, type ShadePose } from '../wear'

withDefaults(defineProps<{
  pose: ShadePose
  /** 身体的透明度：变身时跟着身体一起淡 */
  fade?: number
}>(), { fade: 1 })
</script>

<template>
  <g data-part="shades" class="bz-shades" data-phase="worn" :opacity="pose.alpha * fade">
    <g class="shade-slide">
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
