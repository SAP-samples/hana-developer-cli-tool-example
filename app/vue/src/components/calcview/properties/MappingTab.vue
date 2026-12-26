<script setup lang="ts">
import { ref, computed } from 'vue'
import type { CalcViewNode, CalcViewModel, Column } from '../../../services/calcview/types'
import { HANA_DATA_TYPES } from '../../../services/calcview/nodeTypes'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/Option.js'

const props = defineProps<{
  node: CalcViewNode
  model: CalcViewModel
}>()

const emit = defineEmits<{
  'map-column': [column: Column]
  'unmap-column': [columnId: string]
  'map-all': []
  'add-data-source': []
  'remove-input': [inputNodeId: string]
  'swap-inputs': [idxA: number, idxB: number]
  'propagate': []
  'mutate': [description: string, fn: (draft: CalcViewModel) => void]
}>()

interface InputColumn {
  id: string
  name: string
  dataType: string
  sourceName: string
  isMapped: boolean
}

const showManualColForm = ref(false)
const manualSourceNode = ref('')
const manualColName = ref('')
const manualColType = ref('NVARCHAR')
const filterSearch = ref('')

const isAggregation = computed(() => props.node.type === 'aggregation')

const inputColumns = computed<InputColumn[]>(() => {
  const columns: InputColumn[] = []
  const mappedSources = new Set(
    props.node.outputColumns.map(c => `${c.sourceNode || ''}:${c.sourceColumn || c.id}`)
  )
  const mappedIds = new Set(props.node.outputColumns.map(c => c.id))

  for (const input of props.node.inputs) {
    const ds = props.model.dataSources.find(d => d.id === input.node)
    if (ds) {
      for (const col of ds.columns) {
        columns.push({
          id: col.name,
          name: col.name,
          dataType: col.dataType,
          sourceName: input.node,
          isMapped: mappedSources.has(`${input.node}:${col.name}`) || mappedIds.has(col.name)
        })
      }
    }
    const cvNode = props.model.calculationViews.find(n => n.id === input.node)
    if (cvNode) {
      for (const col of cvNode.outputColumns) {
        columns.push({
          id: col.id,
          name: col.name,
          dataType: col.dataType,
          sourceName: input.node,
          isMapped: mappedSources.has(`${input.node}:${col.id}`) || mappedIds.has(col.id)
        })
      }
      for (const cc of cvNode.calculatedColumns) {
        columns.push({
          id: cc.id,
          name: cc.name,
          dataType: cc.dataType,
          sourceName: input.node,
          isMapped: mappedSources.has(`${input.node}:${cc.id}`) || mappedIds.has(cc.id)
        })
      }
    }
  }
  const q = filterSearch.value.trim().toLowerCase()
  return q ? columns.filter(c => c.name.toLowerCase().includes(q) || c.sourceName.toLowerCase().includes(q)) : columns
})

function mapInputCol(col: InputColumn) {
  // Make output column ID unique if another column with the same name is already mapped from another input
  let targetId = col.id
  let suffix = 1
  while (props.node.outputColumns.some(oc => oc.id === targetId)) {
    targetId = `${col.id}_${suffix++}`
  }
  emit('map-column', {
    id: targetId,
    name: targetId,
    sourceColumn: targetId !== col.id ? col.id : undefined,
    sourceNode: col.sourceName,
    dataType: col.dataType
  })
}

function onDragStart(e: DragEvent, col: InputColumn) {
  e.dataTransfer?.setData('text/plain', JSON.stringify(col))
}

function onDrop(e: DragEvent) {
  e.preventDefault()
  const data = e.dataTransfer?.getData('text/plain')
  if (!data) return
  try {
    const col: InputColumn = JSON.parse(data)
    mapInputCol(col)
  } catch { /* ignore non-JSON drops */ }
}

function unmapAll() {
  if (props.node.outputColumns.length === 0) return
  emit('mutate', `Unmap all columns on ${props.node.id}`, (draft) => {
    const n = draft.calculationViews.find(x => x.id === props.node.id)
    if (!n) return
    n.outputColumns = []
    for (const inp of n.inputs) {
      if (inp.mappings) inp.mappings = []
    }
  })
}

function renameOutputColumn(oldId: string, newName: string) {
  const trimmed = newName.trim()
  if (!trimmed || trimmed === oldId) return
  if (props.node.outputColumns.some(c => c.id === trimmed)) return
  emit('mutate', `Rename output column ${oldId} → ${trimmed}`, (draft) => {
    const n = draft.calculationViews.find(x => x.id === props.node.id)
    if (!n) return
    const col = n.outputColumns.find(c => c.id === oldId)
    if (!col) return
    if (!col.sourceColumn) col.sourceColumn = oldId
    col.id = trimmed
    col.name = trimmed
    for (const inp of n.inputs) {
      for (const m of inp.mappings || []) {
        if (m.target === oldId) m.target = trimmed
      }
    }
  })
}

function setOutputAggregation(colId: string, agg: string) {
  emit('mutate', `Set aggregation on ${colId}`, (draft) => {
    const n = draft.calculationViews.find(x => x.id === props.node.id)
    const col = n?.outputColumns.find(c => c.id === colId)
    if (col) col.aggregationType = agg || undefined
  })
}

function toggleFlag(colId: string, flag: 'keepFlag' | 'transparentFilter') {
  emit('mutate', `Toggle ${flag} on ${colId}`, (draft) => {
    const n = draft.calculationViews.find(x => x.id === props.node.id)
    const col = n?.outputColumns.find(c => c.id === colId)
    if (col) col[flag] = !col[flag]
  })
}

function moveOutputColumn(idx: number, delta: -1 | 1) {
  const targetIdx = idx + delta
  if (targetIdx < 0 || targetIdx >= props.node.outputColumns.length) return
  emit('mutate', `Reorder output column`, (draft) => {
    const n = draft.calculationViews.find(x => x.id === props.node.id)
    if (!n) return
    const [item] = n.outputColumns.splice(idx, 1)
    n.outputColumns.splice(targetIdx, 0, item)
  })
}

function addManualColumn() {
  const name = manualColName.value.trim()
  if (!name) return
  const srcId = manualSourceNode.value || props.node.inputs[0]?.node || ''
  emit('mutate', `Add column ${name}`, (draft) => {
    if (srcId) {
      const ds = draft.dataSources.find(d => d.id === srcId)
      if (ds && !ds.columns.some(c => c.name === name)) {
        ds.columns.push({ name, dataType: manualColType.value })
      }
    }
    const n = draft.calculationViews.find(x => x.id === props.node.id)
    if (n && !n.outputColumns.some(c => c.id === name)) {
      n.outputColumns.push({
        id: name,
        name,
        dataType: manualColType.value,
        sourceNode: srcId || undefined
      })
    }
  })
  manualColName.value = ''
  showManualColForm.value = false
}

function inputRoleLabel(idx: number): string {
  if (props.node.type === 'join' || props.node.type === 'nonEquiJoin') {
    return idx === 0 ? 'Left' : 'Right'
  }
  if (props.node.type === 'minus') {
    return idx === 0 ? 'Set 1' : 'Minus'
  }
  if (props.node.type === 'intersect') {
    return idx === 0 ? 'Set 1' : 'Set 2'
  }
  return `#${idx + 1}`
}
</script>

<template>
  <div class="mapping-tab">
    <div class="inputs-strip">
      <div class="strip-header">
        <span>Inputs ({{ node.inputs.length }})</span>
        <div class="strip-actions">
          <ui5-button design="Transparent" @click="emit('add-data-source')">+ Data Source</ui5-button>
          <ui5-button design="Transparent" @click="showManualColForm = !showManualColForm">+ Column</ui5-button>
        </div>
      </div>

      <div v-if="node.inputs.length > 0" class="inputs-pills">
        <div v-for="(inp, idx) in node.inputs" :key="inp.node" class="inp-pill">
          <span class="inp-role">{{ inputRoleLabel(idx) }}</span>
          <span class="inp-name" :title="inp.node">{{ inp.node }}</span>
          <button
            v-if="node.inputs.length >= 2 && idx > 0"
            class="mini-btn"
            title="Move input up / swap Left-Right"
            @click="emit('swap-inputs', idx - 1, idx)"
          >&#8593;</button>
          <button
            class="mini-btn danger"
            title="Disconnect / Remove input"
            @click="emit('remove-input', inp.node)"
          >&times;</button>
        </div>
      </div>
      <div v-else class="empty-inputs">
        No inputs attached. Click <strong>+ Data Source</strong> or connect a node on the canvas.
      </div>

      <div v-if="showManualColForm" class="manual-col-form">
        <ui5-input
          :value="manualColName"
          placeholder="COLUMN_NAME"
          @input="(e: any) => manualColName = e.target.value"
        />
        <ui5-select @change="(e: any) => manualColType = e.detail.selectedOption.value">
          <ui5-option v-for="dt in HANA_DATA_TYPES" :key="dt" :value="dt" :selected="manualColType === dt">{{ dt }}</ui5-option>
        </ui5-select>
        <ui5-button design="Emphasized" @click="addManualColumn">Add</ui5-button>
      </div>
    </div>

    <div class="mapping-toolbar">
      <ui5-input
        class="col-filter"
        :value="filterSearch"
        placeholder="Filter source columns..."
        @input="(e: any) => filterSearch = e.target.value"
      />
      <ui5-button design="Transparent" @click="emit('map-all')">Map All</ui5-button>
      <ui5-button design="Transparent" @click="unmapAll">Clear</ui5-button>
      <ui5-button design="Transparent" tooltip="Propagate to Semantics" @click="emit('propagate')">&#8593; Semantics</ui5-button>
    </div>

    <div class="mapping-columns">
      <div class="column-list input-columns">
        <div class="column-header">
          <span>Source ({{ inputColumns.length }})</span>
        </div>
        <div
          v-for="col in inputColumns"
          :key="`${col.sourceName}-${col.id}`"
          class="column-item"
          :class="{ mapped: col.isMapped }"
          draggable="true"
          @dragstart="onDragStart($event, col)"
          @dblclick="mapInputCol(col)"
        >
          <div class="col-info">
            <span class="col-name">{{ col.name }}</span>
            <span class="col-meta">{{ col.dataType || 'COL' }} &middot; {{ col.sourceName }}</span>
          </div>
          <button class="mini-btn" title="Map column to output" @click="mapInputCol(col)">+</button>
        </div>
        <div v-if="inputColumns.length === 0" class="drop-zone">
          No source columns loaded yet. Add a Data Source or click <strong>+ Column</strong>.
        </div>
      </div>

      <div
        class="column-list output-columns"
        @drop="onDrop"
        @dragover.prevent
      >
        <div class="column-header">
          <span>Output ({{ node.outputColumns.length }})</span>
        </div>
        <div
          v-for="(col, idx) in node.outputColumns"
          :key="col.id"
          class="output-row"
        >
          <div class="output-top">
            <input
              class="inline-name-input"
              :value="col.name"
              title="Click to rename/alias output column"
              @change="(e: any) => renameOutputColumn(col.id, e.target.value)"
            />
            <button
              class="flag-btn"
              :class="{ active: col.keepFlag }"
              title="Keep Flag (prevent pruning during aggregation)"
              @click="toggleFlag(col.id, 'keepFlag')"
            >K</button>
            <button
              class="flag-btn"
              :class="{ active: col.transparentFilter }"
              title="Transparent Filter"
              @click="toggleFlag(col.id, 'transparentFilter')"
            >TF</button>
            <button class="mini-btn" :disabled="idx === 0" title="Move up" @click="moveOutputColumn(idx, -1)">&#8593;</button>
            <button class="mini-btn" :disabled="idx === node.outputColumns.length - 1" title="Move down" @click="moveOutputColumn(idx, 1)">&#8595;</button>
            <button class="mini-btn danger" title="Unmap column" @click="emit('unmap-column', col.id)">&times;</button>
          </div>
          <div class="output-sub">
            <span v-if="col.sourceColumn && col.sourceColumn !== col.id" class="src-alias">
              &larr; {{ col.sourceColumn }}
            </span>
            <span class="col-meta">{{ col.dataType }}</span>
            <select
              v-if="isAggregation"
              class="agg-select"
              :value="col.aggregationType || ''"
              @change="(e: any) => setOutputAggregation(col.id, e.target.value)"
            >
              <option value="">Group By</option>
              <option value="sum">SUM</option>
              <option value="count">COUNT</option>
              <option value="min">MIN</option>
              <option value="max">MAX</option>
              <option value="avg">AVG</option>
              <option value="var">VAR</option>
              <option value="stddev">STDDEV</option>
            </select>
          </div>
        </div>
        <div v-if="node.outputColumns.length === 0" class="drop-zone">
          Drag or click <strong>+</strong> on source columns to map
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mapping-tab {
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.inputs-strip {
  border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  border-radius: 6px;
  padding: 6px 8px;
  background: var(--sapList_Background, #fff);
}

.strip-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  font-weight: 600;
}

.strip-actions {
  display: flex;
  gap: 2px;
}

.inputs-pills {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 6px;
}

.inp-pill {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border-radius: 4px;
  background: var(--sapButton_Lite_Background, #f5f6f7);
  font-size: 11px;
}

.inp-role {
  font-size: 9px;
  font-weight: 700;
  text-transform: uppercase;
  padding: 1px 5px;
  border-radius: 3px;
  background: var(--sapInformationBackground, #e5f0fa);
  color: var(--sapInformativeTextColor, #0064d9);
}

.inp-name {
  flex: 1;
  font-family: monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.empty-inputs {
  font-size: 11px;
  color: var(--sapContent_LabelColor, #666);
  padding: 4px 0;
}

.manual-col-form {
  display: flex;
  gap: 4px;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--sapList_BorderColor, #e5e5e5);
}

.manual-col-form ui5-input,
.manual-col-form ui5-select {
  flex: 1;
  min-width: 80px;
}

.mapping-toolbar {
  display: flex;
  gap: 4px;
  align-items: center;
  flex-wrap: wrap;
}

.col-filter {
  flex: 1;
  min-width: 110px;
}

.mapping-columns {
  display: flex;
  gap: 8px;
  min-height: 260px;
}

.column-list {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  border-radius: 6px;
  overflow-y: auto;
  max-height: 380px;
  display: flex;
  flex-direction: column;
}

.column-header {
  padding: 6px 10px;
  background: var(--sapList_HeaderBackground, #f2f2f2);
  border-bottom: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  font-size: 11px;
  font-weight: 600;
  color: var(--sapTextColor, #333);
}

.column-item {
  padding: 5px 8px;
  border-bottom: 1px solid var(--sapList_BorderColor, #e5e5e5);
  cursor: grab;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
}

.column-item.mapped {
  opacity: 0.55;
}

.col-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.col-name {
  color: var(--sapTextColor, #333);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
}

.col-meta {
  color: var(--sapContent_LabelColor, #666);
  font-size: 9px;
}

.output-row {
  padding: 5px 8px;
  border-bottom: 1px solid var(--sapList_BorderColor, #e5e5e5);
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.output-top {
  display: flex;
  align-items: center;
  gap: 3px;
}

.inline-name-input {
  flex: 1;
  min-width: 0;
  border: 1px solid transparent;
  border-radius: 3px;
  padding: 2px 4px;
  font-size: 11px;
  font-weight: 600;
  color: var(--sapTextColor, #1d2d3e);
  background: transparent;
}

.inline-name-input:hover,
.inline-name-input:focus {
  border-color: var(--sapField_BorderColor, #89919a);
  background: var(--sapField_Background, #fff);
  outline: none;
}

.output-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
}

.src-alias {
  color: var(--sapInformativeTextColor, #0064d9);
  font-family: monospace;
}

.agg-select {
  margin-left: auto;
  font-size: 10px;
  padding: 1px 4px;
  border-radius: 3px;
  border: 1px solid var(--sapField_BorderColor, #89919a);
  background: var(--sapField_Background, #fff);
  color: var(--sapTextColor, #1d2d3e);
}

.flag-btn {
  border: 1px solid var(--sapGroup_ContentBorderColor, #ccc);
  background: transparent;
  color: var(--sapContent_LabelColor, #666);
  border-radius: 3px;
  font-size: 9px;
  font-weight: 700;
  padding: 1px 4px;
  cursor: pointer;
}

.flag-btn.active {
  background: var(--sapBrandColor, #0070f2);
  color: #fff;
  border-color: var(--sapBrandColor, #0070f2);
}

.mini-btn {
  border: none;
  background: transparent;
  color: var(--sapContent_LabelColor, #556b82);
  cursor: pointer;
  padding: 1px 4px;
  font-size: 12px;
  border-radius: 3px;
}

.mini-btn:hover:not(:disabled) {
  background: var(--sapButton_Hover_Background, #eaecee);
  color: var(--sapTextColor, #1d2d3e);
}

.mini-btn.danger:hover {
  color: var(--sapNegativeColor, #bb0000);
}

.drop-zone {
  padding: 18px 12px;
  text-align: center;
  color: var(--sapContent_LabelColor, #666);
  font-size: 11px;
}
</style>
