<script setup lang="ts">
import '@ui5/webcomponents/dist/Label.js'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/Option.js'
import '@ui5/webcomponents/dist/CheckBox.js'
import type { CalcViewModel, DataCategory } from '../../../services/calcview/types'

const props = defineProps<{
  model: CalcViewModel
}>()

const emit = defineEmits<{
  'mutate': [description: string, fn: (draft: CalcViewModel) => void]
}>()

function setProp<K extends keyof CalcViewModel>(key: K, value: CalcViewModel[K], label: string) {
  if (props.model[key] === value) return
  emit('mutate', `Update ${label}`, (draft) => {
    draft[key] = value
    if (key === 'dataCategory') {
      if (value === 'DIMENSION') {
        draft.outputViewType = 'Projection'
        draft.dimensionType = draft.dimensionType || 'STANDARD'
        draft.starJoin = false
      } else if (value === 'CUBE' && !draft.starJoin) {
        draft.outputViewType = 'Aggregation'
      }
    }
  })
}
</script>

<template>
  <div class="view-properties">
    <div class="property-row">
      <ui5-label>View ID</ui5-label>
      <ui5-input
        :value="model.id"
        @change="(e: any) => { const v = e.target.value?.trim(); if (v) setProp('id', v, 'View ID') }"
      />
    </div>

    <div class="property-row">
      <ui5-label>Description</ui5-label>
      <ui5-input
        :value="model.description"
        placeholder="Calculation View description..."
        @change="(e: any) => setProp('description', e.target.value, 'Description')"
      />
    </div>

    <div class="property-row">
      <ui5-label>Data Category</ui5-label>
      <ui5-select @change="(e: any) => setProp('dataCategory', e.detail.selectedOption.value as DataCategory, 'Data Category')">
        <ui5-option value="CUBE" :selected="model.dataCategory === 'CUBE'">CUBE</ui5-option>
        <ui5-option value="DIMENSION" :selected="model.dataCategory === 'DIMENSION'">DIMENSION</ui5-option>
        <ui5-option value="DEFAULT" :selected="model.dataCategory === 'DEFAULT'">SQL Access Only (DEFAULT)</ui5-option>
      </ui5-select>
    </div>

    <div v-if="model.dataCategory === 'CUBE'" class="property-row">
      <ui5-checkbox
        :checked="Boolean(model.starJoin)"
        text="Enable Star Join"
        @change="(e: any) => setProp('starJoin', e.target.checked, 'Star Join')"
      />
    </div>

    <div v-if="model.dataCategory === 'DIMENSION'" class="property-row">
      <ui5-label>Dimension Type</ui5-label>
      <ui5-select @change="(e: any) => setProp('dimensionType', e.detail.selectedOption.value as any, 'Dimension Type')">
        <ui5-option value="STANDARD" :selected="!model.dimensionType || model.dimensionType === 'STANDARD'">STANDARD</ui5-option>
        <ui5-option value="TIME" :selected="model.dimensionType === 'TIME'">TIME</ui5-option>
      </ui5-select>
    </div>

    <div v-if="!model.starJoin" class="property-row">
      <ui5-label>Default Node Type</ui5-label>
      <ui5-select @change="(e: any) => setProp('outputViewType', e.detail.selectedOption.value as any, 'Default Node Type')">
        <ui5-option value="Aggregation" :selected="(model.outputViewType || (model.dataCategory === 'DIMENSION' ? 'Projection' : 'Aggregation')) === 'Aggregation'">Aggregation</ui5-option>
        <ui5-option value="Projection" :selected="model.outputViewType === 'Projection' || (!model.outputViewType && model.dataCategory === 'DIMENSION')">Projection</ui5-option>
      </ui5-select>
    </div>

    <div class="property-row">
      <ui5-label>Apply Privilege</ui5-label>
      <ui5-select @change="(e: any) => setProp('applyPrivilegeType', e.detail.selectedOption.value, 'Privilege Type')">
        <ui5-option value="NONE" :selected="!model.applyPrivilegeType || model.applyPrivilegeType === 'NONE'">NONE</ui5-option>
        <ui5-option value="SQL_ANALYTIC_PRIVILEGE" :selected="model.applyPrivilegeType === 'SQL_ANALYTIC_PRIVILEGE'">SQL Analytic Privilege</ui5-option>
        <ui5-option value="ANALYTIC_PRIVILEGE" :selected="model.applyPrivilegeType === 'ANALYTIC_PRIVILEGE'">Classical Analytic Privilege</ui5-option>
        <ui5-option value="STRUCTURED_FILTER" :selected="model.applyPrivilegeType === 'STRUCTURED_FILTER'">Structured Filter</ui5-option>
      </ui5-select>
    </div>

    <div class="property-row">
      <ui5-label>Default Client</ui5-label>
      <ui5-select @change="(e: any) => setProp('defaultClient', e.detail.selectedOption.value, 'Default Client')">
        <ui5-option value="$$client$$" :selected="!model.defaultClient || model.defaultClient === '$$client$$'">Session Client ($$client$$)</ui5-option>
        <ui5-option value="crossClient" :selected="model.defaultClient === 'crossClient'">Cross Client</ui5-option>
      </ui5-select>
    </div>

    <div class="property-row">
      <ui5-label>Visibility / Reporting</ui5-label>
      <ui5-select @change="(e: any) => setProp('visibility', e.detail.selectedOption.value as any, 'Visibility')">
        <ui5-option value="reportingEnabled" :selected="!model.visibility || model.visibility === 'reportingEnabled'">Reporting Enabled</ui5-option>
        <ui5-option value="internal" :selected="model.visibility === 'internal'">Internal (Hidden from BI)</ui5-option>
      </ui5-select>
    </div>

    <div class="property-row">
      <ui5-label>Cache Invalidation</ui5-label>
      <ui5-select @change="(e: any) => setProp('cacheInvalidationPeriod', e.detail.selectedOption.value as any, 'Cache Invalidation')">
        <ui5-option value="NONE" :selected="!model.cacheInvalidationPeriod || model.cacheInvalidationPeriod === 'NONE'">NONE</ui5-option>
        <ui5-option value="HOURLY" :selected="model.cacheInvalidationPeriod === 'HOURLY'">HOURLY</ui5-option>
        <ui5-option value="DAILY" :selected="model.cacheInvalidationPeriod === 'DAILY'">DAILY</ui5-option>
      </ui5-select>
    </div>

    <div class="property-row">
      <ui5-label>Data Masking Mode</ui5-label>
      <ui5-select @change="(e: any) => setProp('maskMode', e.detail.selectedOption.value as any, 'Mask Mode')">
        <ui5-option value="DEFAULT" :selected="!model.maskMode || model.maskMode === 'DEFAULT'">DEFAULT (Current User)</ui5-option>
        <ui5-option value="SESSIONUSER" :selected="model.maskMode === 'SESSIONUSER'">SESSIONUSER</ui5-option>
      </ui5-select>
    </div>

    <div class="property-row">
      <ui5-label>Union Pruning Config Table</ui5-label>
      <ui5-input
        :value="model.pruningTable || ''"
        placeholder="Optional pruning table name..."
        @change="(e: any) => setProp('pruningTable', e.target.value?.trim() || undefined, 'Pruning Table')"
      />
    </div>

    <div class="property-row">
      <ui5-checkbox
        :checked="Boolean(model.enforceSqlExecution)"
        text="Execute in SQL Engine"
        @change="(e: any) => setProp('enforceSqlExecution', e.target.checked, 'Execute in SQL Engine')"
      />
      <ui5-checkbox
        :checked="Boolean(model.deprecated)"
        text="Mark View as Deprecated"
        @change="(e: any) => setProp('deprecated', e.target.checked, 'Deprecated Flag')"
      />
    </div>

    <div v-if="model.deprecated" class="property-row">
      <ui5-label>Deprecation Note</ui5-label>
      <ui5-input
        :value="model.deprecationNote || ''"
        placeholder="Replacement view or note..."
        @change="(e: any) => setProp('deprecationNote', e.target.value, 'Deprecation Note')"
      />
    </div>
  </div>
</template>

<style scoped>
.view-properties {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.property-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.property-row ui5-input,
.property-row ui5-select {
  width: 100%;
}
</style>
