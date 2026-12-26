<script setup lang="ts">
import { ref, computed } from 'vue'
import CodeExpressionEditor from '../common/CodeExpressionEditor.vue'
import type { CalcViewNode, CalcViewModel, ExpressionLanguage } from '../../../services/calcview/types'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/Option.js'

const props = defineProps<{
  node: CalcViewNode
  model?: CalcViewModel
}>()

const emit = defineEmits<{
  'set-filter': [expression: string | undefined]
  'mutate': [description: string, fn: (draft: CalcViewModel) => void]
}>()

const exprEditorRef = ref<InstanceType<typeof CodeExpressionEditor> | null>(null)
const hasFilter = computed(() => Boolean(props.node.filterExpression))
const availableParams = computed(() => (props.model?.localVariables || []).map(v => v.id))

function onExpressionChange(value: string) {
  emit('set-filter', value || undefined)
}

function setLanguage(lang: ExpressionLanguage) {
  emit('mutate', `Set filter language on ${props.node.id}`, (draft) => {
    const n = draft.calculationViews.find(x => x.id === props.node.id)
    if (n) n.filterExpressionLanguage = lang
  })
}

function insertChip(snippet: string) {
  exprEditorRef.value?.insertText(snippet)
}
</script>

<template>
  <div class="filter-tab">
    <div class="filter-header">
      <span class="label">Filter Expression</span>
      <div class="header-right">
        <ui5-select @change="(e: any) => setLanguage(e.detail.selectedOption.value)">
          <ui5-option value="SQL" :selected="!node.filterExpressionLanguage || node.filterExpressionLanguage === 'SQL'">SQL</ui5-option>
          <ui5-option value="COLUMN_ENGINE" :selected="node.filterExpressionLanguage === 'COLUMN_ENGINE'">Column Engine</ui5-option>
        </ui5-select>
        <ui5-button v-if="hasFilter" design="Transparent" @click="emit('set-filter', undefined)">Clear</ui5-button>
      </div>
    </div>

    <CodeExpressionEditor
      ref="exprEditorRef"
      :model-value="node.filterExpression || ''"
      language="sql"
      height="120px"
      placeholder='e.g. "REGION" = &#39;EMEA&#39; AND "AMOUNT" > 0'
      @update:model-value="onExpressionChange"
    />

    <div class="available-cols">
      <span class="hint">Columns (click to insert):</span>
      <button
        v-for="col in node.outputColumns"
        :key="col.id"
        class="avail-chip"
        @click="insertChip(`&quot;${col.name}&quot;`)"
      >"{{ col.name }}"</button>
    </div>

    <div v-if="availableParams.length > 0" class="available-cols">
      <span class="hint">Parameters:</span>
      <button
        v-for="p in availableParams"
        :key="p"
        class="avail-chip param-chip"
        @click="insertChip(`'$$${p}$$'`)"
      >$$<span>{{ p }}</span>$$</button>
    </div>
  </div>
</template>

<style scoped>
.filter-tab {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.filter-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 4px;
}

.filter-header .label {
  font-size: 11px;
  font-weight: 600;
  color: var(--sapTextColor, #333);
}

.available-cols {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
}

.available-cols .hint {
  font-size: 10px;
  color: var(--sapContent_LabelColor, #666);
}

.avail-chip {
  border: 1px solid var(--sapList_BorderColor, #ddd);
  font-size: 10px;
  padding: 2px 6px;
  background: var(--sapButton_Lite_Background, #f5f6f7);
  border-radius: 4px;
  font-family: monospace;
  cursor: pointer;
  color: var(--sapTextColor, #1d2d3e);
}

.avail-chip:hover {
  background: var(--sapList_Hover_Background, #e8f0fe);
}

.param-chip {
  background: var(--sapWarningBackground, #fff8d6);
}
</style>
