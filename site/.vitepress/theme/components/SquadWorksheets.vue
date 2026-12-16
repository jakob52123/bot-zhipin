<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { intakeMessage, trackerTsv, type GrokSetup } from '../squad-worksheet'
import LibraryCopy from './LibraryCopy.vue'

// 父组件按小队 slug 重新挂载。这些值只活在本页，既不落盘也不进组队口令和统计。
const props = defineProps<{
  sheets: GrokSetup; slug: string; offset: number; recipient: string; tryout?: string | null
}>()
const { intake, tracker } = props.sheets
const values = ref<string[]>([])
const example = ref(false)
const filled = computed(() => values.value.filter(value => value?.trim()).length)
const message = computed(() => {
  if (!intake) return ''
  if (!example.value) return intakeMessage(intake, values.value, props.tryout)
  return '以下为虚构示例，只用来试跑，不用于发布。\n' + intakeMessage(intake, intake.fields.map(field => field.example), props.tryout)
})
const rows = ref<string[][]>(tracker ? Array.from({ length: tracker.rows }, () => tracker.columns.map(() => '')) : [])
const tsv = computed(() => tracker ? trackerTsv(tracker.columns, rows.value) : '')
// 窄屏每次填一个词，复制时取全部。没开脚本时仍能读到整张表。
const activeRow = ref<number | null>(null)
onMounted(() => { activeRow.value = 0 })
</script>

<template>
  <li v-if="intake" class="setup-step" data-step="intake" id="intake">
    <span class="step-no" aria-hidden="true">{{ offset + 1 }}</span>
    <section class="step-body worksheet" aria-labelledby="intake-title">
      <header class="worksheet-head">
        <h3 id="intake-title" class="step-title">{{ intake.title }}</h3>
        <button type="button" class="bz-btn sm ghost" data-testid="intake-example" :aria-pressed="example" @click="example = !example">
          {{ example ? '返回我的资料' : '试用示例' }}
        </button>
      </header>
      <p class="step-detail">{{ tryout }}</p>
      <div class="intake-fields">
        <label v-for="(field, index) in intake.fields" :key="index" class="ix-field">
          <span>{{ field.label }}</span>
          <textarea v-if="example" readonly rows="2" :value="field.example" />
          <textarea v-else v-model="values[index]" rows="2" :placeholder="field.hint" autocomplete="off" />
        </label>
      </div>
      <footer class="worksheet-foot">
        <span v-if="example">虚构示例 · 仅供试跑</span>
        <span v-else>已填 {{ filled }} / {{ intake.fields.length }} · 仅留在本页</span>
        <LibraryCopy :key="String(example)" data-testid="copy-tryout" :value="message"
          :idle="example ? '复制试跑示例' : filled ? '复制给' + recipient : '复制空白表'"
          :track="{ name: 'squad_copy', slug, props: { which: 'tryout' } }" />
      </footer>
    </section>
  </li>
  <li v-if="tracker" class="setup-step" data-step="tracker">
    <span class="step-no" aria-hidden="true">{{ offset + (intake ? 2 : 1) }}</span>
    <section class="step-body worksheet" aria-labelledby="tracker-title">
      <header class="worksheet-head">
        <h3 id="tracker-title" class="step-title">{{ tracker.title }}</h3>
        <LibraryCopy class="sm ghost" data-testid="copy-tracker" idle="复制跟踪表" :value="tsv" />
      </header>
      <div v-if="activeRow !== null && rows.length > 1" class="tracker-picker" role="group" :aria-label="tracker.columns[0]">
        <button v-for="(row, i) in rows" :key="i" type="button" :aria-pressed="activeRow === i"
          :aria-controls="`tracker-row-${i}`" @click="activeRow = i">第 {{ i + 1 }} 个词</button>
      </div>
      <table class="squad-tracker" aria-labelledby="tracker-title">
        <thead><tr><th v-for="col in tracker.columns" :key="col" scope="col">{{ col }}</th></tr></thead>
        <tbody>
          <tr v-for="(row, i) in rows" :key="i" :id="`tracker-row-${i}`" :class="{ 'other-row': activeRow !== null && activeRow !== i }">
            <td v-for="(col, j) in tracker.columns" :key="col">
              <label>
                <span>{{ col }}</span>
                <textarea v-model="row[j]" :aria-label="`第 ${i + 1} 行，${col}`" :placeholder="j ? '—' : `第 ${i + 1} 个词`" rows="2" autocomplete="off" />
              </label>
            </td>
          </tr>
        </tbody>
      </table>
      <p class="worksheet-hint">一次复制全部 {{ rows.length }} 行，离开本页后清空。</p>
    </section>
  </li>
</template>
