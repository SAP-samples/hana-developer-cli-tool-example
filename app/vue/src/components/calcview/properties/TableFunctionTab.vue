<script setup lang="ts">
import { ref, computed } from 'vue'
import type { CalcViewNode, CalcViewModel, TableFunctionConfig } from '../../../services/calcview/types'
import { HANA_DATA_TYPES } from '../../../services/calcview/nodeTypes'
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
  'pick-function': []
  'mutate': [description: string, fn: (draft: CalcViewModel) => void]
}>()

const newParamName = ref('')
const newParamVal = ref('')
const newParamIsVar = ref(true)
const newOutCol = ref('')
const newOutType = ref('NVARCHAR')

const tfc = computed<TableFunctionConfig>(() => props.node.tableFunctionConfig || {
  schemaName: '',
  functionName: '',
  parameterMappings: []
})

function updateTf(updater: (cfg: TableFunctionConfig, nodeDraft: CalcViewNode) => void, desc = 'Update Table Function') {
  emit('mutate', desc, (draft) => {
    const n = draft.calculationViews.find(x => x.id === props.node.id)
    if (!n) return
    if (!n.tableFunctionConfig) {
      n.tableFunctionConfig = { schemaName: '', functionName: '', parameterMappings: [] }
    }
    updater(n.tableFunctionConfig, n)
  })
}

function addParamMapping() {
  const p = newParamName.value.trim()
  if (!p) return
  updateTf((cfg) => {
    cfg.parameterMappings.push({ paramName: p, value: newParamVal.value.trim(), isVariable: newParamIsVar.value })
  }, `Map function parameter ${p}`)
  newParamName.value = ''
  newParamVal.value = ''
}

function addReturnCol() {
  const name = newOutCol.value.trim()
  if (!name) return
  updateTf((_cfg, n) => {
    if (!n.outputColumns.some(c => c.id === name)) {
      n.outputColumns.push({ id: name, name, dataType: newOutType.value })
    }
  }, `Add return column ${name}`)
  newOutCol.value = ''
}
</script>

<template>
  <div class="tf-tab">
    <div class="field">
      <div class="lbl-row">
        <label>SQLScript Table Function</label>
        <ui5-button design="Transparent" @click="emit('pick-function')">Browse...</ui5-button>
      </div>
      <ui5-input
        :value="tfc.functionName"
        placeholder="e.g. my_namespace::get_sales_fn"
        @change="(e: any) => updateTf(c => c.functionName = e.target.value.trim())"
      />
    </div>

    <div class="field">
      <label>Schema (optional)</label>
      <ui5-input
        :value="tfc.schemaName"
        placeholder="Default container schema"
        @change="(e: any) => updateTf(c => c.schemaName = e.target.value.trim())"
      />
    </div>

    <div v-if="node.inputs.length > 0" class="sub-box">
      <div class="box-title">Tabular Input Parameters</div>
      <div v-for="(inp, idx) in node.inputs" :key="inp.node" class="param-row">
        <span class="mono">{{ inp.node }} &rarr;</span>
        <ui5-input
          :value="inp.tableParameterName || ''"
          placeholder="Table parameter name..."
          @change="(e: any) => updateTf((_c, n) => { if (n.inputs[idx]) n.inputs[idx].tableParameterName = e.target.value.trim() || undefined })"
        />
      </div>
    </div>

    <div class="sub-box">
      <div class="box-title">Scalar Parameter Mappings</div>
      <div v-for="(pm, idx) in tfc.parameterMappings" :key="pm.paramName" class="param-row">
        <span class="mono">{{ pm.paramName }} &larr; {{ pm.isVariable ? `$$${pm.value}$$` : `'${pm.value}'` }}</span>
        <button class="rm-btn" @click="updateTf(c => c.parameterMappings.splice(idx, 1))">&times;</button>
      </div>
      <div class="add-row">
        <ui5-input :value="newParamName" placeholder="Function Param" @input="(e: any) => newParamName = e.target.value" />
        <ui5-input :value="newParamVal" :placeholder="newParamIsVar ? 'View IP Name' : 'Constant'" @input="(e: any) => newParamVal = e.target.value" />
        <ui5-checkbox :checked="newParamIsVar" text="IP" @change="(e: any) => newParamIsVar = e.target.checked" />
        <ui5-button @click="addParamMapping">+ Map</ui5-button>
      </div>
    </div>

    <div class="sub-box">
      <div class="box-title">Return Columns ({{ node.outputColumns.length }})</div>
      <div v-for="col in node.outputColumns" :key="col.id" class="param-row">
        <span class="mono">{{ col.id }} <small>({{ col.dataType }})</small></span>
        <button class="rm-btn" @click="updateTf((_c, n) => n.outputColumns = n.outputColumns.filter(x => x.id !== col.id))">&times;</button>
      </div>
      <div class="add-row">
        <ui5-input :value="newOutCol" placeholder="Return Column" @input="(e: any) => newOutCol = e.target.value" />
        <ui5-select @change="(e: any) => newOutType = e.detail.selectedOption.value">
          <ui5-option v-for="dt in HANA_DATA_TYPES" :key="dt" :value="dt" :selected="newOutType === dt">{{ dt }}</ui5-option>
        </ui5-select>
        <ui5-button @click="addReturnCol">+ Add</ui5-button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tf-tab { padding: 12px; display: flex; flex-direction: column; gap: 10px; font-size: 11px; }
.field { display: flex; flex-direction: column; gap: 3px; }
.lbl-row { display: flex; justify-content: space-between; align-items: center; }
.field label { font-size: 10px; font-weight: 600; color: var(--sapContent_LabelColor, #666); }
.field ui5-input { width: 100%; }
.sub-box { border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); border-radius: 6px; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.box-title { font-size: 10px; font-weight: 700; text-transform: uppercase; color: var(--sapContent_LabelColor, #666); }
.param-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 3px 6px; background: var(--sapButton_Lite_Background, #f5f6f7); border-radius: 4px; }
.add-row { display: flex; gap: 4px; align-items: center; flex-wrap: wrap; }
.add-row ui5-input, .add-row ui5-select { flex: 1; min-width: 80px; }
.mono { font-family: monospace; }
.rm-btn { border: none; background: transparent; cursor: pointer; }
</style>
