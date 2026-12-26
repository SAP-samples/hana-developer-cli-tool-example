<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import CodeExpressionEditor from '../common/CodeExpressionEditor.vue'
import type { CalcViewNode, CalcViewModel, CalculatedColumn, ExpressionLanguage } from '../../../services/calcview/types'
import { HANA_DATA_TYPES } from '../../../services/calcview/nodeTypes'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/Option.js'
import '@ui5/webcomponents/dist/CheckBox.js'

const props = defineProps<{
  node: CalcViewNode
  model?: CalcViewModel
}>()

const emit = defineEmits<{
  'add-column': [column: CalculatedColumn]
  'remove-column': [columnId: string]
  'update-column': [columnId: string, updates: Partial<CalculatedColumn>]
}>()

const selectedColumnId = ref<string | null>(props.node.calculatedColumns[0]?.id ?? null)
const exprEditorRef = ref<InstanceType<typeof CodeExpressionEditor> | null>(null)

watch(() => props.node.id, () => {
  selectedColumnId.value = props.node.calculatedColumns[0]?.id ?? null
})

const selectedColumn = computed(() => {
  if (!selectedColumnId.value) return null
  return props.node.calculatedColumns.find(c => c.id === selectedColumnId.value) ?? null
})

const availableColumns = computed(() => props.node.outputColumns.map(c => c.name))
const availableParams = computed(() => (props.model?.localVariables || []).map(v => v.id))

const sqlSnippets = [
  { label: 'CASE', text: 'CASE WHEN  THEN  ELSE  END' },
  { label: 'IFNULL', text: 'IFNULL(, )' },
  { label: 'CONCAT', text: ' || ' },
  { label: 'SUBSTR', text: 'SUBSTRING(, 1, 10)' },
  { label: 'TO_DATE', text: 'TO_DATE()' },
  { label: 'DAYS_BETWEEN', text: 'DAYS_BETWEEN(, )' }
]

function addNewColumn() {
  let idx = 1
  while (props.node.calculatedColumns.some(c => c.id === `CC_${idx}`)) idx++
  const id = `CC_${idx}`
  emit('add-column', {
    id,
    name: id,
    dataType: 'NVARCHAR',
    length: 100,
    expression: '',
    expressionLanguage: 'SQL'
  })
  selectedColumnId.value = id
}

function removeColumn(columnId: string) {
  emit('remove-column', columnId)
  if (selectedColumnId.value === columnId) {
    selectedColumnId.value = props.node.calculatedColumns.find(c => c.id !== columnId)?.id ?? null
  }
}

function onNameChange(e: any) {
  const newName = e.target.value?.trim()
  if (selectedColumnId.value && newName && newName !== selectedColumnId.value) {
    emit('update-column', selectedColumnId.value, { id: newName, name: newName })
    selectedColumnId.value = newName
  }
}

function insertChip(text: string) {
  exprEditorRef.value?.insertText(text)
}
</script>

<template>
  <div class="calculated-columns-tab">
    <div class="column-chips">
      <div
        v-for="col in node.calculatedColumns"
        :key="col.id"
        class="chip"
        :class="{ selected: selectedColumnId === col.id }"
        @click="selectedColumnId = col.id"
      >
        <span>{{ col.name }}</span>
        <ui5-button design="Transparent" icon="decline" @click.stop="removeColumn(col.id)" />
      </div>
      <ui5-button design="Emphasized" @click="addNewColumn">+ New</ui5-button>
    </div>

    <div v-if="selectedColumn" class="editor-section">
      <div class="props-row">
        <label>Name</label>
        <ui5-input :value="selectedColumn.name" @change="onNameChange" />
      </div>
      <div class="props-row">
        <label>Label</label>
        <ui5-input
          :value="selectedColumn.label || ''"
          placeholder="Optional description..."
          @change="(e: any) => emit('update-column', selectedColumn!.id, { label: e.target.value })"
        />
      </div>
      <div class="props-grid-3">
        <div class="grid-field">
          <label>Data Type</label>
          <ui5-select @change="(e: any) => emit('update-column', selectedColumn!.id, { dataType: e.detail.selectedOption.value })">
            <ui5-option v-for="dt in HANA_DATA_TYPES" :key="dt" :value="dt" :selected="selectedColumn.dataType === dt">{{ dt }}</ui5-option>
          </ui5-select>
        </div>
        <div class="grid-field">
          <label>Length</label>
          <ui5-input
            type="Number"
            :value="selectedColumn.length !== undefined ? String(selectedColumn.length) : ''"
            placeholder="e.g. 50"
            @change="(e: any) => emit('update-column', selectedColumn!.id, { length: e.target.value ? Number(e.target.value) : undefined })"
          />
        </div>
        <div class="grid-field">
          <label>Scale</label>
          <ui5-input
            type="Number"
            :value="selectedColumn.scale !== undefined ? String(selectedColumn.scale) : ''"
            placeholder="e.g. 2"
            @change="(e: any) => emit('update-column', selectedColumn!.id, { scale: e.target.value ? Number(e.target.value) : undefined })"
          />
        </div>
      </div>

      <div class="props-grid-2">
        <div class="grid-field">
          <label>Language</label>
          <ui5-select @change="(e: any) => emit('update-column', selectedColumn!.id, { expressionLanguage: e.detail.selectedOption.value as ExpressionLanguage })">
            <ui5-option value="SQL" :selected="!selectedColumn.expressionLanguage || selectedColumn.expressionLanguage === 'SQL'">SQL</ui5-option>
            <ui5-option value="COLUMN_ENGINE" :selected="selectedColumn.expressionLanguage === 'COLUMN_ENGINE'">Column Engine</ui5-option>
          </ui5-select>
        </div>
        <div class="grid-field checkbox-align">
          <ui5-checkbox
            :checked="Boolean(selectedColumn.hidden)"
            text="Hidden"
            @change="(e: any) => emit('update-column', selectedColumn!.id, { hidden: e.target.checked })"
          />
        </div>
      </div>

      <CodeExpressionEditor
        ref="exprEditorRef"
        :model-value="selectedColumn.expression"
        language="sql"
        height="130px"
        placeholder='e.g. "AMOUNT" * (1 - "DISCOUNT")'
        @update:model-value="(val) => emit('update-column', selectedColumn!.id, { expression: val })"
      />

      <div class="available-cols">
        <span class="hint">Columns (click to insert):</span>
        <button
          v-for="col in availableColumns"
          :key="col"
          class="avail-chip"
          @click="insertChip(`&quot;${col}&quot;`)"
        >"{{ col }}"</button>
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

      <div class="available-cols">
        <span class="hint">Functions:</span>
        <button
          v-for="fn in sqlSnippets"
          :key="fn.label"
          class="avail-chip"
          @click="insertChip(fn.text)"
        >{{ fn.label }}</button>
      </div>
    </div>
    <div v-else class="no-selection">
      Click <strong>+ New</strong> to create a calculated column on {{ node.id }}.
    </div>
  </div>
</template>

<style scoped>
.calculated-columns-tab {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.column-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.chip {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  border-radius: 16px;
  font-size: 11px;
  cursor: pointer;
  background: var(--sapButton_Lite_Background, #f5f6f7);
}

.chip.selected {
  border-color: var(--sapSelectedColor, #0854a0);
  background: var(--sapInformationBackground, #e5f0fa);
}

.editor-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.props-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
}

.props-row label {
  width: 48px;
  color: var(--sapContent_LabelColor, #666);
}

.props-row ui5-input { flex: 1; }

.props-grid-3 {
  display: grid;
  grid-template-columns: 1.4fr 0.8fr 0.8fr;
  gap: 6px;
}

.props-grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  align-items: end;
}

.grid-field {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.grid-field label {
  font-size: 10px;
  color: var(--sapContent_LabelColor, #666);
}

.grid-field ui5-select,
.grid-field ui5-input {
  width: 100%;
}

.checkbox-align {
  justify-content: flex-end;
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

.no-selection {
  color: var(--sapContent_LabelColor, #666);
  font-size: 11px;
  padding: 8px 0;
}
</style>
