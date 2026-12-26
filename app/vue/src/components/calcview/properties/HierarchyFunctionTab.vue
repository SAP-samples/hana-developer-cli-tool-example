<script setup lang="ts">
import { ref, computed } from 'vue'
import type { CalcViewNode, CalcViewModel, HierarchyFunctionConfig } from '../../../services/calcview/types'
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

const newLevelName = ref('')
const newLevelCol = ref('')

const hfc = computed<HierarchyFunctionConfig>(() => props.node.hierarchyFunctionConfig || {
  hierarchyType: 'parentChild',
  sourceNode: props.node.inputs[0]?.node || ''
})

const availableCols = computed(() => props.node.outputColumns.map(c => c.id))

function updateHf(updater: (cfg: HierarchyFunctionConfig) => void) {
  emit('mutate', 'Update Hierarchy Function', (draft) => {
    const n = draft.calculationViews.find(x => x.id === props.node.id)
    if (!n) return
    if (!n.hierarchyFunctionConfig) {
      n.hierarchyFunctionConfig = { hierarchyType: 'parentChild', sourceNode: n.inputs[0]?.node || '' }
    }
    updater(n.hierarchyFunctionConfig)
  })
}

function addLevel() {
  const col = newLevelCol.value.trim()
  if (!col) return
  updateHf((cfg) => {
    if (!cfg.levels) cfg.levels = []
    cfg.levels.push({ name: newLevelName.value.trim() || col, column: col })
  })
  newLevelName.value = ''
  newLevelCol.value = ''
}
</script>

<template>
  <div class="hf-tab">
    <div class="field">
      <label>Hierarchy Function Type</label>
      <ui5-select @change="(e: any) => updateHf(c => c.hierarchyType = e.detail.selectedOption.value)">
        <ui5-option value="parentChild" :selected="hfc.hierarchyType === 'parentChild'">Parent-Child Hierarchy (HIERARCHY)</ui5-option>
        <ui5-option value="leveled" :selected="hfc.hierarchyType === 'leveled'">Leveled Hierarchy (HIERARCHY_LEVELED)</ui5-option>
      </ui5-select>
    </div>

    <template v-if="hfc.hierarchyType === 'parentChild'">
      <div class="field">
        <label>Parent Column</label>
        <ui5-input :value="hfc.parentColumn || ''" placeholder="PARENT_ID" @change="(e: any) => updateHf(c => c.parentColumn = e.target.value.trim())" />
      </div>
      <div class="field">
        <label>Child / Node Column</label>
        <ui5-input :value="hfc.childColumn || ''" placeholder="NODE_ID" @change="(e: any) => updateHf(c => c.childColumn = e.target.value.trim())" />
      </div>
      <div class="field">
        <label>Max Depth (optional)</label>
        <ui5-input type="Number" :value="hfc.depth !== undefined ? String(hfc.depth) : ''" @change="(e: any) => updateHf(c => c.depth = e.target.value ? Number(e.target.value) : undefined)" />
      </div>
    </template>

    <template v-else>
      <div class="sub-box">
        <div class="box-title">Hierarchy Levels</div>
        <div v-for="(lvl, idx) in hfc.levels || []" :key="idx" class="lvl-row">
          <span>{{ idx + 1 }}. {{ lvl.name }} ({{ lvl.column }})</span>
          <button class="rm-btn" @click="updateHf(c => c.levels?.splice(idx, 1))">&times;</button>
        </div>
        <div class="add-row">
          <ui5-input :value="newLevelName" placeholder="Level Name" @input="(e: any) => newLevelName = e.target.value" />
          <ui5-select v-if="availableCols.length > 0" @change="(e: any) => newLevelCol = e.detail.selectedOption.value">
            <ui5-option value="">Column...</ui5-option>
            <ui5-option v-for="col in availableCols" :key="col" :value="col">{{ col }}</ui5-option>
          </ui5-select>
          <ui5-input v-else :value="newLevelCol" placeholder="Column..." @input="(e: any) => newLevelCol = e.target.value" />
          <ui5-button @click="addLevel">+ Level</ui5-button>
        </div>
      </div>
    </template>

    <div class="field">
      <label>Orphan Handling</label>
      <ui5-select @change="(e: any) => updateHf(c => c.orphanHandling = e.detail.selectedOption.value)">
        <ui5-option value="ROOT_NODES" :selected="!hfc.orphanHandling || hfc.orphanHandling === 'ROOT_NODES'">Make Root Nodes</ui5-option>
        <ui5-option value="IGNORE" :selected="hfc.orphanHandling === 'IGNORE'">Ignore</ui5-option>
        <ui5-option value="ERROR" :selected="hfc.orphanHandling === 'ERROR'">Error</ui5-option>
      </ui5-select>
    </div>

    <div class="field">
      <label>Cycle Handling</label>
      <ui5-select @change="(e: any) => updateHf(c => c.cycleHandling = e.detail.selectedOption.value)">
        <ui5-option value="BREAKUP" :selected="!hfc.cycleHandling || hfc.cycleHandling === 'BREAKUP'">Break Up Cycle</ui5-option>
        <ui5-option value="ERROR" :selected="hfc.cycleHandling === 'ERROR'">Raise Error</ui5-option>
      </ui5-select>
    </div>
  </div>
</template>

<style scoped>
.hf-tab { padding: 12px; display: flex; flex-direction: column; gap: 10px; font-size: 11px; }
.field { display: flex; flex-direction: column; gap: 3px; }
.field label { font-size: 10px; font-weight: 600; color: var(--sapContent_LabelColor, #666); }
.field ui5-input, .field ui5-select { width: 100%; }
.sub-box { border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); border-radius: 6px; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.box-title { font-size: 10px; font-weight: 700; text-transform: uppercase; color: var(--sapContent_LabelColor, #666); }
.lvl-row { display: flex; justify-content: space-between; padding: 3px 6px; background: var(--sapButton_Lite_Background, #f5f6f7); border-radius: 4px; }
.add-row { display: flex; gap: 4px; align-items: center; }
.add-row ui5-input, .add-row ui5-select { flex: 1; min-width: 70px; }
.rm-btn { border: none; background: transparent; cursor: pointer; }
</style>
