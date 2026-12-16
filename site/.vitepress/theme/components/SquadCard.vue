<!-- 首页的小队卡：左边一张活的合影，右边是名字、介绍和投稿人署名。复制提示词建队时标出接收平台。 -->
<script setup lang="ts">
import { inject, ref, type Ref } from 'vue'
import SquadLineup from './SquadLineup.vue'
import AuthorAvatar from './AuthorAvatar.vue'
import ExternalHint from './ExternalHint.vue'
import { currentAuthorPage } from '../author-context'
import type { PortraitMember } from '../avatar'
import { OPENBOT } from '../../../../scripts/lib/platform.mjs'

interface Member extends PortraitMember { title: string | null; lead: boolean }
defineProps<{ squad: {
  slug: string; name: string; tagline: string; formation: string; detailUrl: string; platform?: string; grokSetup?: object; members: Member[]
  author: { name: string; github?: string | null; link: string | null; page: string | null }
} }>()
// 署名和列表卡一样：作者页里指向本页的只写纯文字。
const authorPagePath = inject<Ref<string> | null>(currentAuthorPage, null)
const photo = ref<InstanceType<typeof SquadLineup>>()
const hovered = ref(false)
function enter(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  hovered.value = true
  photo.value?.wave()
}
function leave(event: PointerEvent) { if (event.pointerType === 'mouse') hovered.value = false }
</script>

<template>
  <article class="squad-card" data-testid="squad-card" :data-slug="squad.slug" @pointerenter="enter" @pointerleave="leave">
    <SquadLineup ref="photo" class="squad-card-photo" variant="card" :squad="squad.slug" :members="squad.members" :formation="squad.formation" :active="hovered" />
    <div class="squad-card-body">
      <p v-if="squad.platform === OPENBOT || squad.grokSetup" class="squad-tags">
        <span class="bz-tag" data-testid="squad-card-platform">{{ squad.platform }}</span>
      </p>
      <h3 class="squad-card-name"><a :href="squad.detailUrl">{{ squad.name }}</a></h3>
      <p class="squad-card-tagline">{{ squad.tagline }}</p>
      <p class="bot-byline squad-card-byline">
        <span v-if="authorPagePath && squad.author.page === authorPagePath" class="bot-author">by {{ squad.author.name }}</span>
        <a v-else-if="squad.author.page" data-testid="author-link" class="bot-author has-avatar" :href="squad.author.page"><AuthorAvatar class="byline-avatar" :author="{ key: squad.author.github, name: squad.author.name }" /><span class="bot-author-name">by {{ squad.author.name }}</span></a>
        <a v-else-if="squad.author.link" data-track-kind="author" data-testid="author-link" class="bot-author" :href="squad.author.link" target="_blank" rel="noopener noreferrer">by {{ squad.author.name }}<ExternalHint /></a>
        <span v-else class="bot-author">by {{ squad.author.name }}</span>
      </p>
    </div>
  </article>
</template>
