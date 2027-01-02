<script setup lang="ts">
import { computed, inject } from 'vue'
import { useData } from 'vitepress'

defineProps<{ mobile?: boolean }>()
const { page, theme } = useData()
const close = inject<() => void>('close-screen')
const current = computed(() => page.value.relativePath === 'changelog.md' ? 'page' : undefined)
const version = computed(() => typeof theme.value.changelogVersion === 'string' ? theme.value.changelogVersion : '')
</script>

<template>
  <a href="/changelog" title="更新日志" :aria-label="mobile ? undefined : `更新日志 ${version}`"
     :class="mobile ? 'changelog-menu' : 'changelog-version'"
     :aria-current="current" @click="close?.()">
    <span :class="{ 'bz-sr-only': !mobile }">更新日志</span>
    <span v-if="!mobile" class="bz-tag">{{ version }}</span>
  </a>
</template>
