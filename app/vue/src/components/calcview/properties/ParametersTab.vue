<script setup lang="ts">
import { ref, computed } from 'vue'
import type { CalcViewModel, Variable } from '../../../services/calcview/types'
import { HANA_DATA_TYPES } from '../../../services/calcview/nodeTypes'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/Option.js'
import '@ui5/webcomponents/dist/CheckBox.js'

const props = defineProps<{
  model: CalcViewModel
}>()

const emit = defineEmits<{
  'add-variable': [variable: Variable]
  'remove-variable': [variableId: string]
  'update-variable': [variableId: string, updates: Partial<Variable>]
  'mutate': [description: string, fn: (draft: CalcViewModel) => void]
}>()

const selectedVarId = ref<string | null>(props.model.localVariables[0]?.id ?? null)
const mapTargetSource = ref('')
const mapChildParam = ref('')
const mapLocalVar = ref('')

const selectedVar = computed(() =>
  props.model.localVariables.find(v => v.id === selectedVarId.value) ?? null
)

function addNew(isParam: boolean) {
  const prefix = isParam ? 'IP_' : 'VAR_'
  let idx = 1
  while (props.model.localVariables.some(v => v.id === `${prefix}${idx}`)) idx++
  const id = `${prefix}${idx}`
  emit('add-variable', {
    id,
    name: id,
    isParameter: isParam,
    dataType: 'NVARCHAR',
    length: 20,
    selectionType: 'single'
  })
  selectedVarId.value = id
}

function remove(id: string) {
  emit('remove-variable', id)
  if (selectedVarId.value === id) selectedVarId.value = null
}

function updateField(field: keyof Variable, value: any) {
  if (!selectedVarId.value) return
  if (field === 'name') {
    const trimmed = String(value || '').trim()
    if (!trimmed) return
    emit('update-variable', selectedVarId.value, { id: trimmed, name: trimmed })
    selectedVarId.value = trimmed
    return
  }
  emit('update-variable', selectedVarId.value, { [field]: value })
}

function addVarMapping() {
  const ds = mapTargetSource.value.trim()
  const child = mapChildParam.value.trim()
  const local = mapLocalVar.value.trim()
  if (!ds || !child || !local) return
  emit('mutate', `Map parameter ${local} → ${ds}.${child}`, (draft) => {
    draft.variableMappings.push({
      nodeId: ds,
      sourceVariable: child,
      targetVariable: local
    })
  })
  mapChildParam.value = ''
}

function removeVarMapping(idx: number) {
  emit('mutate', 'Remove parameter mapping', (draft) => {
    draft.variableMappings.splice(idx, 1)
  })
}
</script>

<template>
  <div class="parameters-tab">
    <div class="var-list">
      <div class="list-header">
        <span>Parameters &amp; Variables ({{ model.localVariables.length }})</span>
        <div class="hdr-btns">
          <ui5-button design="Emphasized" @click="addNew(true)">+ Input Param</ui5-button>
          <ui5-button design="Transparent" @click="addNew(false)">+ Variable</ui5-button>
        </div>
      </div>
      <div
        v-for="v in model.localVariables"
        :key="v.id"
        class="var-item"
        :class="{ selected: selectedVarId === v.id }"
        @click="selectedVarId = v.id"
      >
        <span class="kind-pill">{{ v.isParameter === false ? 'VAR' : 'IP' }}</span>
        <span class="var-name">{{ v.name }}</span>
        <span class="var-type">{{ v.dataType }}{{ v.length ? `(${v.length})` : '' }}</span>
        <ui5-button design="Transparent" icon="decline" @click.stop="remove(v.id)" />
      </div>
      <div v-if="model.localVariables.length === 0" class="empty">No input parameters or variables defined</div>
    </div>

    <div v-if="selectedVar" class="var-detail">
      <div class="detail-row">
        <label>Name</label>
        <ui5-input :value="selectedVar.name" @change="(e: any) => updateField('name', e.target.value)" />
      </div>
      <div class="detail-row">
        <label>Label</label>
        <ui5-input :value="selectedVar.description || ''" placeholder="Prompt label..." @change="(e: any) => updateField('description', e.target.value)" />
      </div>
      <div class="detail-row">
        <label>Type</label>
        <ui5-select @change="(e: any) => updateField('dataType', e.detail.selectedOption.value)">
          <ui5-option v-for="dt in HANA_DATA_TYPES" :key="dt" :value="dt" :selected="selectedVar.dataType === dt">{{ dt }}</ui5-option>
        </ui5-select>
      </div>
      <div class="detail-row">
        <label>Length / Scale</label>
        <ui5-input type="Number" :value="selectedVar.length !== undefined ? String(selectedVar.length) : ''" placeholder="Len" @change="(e: any) => updateField('length', e.target.value ? Number(e.target.value) : undefined)" />
        <ui5-input type="Number" :value="selectedVar.scale !== undefined ? String(selectedVar.scale) : ''" placeholder="Scale" @change="(e: any) => updateField('scale', e.target.value ? Number(e.target.value) : undefined)" />
      </div>
      <div class="detail-row">
        <label>Domain</label>
        <ui5-select @change="(e: any) => updateField('valueDomain', e.detail.selectedOption.value)">
          <ui5-option value="empty" :selected="!selectedVar.valueDomain || selectedVar.valueDomain === 'empty'">Direct / Empty</ui5-option>
          <ui5-option value="AttributeValue" :selected="selectedVar.valueDomain === 'AttributeValue'">Column Value Help</ui5-option>
          <ui5-option value="Currency" :selected="selectedVar.valueDomain === 'Currency'">Currency</ui5-option>
          <ui5-option value="UnitOfMeasure" :selected="selectedVar.valueDomain === 'UnitOfMeasure'">Unit of Measure</ui5-option>
          <ui5-option value="Date" :selected="selectedVar.valueDomain === 'Date'">Calendar Date</ui5-option>
          <ui5-option value="StaticList" :selected="selectedVar.valueDomain === 'StaticList'">Static List</ui5-option>
        </ui5-select>
      </div>
      <div v-if="selectedVar.valueDomain === 'AttributeValue'" class="detail-row">
        <label>Ref Column</label>
        <ui5-input :value="selectedVar.referenceColumn || ''" placeholder="Attribute ID..." @change="(e: any) => updateField('referenceColumn', e.target.value)" />
      </div>
      <div class="detail-row">
        <label>Selection</label>
        <ui5-select @change="(e: any) => updateField('selectionType', e.detail.selectedOption.value)">
          <ui5-option value="single" :selected="!selectedVar.selectionType || selectedVar.selectionType === 'single'">Single Value</ui5-option>
          <ui5-option value="interval" :selected="selectedVar.selectionType === 'interval'">Interval</ui5-option>
          <ui5-option value="range" :selected="selectedVar.selectionType === 'range'">Range</ui5-option>
        </ui5-select>
      </div>
      <div class="detail-row">
        <label>Default</label>
        <ui5-input :value="selectedVar.defaultValue || ''" placeholder="Default value or SQL..." @change="(e: any) => updateField('defaultValue', e.target.value)" />
      </div>
      <div class="checks-row">
        <ui5-checkbox :checked="Boolean(selectedVar.mandatory)" text="Mandatory" @change="(e: any) => updateField('mandatory', e.target.checked)" />
        <ui5-checkbox :checked="Boolean(selectedVar.multiLine)" text="Multiple Entries" @change="(e: any) => updateField('multiLine', e.target.checked)" />
        <ui5-checkbox :checked="Boolean(selectedVar.isExpression)" text="Default is SQL" @change="(e: any) => updateField('isExpression', e.target.checked)" />
      </div>
    </div>

    <div class="mappings-box">
      <div class="list-header">
        <span>Parameter Mappings ({{ model.variableMappings.length }})</span>
      </div>
      <div v-for="(vm, idx) in model.variableMappings" :key="idx" class="vm-item">
        <span class="mono">{{ vm.targetVariable }} &rarr; {{ vm.nodeId }}.{{ vm.sourceVariable }}</span>
        <button class="rm-btn" @click="removeVarMapping(idx)">&times;</button>
      </div>
      <div class="vm-add">
        <ui5-select @change="(e: any) => mapTargetSource = e.detail.selectedOption.value">
          <ui5-option value="">Target DataSource...</ui5-option>
          <ui5-option v-for="ds in model.dataSources" :key="ds.id" :value="ds.id">{{ ds.id }}</ui5-option>
        </ui5-select>
        <ui5-input :value="mapChildParam" placeholder="Child IP..." @input="(e: any) => mapChildParam = e.target.value" />
        <ui5-select @change="(e: any) => mapLocalVar = e.detail.selectedOption.value">
          <ui5-option value="">Local IP...</ui5-option>
          <ui5-option v-for="v in model.localVariables" :key="v.id" :value="v.id">{{ v.id }}</ui5-option>
        </ui5-select>
        <ui5-button @click="addVarMapping">Map</ui5-button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.parameters-tab { padding: 10px; display: flex; flex-direction: column; gap: 10px; font-size: 11px; }
.var-list, .mappings-box { border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); border-radius: 6px; overflow: hidden; }
.list-header { padding: 6px 10px; background: var(--sapList_HeaderBackground, #f2f2f2); border-bottom: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); font-size: 11px; font-weight: 600; display: flex; justify-content: space-between; align-items: center; }
.hdr-btns { display: flex; gap: 4px; }
.var-item { padding: 5px 10px; border-bottom: 1px solid var(--sapList_BorderColor, #e5e5e5); display: flex; align-items: center; gap: 6px; cursor: pointer; }
.var-item.selected { background: var(--sapInformationBackground, #e5f0fa); }
.kind-pill { font-size: 9px; font-weight: 700; padding: 1px 4px; border-radius: 3px; background: var(--sapButton_Lite_Background, #eee); }
.var-name { font-weight: 500; }
.var-type { color: var(--sapContent_LabelColor, #666); margin-left: auto; font-size: 10px; }
.empty { padding: 10px; color: var(--sapContent_LabelColor, #666); }
.var-detail { display: flex; flex-direction: column; gap: 6px; padding: 8px; border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); border-radius: 6px; }
.detail-row { display: flex; align-items: center; gap: 6px; }
.detail-row label { width: 68px; color: var(--sapContent_LabelColor, #666); font-size: 10px; flex-shrink: 0; }
.detail-row ui5-input, .detail-row ui5-select { flex: 1; min-width: 60px; }
.checks-row { display: flex; flex-wrap: wrap; gap: 6px; }
.vm-item { display: flex; justify-content: space-between; padding: 5px 10px; border-bottom: 1px solid var(--sapList_BorderColor, #e5e5e5); }
.vm-add { padding: 6px; display: flex; flex-wrap: wrap; gap: 4px; }
.vm-add ui5-select, .vm-add ui5-input { flex: 1; min-width: 90px; }
.mono { font-family: monospace; font-size: 10px; }
.rm-btn { border: none; background: transparent; cursor: pointer; }
</style>
