<script setup lang="ts">
import { ref, computed } from 'vue'
import type { CalcViewNode, CalcViewModel, WindowFunctionConfig, WindowFunctionDef } from '../../../services/calcview/types'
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
  'mutate': [description: string, fn: (draft: CalcViewModel) => void]
}>()

const fnNames: WindowFunctionDef['name'][] = [
  'LAG', 'LEAD', 'ROW_NUMBER', 'RANK', 'DENSE_RANK', 'NTILE',
  'FIRST_VALUE', 'LAST_VALUE', 'PERCENT_RANK', 'CUME_DIST',
  'SUM', 'AVG', 'MIN', 'MAX', 'COUNT'
]

const newPartCol = ref('')
const newOrderCol = ref('')
const newOrderDir = ref<'ASC' | 'DESC'>('ASC')

const availableCols = computed(() => props.node.outputColumns.map(c => c.id))
const wfc = computed<WindowFunctionConfig>(() => props.node.windowFunctionConfig || {
  functions: [],
  partitionColumns: [],
  orderBy: []
})

function updateWin(updater: (cfg: WindowFunctionConfig) => void, desc = 'Update Window Function') {
  emit('mutate', desc, (draft) => {
    const n = draft.calculationViews.find(x => x.id === props.node.id)
    if (!n) return
    if (!n.windowFunctionConfig) {
      n.windowFunctionConfig = { functions: [], partitionColumns: [], orderBy: [] }
    }
    updater(n.windowFunctionConfig)
  })
}

function addFunction() {
  const idx = wfc.value.functions.length + 1
  const firstCol = availableCols.value[0] ? `"${availableCols.value[0]}"` : ''
  updateWin((cfg) => {
    cfg.functions.push({
      id: `wf_${Date.now()}`,
      name: 'LAG',
      arguments: firstCol ? [firstCol, '1'] : ['1'],
      resultColumn: `WIN_COL_${idx}`,
      dataType: 'DECIMAL',
      length: 15,
      scale: 2
    })
  }, 'Add Window Function')
}

function removeFunction(idx: number) {
  updateWin((cfg) => { cfg.functions.splice(idx, 1) }, 'Remove Window Function')
}

function updateFnField(idx: number, patch: Partial<WindowFunctionDef>) {
  updateWin((cfg) => {
    if (cfg.functions[idx]) Object.assign(cfg.functions[idx], patch)
  })
}

function addOrder() {
  const col = newOrderCol.value.trim()
  if (!col) return
  updateWin((cfg) => {
    if (!cfg.orderBy.some(o => o.column === col)) {
      cfg.orderBy.push({ column: col, direction: newOrderDir.value })
    }
  })
  newOrderCol.value = ''
}

function addPartition() {
  const col = newPartCol.value.trim()
  if (!col) return
  updateWin((cfg) => {
    if (!cfg.partitionColumns.includes(col)) cfg.partitionColumns.push(col)
  })
  newPartCol.value = ''
}
</script>

<template>
  <div class="window-fn-tab">
    <div class="section-hdr">
      <span>Window Functions ({{ wfc.functions.length }})</span>
      <ui5-button design="Emphasized" @click="addFunction">+ Function</ui5-button>
    </div>

    <div v-for="(fn, idx) in wfc.functions" :key="fn.id" class="fn-card">
      <div class="fn-top">
        <ui5-select @change="(e: any) => updateFnField(idx, { name: e.detail.selectedOption.value })">
          <ui5-option v-for="fnName in fnNames" :key="fnName" :value="fnName" :selected="fn.name === fnName">{{ fnName }}</ui5-option>
        </ui5-select>
        <ui5-input
          :value="fn.resultColumn"
          placeholder="Result Column"
          @change="(e: any) => updateFnField(idx, { resultColumn: e.target.value })"
        />
        <ui5-button design="Transparent" icon="decline" @click="removeFunction(idx)" />
      </div>
      <div class="fn-mid">
        <ui5-input
          :value="fn.arguments.join(', ')"
          placeholder='Arguments comma-separated, e.g. "AMOUNT", 1'
          @change="(e: any) => updateFnField(idx, { arguments: e.target.value.split(',').map((s: string) => s.trim()).filter(Boolean) })"
        />
      </div>
      <div class="fn-bot">
        <ui5-select @change="(e: any) => updateFnField(idx, { dataType: e.detail.selectedOption.value })">
          <ui5-option v-for="dt in HANA_DATA_TYPES" :key="dt" :value="dt" :selected="fn.dataType === dt">{{ dt }}</ui5-option>
        </ui5-select>
        <ui5-input
          type="Number"
          :value="fn.length !== undefined ? String(fn.length) : ''"
          placeholder="Len"
          @change="(e: any) => updateFnField(idx, { length: e.target.value ? Number(e.target.value) : undefined })"
        />
        <ui5-input
          type="Number"
          :value="fn.scale !== undefined ? String(fn.scale) : ''"
          placeholder="Scale"
          @change="(e: any) => updateFnField(idx, { scale: e.target.value ? Number(e.target.value) : undefined })"
        />
      </div>
    </div>

    <div class="sub-box">
      <div class="box-title">Window Order By</div>
      <div v-for="(ord, idx) in wfc.orderBy" :key="ord.column" class="chip-row">
        <span class="mono">{{ ord.column }} ({{ ord.direction }})</span>
        <button class="rm-btn" @click="updateWin(c => c.orderBy.splice(idx, 1))">&times;</button>
      </div>
      <div class="add-row">
        <ui5-select v-if="availableCols.length > 0" @change="(e: any) => newOrderCol = e.detail.selectedOption.value">
          <ui5-option value="">Column...</ui5-option>
          <ui5-option v-for="col in availableCols" :key="col" :value="col">{{ col }}</ui5-option>
        </ui5-select>
        <ui5-input v-else :value="newOrderCol" placeholder="Column..." @input="(e: any) => newOrderCol = e.target.value" />
        <ui5-select @change="(e: any) => newOrderDir = e.detail.selectedOption.value">
          <ui5-option value="ASC" selected>ASC</ui5-option>
          <ui5-option value="DESC">DESC</ui5-option>
        </ui5-select>
        <ui5-button @click="addOrder">+ Add</ui5-button>
      </div>
    </div>

    <div class="sub-box">
      <div class="box-title">Window Partition By</div>
      <div class="chips-wrap">
        <span v-for="p in wfc.partitionColumns" :key="p" class="part-chip">
          {{ p }}
          <button class="rm-btn" @click="updateWin(c => c.partitionColumns = c.partitionColumns.filter(x => x !== p))">&times;</button>
        </span>
      </div>
      <div class="add-row">
        <ui5-select v-if="availableCols.length > 0" @change="(e: any) => newPartCol = e.detail.selectedOption.value">
          <ui5-option value="">Column...</ui5-option>
          <ui5-option v-for="col in availableCols" :key="col" :value="col">{{ col }}</ui5-option>
        </ui5-select>
        <ui5-input v-else :value="newPartCol" placeholder="Column..." @input="(e: any) => newPartCol = e.target.value" />
        <ui5-button @click="addPartition">+ Partition</ui5-button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.window-fn-tab { padding: 12px; display: flex; flex-direction: column; gap: 10px; font-size: 11px; }
.section-hdr { display: flex; justify-content: space-between; align-items: center; font-weight: 600; }
.fn-card { border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); border-radius: 6px; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.fn-top, .fn-bot, .add-row { display: flex; gap: 4px; align-items: center; }
.fn-top ui5-select, .fn-top ui5-input, .fn-mid ui5-input, .fn-bot ui5-select, .fn-bot ui5-input, .add-row ui5-select, .add-row ui5-input { flex: 1; min-width: 60px; }
.sub-box { border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); border-radius: 6px; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.box-title { font-size: 10px; font-weight: 700; text-transform: uppercase; color: var(--sapContent_LabelColor, #666); }
.chip-row { display: flex; justify-content: space-between; padding: 3px 8px; background: var(--sapButton_Lite_Background, #f5f6f7); border-radius: 4px; }
.chips-wrap { display: flex; flex-wrap: wrap; gap: 4px; }
.part-chip { padding: 2px 8px; border-radius: 12px; background: var(--sapButton_Lite_Background, #f5f6f7); font-family: monospace; }
.mono { font-family: monospace; }
.rm-btn { border: none; background: transparent; cursor: pointer; }
</style>
