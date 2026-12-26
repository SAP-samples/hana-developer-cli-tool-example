<script setup lang="ts">
import { ref } from 'vue'
import type { CalcViewNode, CalcViewModel, ColumnMapping } from '../../../services/calcview/types'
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
  'add-data-source': []
  'remove-input': [inputNodeId: string]
  'propagate': []
  'mutate': [description: string, fn: (draft: CalcViewModel) => void]
}>()

const newTargetName = ref('')
const newTargetType = ref('NVARCHAR')

function getInputColumns(inputNodeId: string): Array<{ name: string; dataType: string }> {
  const ds = props.model.dataSources.find(d => d.id === inputNodeId)
  if (ds && ds.columns.length > 0) return ds.columns.map(c => ({ name: c.name, dataType: c.dataType }))
  const cv = props.model.calculationViews.find(n => n.id === inputNodeId)
  if (cv) {
    return [
      ...cv.outputColumns.map(c => ({ name: c.id, dataType: c.dataType })),
      ...cv.calculatedColumns.map(c => ({ name: c.id, dataType: c.dataType }))
    ]
  }
  return []
}

function getMappingFor(inputIdx: number, targetColId: string): ColumnMapping {
  const inp = props.node.inputs[inputIdx]
  const found = inp?.mappings?.find(m => m.target === targetColId)
  if (found) return found
  return { type: 'constant', target: targetColId, constantValue: '', isNull: true }
}

function autoMapByName() {
  emit('mutate', `Auto-map Union ${props.node.id} by name`, (draft) => {
    const u = draft.calculationViews.find(n => n.id === props.node.id)
    if (!u) return
    const allCols = new Map<string, string>()
    for (const inp of u.inputs) {
      for (const col of getInputColumns(inp.node)) {
        if (!allCols.has(col.name)) allCols.set(col.name, col.dataType || 'NVARCHAR')
      }
    }
    for (const [colName, dt] of allCols.entries()) {
      if (!u.outputColumns.some(oc => oc.id === colName)) {
        u.outputColumns.push({ id: colName, name: colName, dataType: dt })
      }
    }
    for (const inp of u.inputs) {
      const avail = new Set(getInputColumns(inp.node).map(c => c.name))
      inp.mappings = u.outputColumns.map((oc): ColumnMapping => {
        if (avail.has(oc.id)) {
          return { type: 'attribute', target: oc.id, source: oc.id }
        }
        return { type: 'constant', target: inp.mappings?.find(m => m.target === oc.id)?.target || oc.id, constantValue: '', isNull: true }
      })
    }
  })
}

function addTargetColumn() {
  const name = newTargetName.value.trim()
  if (!name || props.node.outputColumns.some(c => c.id === name)) return
  emit('mutate', `Add union column ${name}`, (draft) => {
    const u = draft.calculationViews.find(n => n.id === props.node.id)
    if (!u) return
    u.outputColumns.push({ id: name, name, dataType: newTargetType.value, length: newTargetType.value === 'NVARCHAR' ? 50 : undefined })
    for (const inp of u.inputs) {
      if (!inp.mappings) inp.mappings = []
      inp.mappings.push({ type: 'constant', target: name, constantValue: '', isNull: true })
    }
  })
  newTargetName.value = ''
}

function removeTargetColumn(targetId: string) {
  emit('mutate', `Remove union column ${targetId}`, (draft) => {
    const u = draft.calculationViews.find(n => n.id === props.node.id)
    if (!u) return
    u.outputColumns = u.outputColumns.filter(c => c.id !== targetId)
    for (const inp of u.inputs) {
      if (inp.mappings) inp.mappings = inp.mappings.filter(m => m.target !== targetId)
    }
  })
}

function setCellSource(inputIdx: number, targetId: string, value: string) {
  emit('mutate', `Map union column ${targetId}`, (draft) => {
    const u = draft.calculationViews.find(n => n.id === props.node.id)
    const inp = u?.inputs[inputIdx]
    if (!inp) return
    if (!inp.mappings) inp.mappings = []
    const idx = inp.mappings.findIndex(m => m.target === targetId)
    let next: ColumnMapping
    if (value === '__NULL__') {
      next = { type: 'constant', target: targetId, constantValue: '', isNull: true }
    } else if (value === '__CONST__') {
      next = { type: 'constant', target: targetId, constantValue: '', isNull: false }
    } else {
      next = { type: 'attribute', target: targetId, source: value }
    }
    if (idx >= 0) inp.mappings[idx] = next
    else inp.mappings.push(next)
  })
}

function setCellConstantValue(inputIdx: number, targetId: string, constVal: string) {
  emit('mutate', `Set union constant for ${targetId}`, (draft) => {
    const u = draft.calculationViews.find(n => n.id === props.node.id)
    const inp = u?.inputs[inputIdx]
    if (!inp) return
    if (!inp.mappings) inp.mappings = []
    const idx = inp.mappings.findIndex(m => m.target === targetId)
    const next: ColumnMapping = { type: 'constant', target: targetId, constantValue: constVal, isNull: false }
    if (idx >= 0) inp.mappings[idx] = next
    else inp.mappings.push(next)
  })
}
</script>

<template>
  <div class="union-mapping-tab">
    <div class="union-actions">
      <ui5-button design="Transparent" @click="emit('add-data-source')">+ Data Source</ui5-button>
      <ui5-button design="Emphasized" @click="autoMapByName">Auto-Map by Name</ui5-button>
      <ui5-button design="Transparent" @click="emit('propagate')">&#8593; Semantics</ui5-button>
    </div>

    <div v-if="node.inputs.length > 0" class="inputs-row">
      <span v-for="inp in node.inputs" :key="inp.node" class="source-chip">
        {{ inp.node }}
        <button class="rm-btn" @click="emit('remove-input', inp.node)">&times;</button>
      </span>
    </div>

    <div class="add-target-row">
      <ui5-input
        :value="newTargetName"
        placeholder="New target/constant column (e.g. SOURCE)..."
        @input="(e: any) => newTargetName = e.target.value"
      />
      <ui5-select @change="(e: any) => newTargetType = e.detail.selectedOption.value">
        <ui5-option v-for="dt in HANA_DATA_TYPES" :key="dt" :value="dt" :selected="newTargetType === dt">{{ dt }}</ui5-option>
      </ui5-select>
      <ui5-button @click="addTargetColumn">+ Column</ui5-button>
    </div>

    <div v-if="node.outputColumns.length === 0" class="empty-msg">
      Add Union inputs and click <strong>Auto-Map by Name</strong> or add target columns above.
    </div>

    <div v-else class="matrix-scroll">
      <table class="union-matrix">
        <thead>
          <tr>
            <th>Target Column</th>
            <th v-for="inp in node.inputs" :key="inp.node">{{ inp.node }}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="col in node.outputColumns" :key="col.id">
            <td class="target-cell">
              <strong>{{ col.id }}</strong>
              <small>{{ col.dataType }}</small>
            </td>
            <td v-for="(inp, idx) in node.inputs" :key="inp.node">
              <div class="cell-controls">
                <select
                  class="cell-select"
                  :value="getMappingFor(idx, col.id).type === 'attribute'
                    ? getMappingFor(idx, col.id).source
                    : getMappingFor(idx, col.id).isNull ? '__NULL__' : '__CONST__'"
                  @change="(e: any) => setCellSource(idx, col.id, e.target.value)"
                >
                  <option value="__NULL__">&lt;NULL&gt;</option>
                  <option value="__CONST__">Constant...</option>
                  <option
                    v-for="srcCol in getInputColumns(inp.node)"
                    :key="srcCol.name"
                    :value="srcCol.name"
                  >{{ srcCol.name }}</option>
                </select>
                <input
                  v-if="getMappingFor(idx, col.id).type === 'constant' && !getMappingFor(idx, col.id).isNull"
                  class="const-input"
                  :value="getMappingFor(idx, col.id).constantValue || ''"
                  placeholder="Value..."
                  @change="(e: any) => setCellConstantValue(idx, col.id, e.target.value)"
                />
              </div>
            </td>
            <td>
              <button class="rm-btn" title="Remove column" @click="removeTargetColumn(col.id)">&times;</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.union-mapping-tab {
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.union-actions,
.add-target-row,
.inputs-row {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
}

.add-target-row ui5-input { flex: 2; min-width: 120px; }
.add-target-row ui5-select { flex: 1; min-width: 90px; }

.source-chip {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 12px;
  background: var(--sapButton_Lite_Background, #f5f6f7);
  border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  font-family: monospace;
}

.matrix-scroll {
  overflow-x: auto;
  border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  border-radius: 6px;
}

.union-matrix {
  width: 100%;
  border-collapse: collapse;
  font-size: 11px;
}

.union-matrix th,
.union-matrix td {
  padding: 6px 8px;
  border-bottom: 1px solid var(--sapList_BorderColor, #e5e5e5);
  text-align: left;
  vertical-align: top;
}

.union-matrix th {
  background: var(--sapList_HeaderBackground, #f2f2f2);
  font-weight: 600;
}

.target-cell {
  display: flex;
  flex-direction: column;
}

.target-cell small {
  color: var(--sapContent_LabelColor, #666);
  font-size: 9px;
}

.cell-controls {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.cell-select,
.const-input {
  font-size: 11px;
  padding: 2px 4px;
  border-radius: 3px;
  border: 1px solid var(--sapField_BorderColor, #89919a);
  background: var(--sapField_Background, #fff);
  color: var(--sapTextColor, #1d2d3e);
}

.rm-btn {
  border: none;
  background: transparent;
  cursor: pointer;
  color: var(--sapContent_LabelColor, #666);
  font-size: 13px;
}

.rm-btn:hover {
  color: var(--sapNegativeColor, #b00);
}

.empty-msg {
  padding: 16px;
  text-align: center;
  color: var(--sapContent_LabelColor, #666);
  font-size: 11px;
}
</style>
