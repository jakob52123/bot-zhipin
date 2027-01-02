<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { changeKinds, releases, versionOf, type ChangeKind } from '../../changelog'
import { data as bots } from '../../data/bots.data.mjs'
import { data as squads } from '../../data/squads.data.mjs'
import { displayName } from '../../../../scripts/lib/bot-name.mjs'
import { memberPortrait, type PortraitMember } from '../avatar'
import BotStill from './BotStill.vue'
import BzIcon from './BzIcon.vue'
import ChangelogNames from './ChangelogNames.vue'

type ShelfBot = { detailUrl: string; name: string; nameZh?: string | null }
type ShelfSquad = { slug: string; detailUrl: string; name: string; members: PortraitMember[] }

// 历史文字不随货架改名；条目下架后不再展示旧链接和阵容。
const timeline = [...releases].sort((a, b) => b.date.localeCompare(a.date))
const entries = timeline.map(release => {
  const squad = release.target ? (squads as ShelfSquad[]).find(item => item.detailUrl === release.target) : undefined
  const target = squad || (release.target ? (bots as ShelfBot[]).find(item => item.detailUrl === release.target) : undefined)
  return {
    ...release,
    latest: release === timeline[0],
    link: target && { url: target.detailUrl, label: displayName(target) },
    portraits: squad?.members.map(member => memberPortrait(member, squad.slug)),
  }
})
const selected = ref<'全部' | ChangeKind>('全部')
const filters = ['全部', ...changeKinds.filter(kind => entries.some(entry => entry.kind === kind))] as const
const visible = computed(() => entries.filter(entry => selected.value === '全部' || entry.kind === selected.value))
const opened = reactive(Object.fromEntries(entries.map(entry => [entry.date, entry.latest || !!entry.expanded])))
watch(selected, kind => {
  for (const entry of entries) opened[entry.date] = kind !== '全部' || entry.latest || !!entry.expanded
})
function onToggle(date: string, event: Event) {
  opened[date] = (event.target as HTMLDetailsElement).open
}
</script>

<template>
  <main class="shelf-page changelog">
    <div class="mast">
      <h1>更新日志</h1>
      <div class="bz-seg free filters" role="group" aria-label="按更新类型筛选">
        <button v-for="kind in filters" :key="kind" type="button" :aria-pressed="selected === kind" @click="selected = kind">{{ kind }}</button>
      </div>
      <span class="bz-sr-only" role="status">{{ selected }}，{{ visible.length }} 个版本</span>
    </div>

    <!-- 筛选时重置原生展开状态；不依赖脚本也能读到每次更新。 -->
    <div :key="selected" class="timeline">
      <article v-for="entry in visible" :key="entry.date" class="release" :class="{ latest: entry.latest }" :data-kind="entry.kind">
        <details :open="opened[entry.date]" @toggle="onToggle(entry.date, $event)">
          <summary>
            <h2>
              <span class="meta">
                <span class="version">{{ versionOf(entry.date) }}<span v-if="entry.latest" class="bz-tag current">最新</span></span>
                <time :datetime="entry.date">{{ entry.date.replaceAll('-', '.') }}</time>
              </span>
              <span class="node" aria-hidden="true"></span>
              <span class="heading">
                <span class="headline" :class="entry.latest ? 'bz-h2' : 'bz-h3'">{{ entry.title }}</span>
                <span class="bz-tag kind">{{ entry.kind }}</span>
                <span v-if="entry.portraits" class="team" aria-hidden="true">
                  <BotStill v-for="bot in entry.portraits" :key="bot.slug" :bot="bot" ring />
                </span>
              </span>
              <span class="arrow"><BzIcon name="chevron-down" :size="18" /></span>
            </h2>
          </summary>
          <div class="notes">
            <p v-if="typeof entry.text === 'string'">{{ entry.text }}</p>
            <dl v-else>
              <div v-for="[label, description] in entry.text" :key="label">
                <dt>{{ label }}</dt><dd>{{ description }}</dd>
              </div>
            </dl>
            <ChangelogNames v-if="entry.demo === 'names'" class="demo" />
            <a v-if="entry.link" class="related" :href="entry.link.url">{{ entry.link.label }}<BzIcon name="arrow-up-right" /></a>
          </div>
        </details>
      </article>
    </div>
  </main>
</template>

<style scoped>
.changelog { max-width: 1024px; padding: var(--bz-sp-8) var(--bz-gutter); }
.mast { display: flex; align-items: center; justify-content: space-between; gap: var(--bz-sp-5); margin-bottom: var(--bz-sp-8); }
.mast h1 { font: 700 min(64px, var(--bz-fs-display))/1.1 var(--bz-font-display); letter-spacing: -.036em; }
.filters { max-width: 100%; }
.filters > button { padding: 0 var(--bz-sp-4); font-weight: 500; }
.filters > button[aria-pressed=true] { font-weight: 650; }
.filters > button:focus-visible { outline-offset: -2px; }

/* 日期列、时间线、标题和正文共用一套列宽。 */
.timeline { --date: 144px; --rail: 48px; --gap: 16px; --indent: calc(var(--date) + var(--rail) + var(--gap)); --space: 64px; }
.release { position: relative; }
.release:not(:last-child) { padding-bottom: var(--space); }
.release:not(:last-child)::before {
  content: ''; position: absolute; top: 25px; bottom: -7px; left: calc(var(--date) + var(--rail) / 2);
  width: 1px; background: var(--bz-border-strong); pointer-events: none;
}
.release.latest::before { top: 31px; }
.release:not(:last-child)::after { content: ''; position: absolute; left: var(--indent); right: 0; bottom: calc(var(--space) / 2); height: 1px; background: var(--bz-hairline); }
summary { display: block; cursor: pointer; list-style: none; border-radius: var(--bz-r-control); }
summary:focus-visible { outline: 2px solid var(--bz-ink); outline-offset: 2px; }
summary::-webkit-details-marker { display: none; }
summary h2 {
  position: relative; display: grid; grid-template-columns: var(--date) calc(var(--rail) + var(--gap)) minmax(0,1fr) 32px;
  align-items: start; min-height: 44px; font: inherit;
}
.meta { display: flex; flex-direction: column; align-items: start; gap: 4px; white-space: nowrap; }
.version { display: flex; align-items: center; height: 32px; gap: 8px; font: 600 var(--bz-fs-title)/1.35 var(--vp-font-family-mono); letter-spacing: -.04em; }
.current { background: var(--bz-surface-3); color: var(--bz-ink); padding-inline: 6px; }
time { color: var(--bz-text-3); font-size: var(--bz-fs-sm); letter-spacing: .02em; font-variant-numeric: tabular-nums; }
.node { display: grid; place-items: center; width: var(--rail); height: 32px; }
.node::after { content: ''; width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid var(--bz-text-3); background-color: var(--bz-page); }
:is(details[open], summary:hover) .node::after { background: var(--bz-ink); border-color: var(--bz-ink); }
.latest .node::after {
  --dot: var(--bz-source-author); width: 10px; height: 10px; border: none; background: var(--dot);
  box-shadow: 0 0 0 5px var(--bz-page), 0 0 0 6px color-mix(in srgb, var(--dot) 40%, transparent), 0 0 18px color-mix(in srgb, var(--dot) 60%, transparent);
}
.heading { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; min-height: 32px; }
.headline { min-width: 0; letter-spacing: -.02em; text-wrap: pretty; }
.kind { border: 1px solid var(--bz-border-strong); background: none; font-weight: 500; padding-inline: 6px; }
.arrow { width: 32px; height: 32px; display: grid; place-items: center; color: var(--bz-text-3); border-radius: var(--bz-r-control); }
summary:is(:hover,:focus-visible) .arrow { color: var(--bz-ink); background: var(--bz-surface-3); }
details[open] .arrow svg { transform: rotate(180deg); }
.team { display: flex; margin-left: auto; margin-right: var(--bz-sp-4); }
.team > * { width: 28px; height: 28px; flex: none; }
.team > * + * { margin-left: -6px; }
.notes { position: relative; margin: -16px 0 0 var(--indent); color: var(--bz-text-2); line-height: 1.7; text-wrap: pretty; }
dl, dd { margin: 0; }
dl > div { display: grid; grid-template-columns: 40px 1fr; gap: 12px; align-items: baseline; }
dl > div + div { margin-top: var(--bz-sp-2); }
dt { color: var(--bz-ink); font-size: var(--bz-fs-sm); font-weight: 600; }
.demo { margin-top: var(--bz-sp-5); }
.related { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; margin-top: var(--bz-sp-2); color: var(--bz-ink); font-size: var(--bz-fs-sm); font-weight: 550; }
.related:hover { text-decoration: underline; }
@media (prefers-reduced-motion: no-preference) {
  .arrow svg, .team > * { transition: transform var(--bz-dur-slow) var(--bz-ease-spring); }
  summary:hover .team > * { transform: translateY(-3px) rotate(-5deg); }
}
@media (max-width: 839px) {
  .changelog { padding-block: var(--bz-sp-7); }
  .mast { margin-bottom: var(--bz-sp-7); }
  .timeline { --date: 124px; --rail: 36px; --gap: 8px; --space: 48px; }
  .filters > button { padding-inline: var(--bz-sp-3); }
  .version { font-size: var(--bz-fs-btn); gap: 6px; }
  .heading { gap: 8px; }
}
@media (max-width: 679px) {
  .mast { flex-direction: column; align-items: flex-start; margin-bottom: 40px; }
  .mast h1 { font-size: var(--bz-fs-h1); }
  .timeline { --date: 0px; --rail: 20px; --gap: 12px; --space: 40px; }
  summary h2 { grid-template-columns: var(--indent) minmax(0,1fr) auto 32px; row-gap: 8px; }
  .node { grid-row: 1; grid-column: 1; }
  .meta { grid-row: 1; grid-column: 2 / 4; flex-direction: row; align-items: center; gap: 12px; }
  .arrow { grid-row: 1; grid-column: 4; }
  .heading { grid-row: 2; grid-column: 2 / 5; min-height: 0; }
  .headline { font-size: var(--bz-fs-h3); line-height: 1.4; }
  .team { margin-right: 0; }
  .team > * { width: 24px; height: 24px; }
  .notes { margin-top: 8px; }
  .demo { margin-top: var(--bz-sp-4); }
  dl > div { grid-template-columns: 32px 1fr; gap: 8px; }
}
@media (max-width: 500px) {
  .filters { width: 100%; }
  .filters > button { flex: 1; padding-inline: 4px; }
  .kind { position: absolute; right: 36px; top: 5px; }
}
@media (max-width: 374px) {
  .timeline { --rail: 14px; --gap: 10px; }
  .meta { gap: 6px; }
  time, .version { font-size: var(--bz-fs-xs); }
  .version { gap: 4px; }
  .kind, .current { padding-inline: 4px; }
  .team > * { width: 21px; height: 21px; }
  .demo { margin-left: calc(-1 * var(--indent)); }
}
</style>
