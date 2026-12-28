<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import DefaultAvatar from './DefaultAvatar.vue'
import { portraitColor, usesImage, type AvatarBot } from '../avatar'
import type { DropGroup } from '../wear-motion'
import { displayName } from '../../../../scripts/lib/bot-name.mjs'
import { useTrialName } from '../name-trial'
import type { StateId } from '../vendor/bloub/states'
import type { Play } from '../live/playback'
const props = defineProps<{ bot: AvatarBot & { name: string; nameZh?: string | null }; rest?: StateId; look?: { yaw: number; pitch: number } | null; drop?: { group: DropGroup; order: number } }>()
const named = useTrialName()
const live = ref<InstanceType<typeof DefaultAvatar>>()
const failed = ref(false)
const image = ref<HTMLImageElement>()
// SSR 图片可能早于 hydration 失败，挂载后补查一次，不能只等 error 事件。
onMounted(() => { if (image.value?.complete && !image.value.naturalWidth) failed.value = true })
watch(() => props.bot.avatar, () => { failed.value = false })
const color = computed(() => portraitColor(failed.value ? { ...props.bot, avatar: null } : props.bot))
defineExpose({ color, play: (detail: Play) => live.value?.play(detail), drop: () => live.value?.drop() })
</script>

<template>
  <img v-if="usesImage(bot) && !failed" ref="image" :src="bot.avatar!" :alt="`${displayName(named(bot))}头像`" width="92" height="92" @error="failed = true">
  <DefaultAvatar v-else ref="live" :slug="bot.slug" :rest="rest" :look="look" :wear="bot.wear" :face="bot.face" :drop="drop" />
</template>
