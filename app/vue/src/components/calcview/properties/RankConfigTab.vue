<script setup lang="ts">
import { ref, computed } from 'vue'
import type { CalcViewNode, CalcViewModel, RankConfig } from '../../../services/calcview/types'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/Option.js'
import '@ui5/webcomponents/dist/CheckBox.js'

const props = defineProps<{
  node: CalcViewNode
  model: CalcViewModel
}>()

const emit = defineEmits<{
  'mutate': [description: string, fn: (draft: CalcViewModel) => void]
}>()

const newOrderCol = ref('')
const newOrderDir = ref<'ASC' | 'DESC'>('DESC')
const newPartCol = ref('')

const availableCols = computed(() => props.node.outputColumns.map(c => c.id))
const rc = computed<RankConfig>(() => props.node.rankConfig || {
  rankType: 'RANK',
  orderBy: [],
  thresholdType: 'top',
  count: 10,
  partitionColumns: [],
  rankColumnName: 'Rank_Column'
})

function updateRank(updater: (cfg: RankConfig) => void, desc = 'Update Rank configuration') {
  emit('mutate', desc, (draft) => {
    const n = draft.calculationViews.find(x => x.id === props.node.id)
    if (!n) return
    if (!n.rankConfig) {
      n.rankConfig = {
        rankType: 'RANK',
        orderBy: [],
        thresholdType: 'top',
        count: 10,
        partitionColumns: [],
        rankColumnName: 'Rank_Column'
      }
    }
    updater(n.rankConfig)
  })
}

function addOrder() {
  const col = newOrderCol.value.trim()
  if (!col) return
  updateRank((cfg) => {
    if (!cfg.orderBy.some(o => o.column === col)) {
      cfg.orderBy.push({ column: col, direction: newOrderDir.value })
    }
  }, `Add Rank Order By ${col}`)
  newOrderCol.value = ''
}

function removeOrder(idx: number) {
  updateRank((cfg) => { cfg.orderBy.splice(idx, 1) }, 'Remove Rank Order By')
}

function addPartition() {
  const col = newPartCol.value.trim()
  if (!col) return
  updateRank((cfg) => {
    if (!cfg.partitionColumns) cfg.partitionColumns = []
    if (!cfg.partitionColumns.includes(col)) cfg.partitionColumns.push(col)
  }, `Add Rank Partition ${col}`)
  newPartCol.value = ''
}

function removePartition(col: string) {
  updateRank((cfg) => {
    cfg.partitionColumns = (cfg.partitionColumns || []).filter(p => p !== col)
  }, `Remove Rank Partition ${col}`)
}
</script>

<template>
  <div class="rank-config-tab">
    <div class="grid-2">
      <div class="field">
        <label>Aggregation / Function</label>
        <ui5-select @change="(e: any) => updateRank(c => c.rankType = e.detail.selectedOption.value)">
          <ui5-option value="RANK" :selected="rc.rankType === 'RANK'">RANK</ui5-option>
          <ui5-option value="DENSE_RANK" :selected="rc.rankType === 'DENSE_RANK'">DENSE_RANK</ui5-option>
          <ui5-option value="ROW_NUMBER" :selected="rc.rankType === 'ROW_NUMBER'">ROW_NUMBER</ui5-option>
          <ui5-option value="SUM" :selected="rc.rankType === 'SUM'">Cumulative SUM</ui5-option>
          <ui5-option value="PERCENT" :selected="rc.rankType === 'PERCENT'">Top/Bottom PERCENT</ui5-option>
        </ui5-select>
      </div>
      <div class="field">
        <label>Result Set Direction</label>
        <ui5-select @change="(e: any) => updateRank(c => c.thresholdType = e.detail.selectedOption.value)">
          <ui5-option value="top" :selected="rc.thresholdType === 'top'">Top N</ui5-option>
          <ui5-option value="bottom" :selected="rc.thresholdType === 'bottom'">Bottom N</ui5-option>
        </ui5-select>
      </div>
    </div>

    <div class="grid-2">
      <div class="field">
        <label>Threshold Value</label>
        <ui5-input
          type="Number"
          :disabled="Boolean(rc.allValues || rc.variableName)"
          :value="String(rc.count ?? 10)"
          @change="(e: any) => updateRank(c => c.count = Number(e.target.value) || 10)"
        />
      </div>
      <div class="field">
        <label>Or Input Parameter</label>
        <ui5-select @change="(e: any) => updateRank(c => c.variableName = e.detail.selectedOption.value || undefined)">
          <ui5-option value="" :selected="!rc.variableName">(Fixed Value)</ui5-option>
          <ui5-option v-for="v in model.localVariables" :key="v.id" :value="v.id" :selected="rc.variableName === v.id">{{ v.id }}</ui5-option>
        </ui5-select>
      </div>
    </div>

    <div class="grid-2">
      <div class="field">
        <label>Offset</label>
        <ui5-input
          type="Number"
          :value="rc.offset !== undefined ? String(rc.offset) : '0'"
          @change="(e: any) => updateRank(c => c.offset = Number(e.target.value) || undefined)"
        />
      </div>
      <div class="field">
        <label>Generated Rank Column</label>
        <ui5-input
          :value="rc.rankColumnName || ''"
          placeholder="Rank_Column"
          @change="(e: any) => updateRank(c => c.rankColumnName = e.target.value?.trim() || undefined)"
        />
      </div>
    </div>

    <ui5-checkbox
      :checked="Boolean(rc.allValues)"
      text="Return All Rows (compute rank column without filtering)"
      @change="(e: any) => updateRank(c => c.allValues = e.target.checked || undefined)"
    />

    <div class="sub-box">
      <div class="box-title">Order By (Required)</div>
      <div v-for="(ord, idx) in rc.orderBy" :key="ord.column" class="chip-row">
        <span class="mono">{{ ord.column }}</span>
        <span class="dir-tag">{{ ord.direction }}</span>
        <button class="rm-btn" @click="removeOrder(idx)">&times;</button>
      </div>
      <div class="add-row">
        <ui5-select v-if="availableCols.length > 0" @change="(e: any) => newOrderCol = e.detail.selectedOption.value">
          <ui5-option value="">Column...</ui5-option>
          <ui5-option v-for="col in availableCols" :key="col" :value="col">{{ col }}</ui5-option>
        </ui5-select>
        <ui5-input v-else :value="newOrderCol" placeholder="Column..." @input="(e: any) => newOrderCol = e.target.value" />
        <ui5-select @change="(e: any) => newOrderDir = e.detail.selectedOption.value">
          <ui5-option value="DESC" selected>DESC</ui5-option>
          <ui5-option value="ASC">ASC</ui5-option>
        </ui5-select>
        <ui5-button @click="addOrder">+ Add</ui5-button>
      </div>
    </div>

    <div class="sub-box">
      <div class="box-title">Partition By</div>
      <ui5-checkbox
        :checked="Boolean(rc.dynamicPartitionAttributes)"
        text="Dynamic Partition Elements (use query attributes)"
        @change="(e: any) => updateRank(c => c.dynamicPartitionAttributes = e.target.checked || undefined)"
      />
      <div class="chips-wrap">
        <span v-for="p in rc.partitionColumns || []" :key="p" class="part-chip">
          {{ p }}
          <button class="rm-btn" @click="removePartition(p)">&times;</button>
        </span>
      </div>
      <div class="add-row">
        <ui5-select v-if="availableCols.length > 0" @change="(e: any) => newPartCol = e.detail.selectedOption.value">
          <ui5-option value="">Column...</ui5-option>
          <ui5-option v-for="col in availableCols" :key="col" :value="col">{{ col }}</ui5-option>
        </ui5-select>
        <ui5-input v-else :value="newPartCol" placeholder="Partition column..." @input="(e: any) => newPartCol = e.target.value" />
        <ui5-button @click="addPartition">+ Partition</ui5-button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rank-config-tab { padding: 12px; display: flex; flex-direction: column; gap: 10px; font-size: 11px; }
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.field { display: flex; flex-direction: column; gap: 3px; }
.field label { font-size: 10px; font-weight: 600; color: var(--sapContent_LabelColor, #666); }
.field ui5-input, .field ui5-select { width: 100%; }
.sub-box { border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); border-radius: 6px; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.box-title { font-weight: 700; font-size: 10px; text-transform: uppercase; color: var(--sapContent_LabelColor, #666); }
.chip-row { display: flex; align-items: center; gap: 6px; padding: 3px 8px; background: var(--sapButton_Lite_Background, #f5f6f7); border-radius: 4px; }
.mono { font-family: monospace; flex: 1; }
.dir-tag { font-size: 9px; font-weight: 700; padding: 1px 5px; background: var(--sapInformationBackground, #e5f0fa); border-radius: 3px; }
.chips-wrap { display: flex; flex-wrap: wrap; gap: 4px; }
.part-chip { padding: 2px 8px; border-radius: 12px; background: var(--sapButton_Lite_Background, #f5f6f7); border: 1px solid var(--sapList_BorderColor, #ddd); font-family: monospace; }
.add-row { display: flex; gap: 4px; align-items: center; }
.add-row ui5-select, .add-row ui5-input { flex: 1; min-width: 80px; }
.rm-btn { border: none; background: transparent; cursor: pointer; color: var(--sapContent_LabelColor, #666); }
.rm-btn:hover { color: var(--sapNegativeColor, #b00); }
</style>
