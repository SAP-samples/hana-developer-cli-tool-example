<script setup lang="ts">
import { ref, computed } from 'vue'
import CodeExpressionEditor from '../common/CodeExpressionEditor.vue'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/Option.js'
import '@ui5/webcomponents/dist/Dialog.js'
import type { CalcViewModel, LogicalModel, RestrictedMeasure, RestrictionFilter } from '../../../services/calcview/types'

const props = defineProps<{
  logicalModel: LogicalModel
}>()

const emit = defineEmits<{
  'add-restricted-measure': [measure: RestrictedMeasure]
  'remove-restricted-measure': [measureId: string]
  'mutate': [description: string, fn: (draft: CalcViewModel) => void]
}>()

const showDialog = ref(false)
const editingId = ref<string | null>(null)
const formId = ref('')
const formLabel = ref('')
const formBaseMeasure = ref('')
const formMode = ref<'structured' | 'sql'>('structured')
const formSqlExpr = ref('')
const formFilters = ref<RestrictionFilter[]>([])

const availableMeasures = computed(() => props.logicalModel.baseMeasures)
const availableAttributes = computed(() => props.logicalModel.attributes)

function openAddDialog() {
  editingId.value = null
  formId.value = ''
  formLabel.value = ''
  formBaseMeasure.value = availableMeasures.value[0]?.id || ''
  formMode.value = 'structured'
  formSqlExpr.value = ''
  formFilters.value = [{ attributeName: availableAttributes.value[0]?.id || '', operator: '=', values: [''] }]
  showDialog.value = true
}

function openEditDialog(rm: RestrictedMeasure) {
  editingId.value = rm.id
  formId.value = rm.id
  formLabel.value = rm.label || ''
  formBaseMeasure.value = rm.baseMeasure
  formMode.value = rm.restrictionExpression ? 'sql' : 'structured'
  formSqlExpr.value = rm.restrictionExpression || ''
  formFilters.value = rm.restriction.map(r => ({ ...r, values: [...r.values] }))
  showDialog.value = true
}

function addFilter() {
  formFilters.value.push({ attributeName: '', operator: '=', values: [''] })
}

function confirmSave() {
  if (!formId.value.trim() || !formBaseMeasure.value) return
  const measure: RestrictedMeasure = {
    id: formId.value.trim(),
    name: formLabel.value.trim() || formId.value.trim(),
    baseMeasure: formBaseMeasure.value,
    label: formLabel.value.trim() || formId.value.trim(),
    restriction: formMode.value === 'structured'
      ? formFilters.value.filter(f => f.attributeName && f.values.some(Boolean))
      : [],
    restrictionExpression: formMode.value === 'sql' ? formSqlExpr.value.trim() : undefined
  }
  if (editingId.value) {
    emit('mutate', `Update restricted measure ${measure.id}`, (draft) => {
      const idx = draft.logicalModel.restrictedMeasures.findIndex(x => x.id === editingId.value)
      if (idx >= 0) draft.logicalModel.restrictedMeasures[idx] = measure
    })
  } else {
    emit('add-restricted-measure', measure)
  }
  showDialog.value = false
}
</script>

<template>
  <div class="restricted-measures-tab">
    <div class="tab-header">
      <span class="tab-title">Restricted Measures ({{ logicalModel.restrictedMeasures.length }})</span>
      <ui5-button design="Emphasized" @click="openAddDialog">+ Add</ui5-button>
    </div>

    <div class="measure-list">
      <div v-for="rm in logicalModel.restrictedMeasures" :key="rm.id" class="measure-item">
        <div class="measure-header">
          <span class="measure-name">{{ rm.id }}</span>
          <span class="measure-base">Base: {{ rm.baseMeasure }}</span>
          <ui5-button design="Transparent" icon="edit" @click="openEditDialog(rm)" />
          <ui5-button design="Transparent" icon="decline" @click="emit('remove-restricted-measure', rm.id)" />
        </div>
        <div class="measure-filters">
          <span v-if="rm.restrictionExpression" class="filter-chip">{{ rm.restrictionExpression }}</span>
          <span v-for="(filter, idx) in rm.restriction" :key="idx" class="filter-chip">
            {{ filter.attributeName }} {{ filter.operator }} {{ filter.values.join(', ') }}
          </span>
        </div>
      </div>
      <div v-if="logicalModel.restrictedMeasures.length === 0" class="empty">No restricted measures defined</div>
    </div>

    <ui5-dialog :open="showDialog" :header-text="editingId ? 'Edit Restricted Measure' : 'Add Restricted Measure'" @close="showDialog = false">
      <div class="add-dialog-content">
        <div class="form-row">
          <label>ID</label>
          <ui5-input :value="formId" placeholder="RM_AMOUNT_EMEA" @input="(e: any) => formId = e.target.value" />
        </div>
        <div class="form-row">
          <label>Label</label>
          <ui5-input :value="formLabel" placeholder="Display name" @input="(e: any) => formLabel = e.target.value" />
        </div>
        <div class="form-row">
          <label>Base Measure</label>
          <ui5-select @change="(e: any) => formBaseMeasure = e.detail.selectedOption.value">
            <ui5-option value="">Select measure...</ui5-option>
            <ui5-option v-for="m in availableMeasures" :key="m.id" :value="m.id" :selected="formBaseMeasure === m.id">{{ m.id }}</ui5-option>
          </ui5-select>
        </div>

        <div class="form-row">
          <label>Condition Mode</label>
          <ui5-select @change="(e: any) => formMode = e.detail.selectedOption.value">
            <ui5-option value="structured" :selected="formMode === 'structured'">Attribute Filter Rules</ui5-option>
            <ui5-option value="sql" :selected="formMode === 'sql'">SQL Restriction Expression</ui5-option>
          </ui5-select>
        </div>

        <div v-if="formMode === 'structured'" class="filters-section">
          <div class="filters-header">
            <span>Restrictions</span>
            <ui5-button design="Transparent" @click="addFilter">+ Filter</ui5-button>
          </div>
          <div v-for="(filter, idx) in formFilters" :key="idx" class="filter-row">
            <ui5-select @change="(e: any) => filter.attributeName = e.detail.selectedOption.value">
              <ui5-option value="">Attribute...</ui5-option>
              <ui5-option v-for="attr in availableAttributes" :key="attr.id" :value="attr.id" :selected="filter.attributeName === attr.id">{{ attr.id }}</ui5-option>
            </ui5-select>
            <ui5-select @change="(e: any) => filter.operator = e.detail.selectedOption.value">
              <ui5-option value="=" :selected="filter.operator === '='">=</ui5-option>
              <ui5-option value="!=" :selected="filter.operator === '!='">!=</ui5-option>
              <ui5-option value="IN" :selected="filter.operator === 'IN'">IN (comma-sep)</ui5-option>
              <ui5-option value="BETWEEN" :selected="filter.operator === 'BETWEEN'">BETWEEN (low,high)</ui5-option>
            </ui5-select>
            <ui5-input
              :value="filter.values.join(',')"
              placeholder="Value(s)"
              @input="(e: any) => filter.values = e.target.value.split(',').map((s: string) => s.trim())"
            />
            <ui5-button design="Transparent" icon="decline" @click="formFilters.splice(idx, 1)" />
          </div>
        </div>

        <div v-else class="filters-section">
          <CodeExpressionEditor
            :model-value="formSqlExpr"
            language="sql"
            height="100px"
            placeholder='e.g. "REGION" = &#39;EMEA&#39; AND "YEAR" = &#39;2026&#39;'
            @update:model-value="(val) => formSqlExpr = val"
          />
        </div>
      </div>
      <div slot="footer" class="dialog-footer">
        <ui5-button design="Emphasized" :disabled="!formId.trim() || !formBaseMeasure" @click="confirmSave">Save</ui5-button>
        <ui5-button design="Transparent" @click="showDialog = false">Cancel</ui5-button>
      </div>
    </ui5-dialog>
  </div>
</template>

<style scoped>
.restricted-measures-tab { padding: 8px; }
.tab-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.tab-title { font-size: 11px; font-weight: 600; color: var(--sapTextColor, #333); }
.measure-item { border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); border-radius: 6px; padding: 8px; margin-bottom: 6px; }
.measure-header { display: flex; align-items: center; gap: 6px; }
.measure-name { font-weight: 500; font-size: 12px; }
.measure-base { color: var(--sapContent_LabelColor, #666); font-size: 10px; margin-left: auto; }
.measure-filters { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.filter-chip { font-size: 10px; background: var(--sapWarningBackground, #fff3cd); padding: 2px 6px; border-radius: 4px; font-family: monospace; }
.empty { padding: 16px; text-align: center; color: var(--sapContent_LabelColor, #666); font-size: 11px; }
.add-dialog-content { padding: 16px; min-width: 460px; display: flex; flex-direction: column; gap: 10px; }
.form-row { display: flex; flex-direction: column; gap: 3px; }
.form-row label { font-size: 11px; color: var(--sapContent_LabelColor, #666); }
.form-row ui5-input, .form-row ui5-select { width: 100%; }
.filters-section { border-top: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); padding-top: 8px; }
.filters-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; font-size: 11px; font-weight: 600; }
.filter-row { display: flex; gap: 6px; align-items: center; margin-bottom: 4px; }
.filter-row ui5-select, .filter-row ui5-input { flex: 1; }
.dialog-footer { display: flex; gap: 8px; justify-content: flex-end; padding: 8px 16px; }
</style>
