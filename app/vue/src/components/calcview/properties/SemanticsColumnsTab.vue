<script setup lang="ts">
import { ref, computed } from 'vue'
import CodeExpressionEditor from '../common/CodeExpressionEditor.vue'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/CheckBox.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/Option.js'
import '@ui5/webcomponents/dist/Dialog.js'
import type { CalcViewModel, LogicalModel, Column, CalculatedColumn, MeasureConversion } from '../../../services/calcview/types'
import { HANA_DATA_TYPES, AGGREGATION_TYPES } from '../../../services/calcview/nodeTypes'

const props = defineProps<{
  logicalModel: LogicalModel
  model: CalcViewModel
}>()

const emit = defineEmits<{
  'update-column': [collection: 'attributes' | 'baseMeasures', columnId: string, updates: Partial<Column>]
  'sync-root': []
  'mutate': [description: string, fn: (draft: CalcViewModel) => void]
}>()

interface DisplayColumn {
  id: string
  name: string
  sourceColumn?: string
  label: string
  isKey: boolean
  semanticType: 'attribute' | 'measure'
  semanticSubType?: string
  descriptionColumnName?: string
  aggregationType: string
  hidden: boolean
  maskingExpression?: string
  conversion?: MeasureConversion
  collection: 'attributes' | 'baseMeasures'
}

const activeSubSection = ref<'base' | 'calculated'>('base')
const expandedDetailId = ref<string | null>(null)
const showAddColForm = ref(false)
const newColId = ref('')
const newColKind = ref<'attribute' | 'measure'>('attribute')

// Calculated Semantics columns editor state
const selectedCalcKey = ref<string | null>(null)

const columns = computed<DisplayColumn[]>(() => {
  const result: DisplayColumn[] = []
  for (const a of props.logicalModel.attributes) {
    result.push({
      id: a.id,
      name: a.name,
      sourceColumn: a.sourceColumn,
      label: a.label || '',
      isKey: Boolean(a.isKey),
      semanticType: 'attribute',
      semanticSubType: a.semanticSubType,
      descriptionColumnName: a.descriptionColumnName,
      aggregationType: '',
      hidden: Boolean(a.hidden),
      maskingExpression: a.maskingExpression,
      collection: 'attributes'
    })
  }
  for (const m of props.logicalModel.baseMeasures) {
    result.push({
      id: m.id,
      name: m.name,
      sourceColumn: m.sourceColumn,
      label: m.label || '',
      isKey: false,
      semanticType: 'measure',
      semanticSubType: m.semanticSubType,
      aggregationType: m.aggregationType || 'sum',
      hidden: Boolean(m.hidden),
      maskingExpression: m.maskingExpression,
      conversion: m.conversion,
      collection: 'baseMeasures'
    })
  }
  return result
})

const calcItems = computed(() => [
  ...props.logicalModel.calculatedAttributes.map(ca => ({ ...ca, kind: 'attribute' as const, key: `attr:${ca.id}` })),
  ...props.logicalModel.calculatedMeasures.map(cm => ({ ...cm, kind: 'measure' as const, key: `meas:${cm.id}` }))
])

const selectedCalc = computed(() =>
  calcItems.value.find(c => c.key === selectedCalcKey.value) ?? null
)

function generateLabels() {
  emit('mutate', 'Generate column labels', (draft) => {
    const humanize = (s: string) =>
      s.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, ch => ch.toUpperCase())
    for (const a of draft.logicalModel.attributes) {
      if (!a.label || a.label === a.id) a.label = humanize(a.id)
    }
    for (const m of draft.logicalModel.baseMeasures) {
      if (!m.label || m.label === m.id) m.label = humanize(m.id)
    }
  })
}

function addBaseColumn() {
  const id = newColId.value.trim()
  if (!id) return
  emit('mutate', `Add Semantics ${newColKind.value} ${id}`, (draft) => {
    if (newColKind.value === 'measure' && draft.dataCategory !== 'DIMENSION') {
      if (!draft.logicalModel.baseMeasures.some(m => m.id === id)) {
        draft.logicalModel.baseMeasures.push({
          id, name: id, dataType: 'DECIMAL', semanticType: 'measure', aggregationType: 'sum', label: id
        })
      }
    } else {
      if (!draft.logicalModel.attributes.some(a => a.id === id)) {
        draft.logicalModel.attributes.push({
          id, name: id, dataType: 'NVARCHAR', semanticType: 'attribute', label: id
        })
      }
    }
  })
  newColId.value = ''
  showAddColForm.value = false
}

function switchSemanticRole(col: DisplayColumn, newRole: 'attribute' | 'measure') {
  if (col.semanticType === newRole) return
  emit('mutate', `Convert ${col.id} to ${newRole}`, (draft) => {
    if (newRole === 'measure') {
      const idx = draft.logicalModel.attributes.findIndex(a => a.id === col.id)
      if (idx >= 0) {
        const [removed] = draft.logicalModel.attributes.splice(idx, 1)
        draft.logicalModel.baseMeasures.push({
          ...removed,
          isKey: false,
          semanticType: 'measure',
          aggregationType: 'sum'
        })
      }
    } else {
      const idx = draft.logicalModel.baseMeasures.findIndex(m => m.id === col.id)
      if (idx >= 0) {
        const [removed] = draft.logicalModel.baseMeasures.splice(idx, 1)
        draft.logicalModel.attributes.push({
          ...removed,
          semanticType: 'attribute',
          aggregationType: undefined
        })
      }
    }
  })
}

function removeBaseColumn(col: DisplayColumn) {
  emit('mutate', `Remove ${col.id} from Semantics`, (draft) => {
    draft.logicalModel[col.collection] = draft.logicalModel[col.collection].filter(c => c.id !== col.id)
  })
}

function setConversion(col: DisplayColumn, conv: MeasureConversion | undefined) {
  emit('update-column', 'baseMeasures', col.id, { conversion: conv })
}

function toggleConversionEnabled(col: DisplayColumn, type: 'none' | 'currency' | 'unit') {
  if (type === 'none') {
    setConversion(col, undefined)
    return
  }
  setConversion(col, {
    type,
    sourceUnit: type === 'currency' ? 'CURRENCY' : 'UNIT',
    sourceUnitIsColumn: true,
    targetUnit: type === 'currency' ? 'EUR' : 'KG',
    targetUnitIsParameter: false,
    exchangeRateType: 'M',
    uponFailure: 'FAIL'
  })
}

function addSemanticsCalc(kind: 'attribute' | 'measure' | 'counter') {
  emit('mutate', `Add Semantics calculated ${kind}`, (draft) => {
    if (kind === 'attribute') {
      const idx = draft.logicalModel.calculatedAttributes.length + 1
      const id = `CA_${idx}`
      draft.logicalModel.calculatedAttributes.push({
        id, name: id, dataType: 'NVARCHAR', length: 100, expression: '', expressionLanguage: 'SQL', label: id
      })
      selectedCalcKey.value = `attr:${id}`
    } else {
      const idx = draft.logicalModel.calculatedMeasures.length + 1
      const id = kind === 'counter' ? `COUNTER_${idx}` : `CM_${idx}`
      draft.logicalModel.calculatedMeasures.push({
        id,
        name: id,
        dataType: kind === 'counter' ? 'INTEGER' : 'DECIMAL',
        length: kind === 'counter' ? undefined : 15,
        scale: kind === 'counter' ? undefined : 2,
        aggregationType: 'sum',
        calculatedMeasureType: kind === 'counter' ? 'counter' : 'regular',
        expression: kind === 'counter' ? '1' : '',
        expressionLanguage: 'SQL',
        label: id
      })
      selectedCalcKey.value = `meas:${id}`
    }
  })
}

function updateSemanticsCalc(item: { id: string; kind: 'attribute' | 'measure' }, patch: Partial<CalculatedColumn>) {
  emit('mutate', `Update calculated ${item.kind} ${item.id}`, (draft) => {
    const list = item.kind === 'attribute' ? draft.logicalModel.calculatedAttributes : draft.logicalModel.calculatedMeasures
    const found = list.find(x => x.id === item.id)
    if (found) {
      const newId = patch.id || patch.name
      Object.assign(found, patch)
      if (newId && newId !== item.id) {
        found.id = newId
        found.name = newId
        selectedCalcKey.value = `${item.kind === 'attribute' ? 'attr' : 'meas'}:${newId}`
      }
    }
  })
}

function removeSemanticsCalc(item: { id: string; kind: 'attribute' | 'measure' }) {
  emit('mutate', `Remove calculated ${item.kind} ${item.id}`, (draft) => {
    if (item.kind === 'attribute') {
      draft.logicalModel.calculatedAttributes = draft.logicalModel.calculatedAttributes.filter(x => x.id !== item.id)
    } else {
      draft.logicalModel.calculatedMeasures = draft.logicalModel.calculatedMeasures.filter(x => x.id !== item.id)
    }
  })
  selectedCalcKey.value = null
}
</script>

<template>
  <div class="semantics-columns-tab">
    <div class="sub-nav">
      <button class="sub-tab" :class="{ active: activeSubSection === 'base' }" @click="activeSubSection = 'base'">
        Output ({{ columns.length }})
      </button>
      <button class="sub-tab" :class="{ active: activeSubSection === 'calculated' }" @click="activeSubSection = 'calculated'">
        Calculated ({{ calcItems.length }})
      </button>
    </div>

    <template v-if="activeSubSection === 'base'">
      <div class="sem-toolbar">
        <ui5-button design="Emphasized" @click="emit('sync-root')">Sync from Root</ui5-button>
        <ui5-button design="Transparent" @click="generateLabels">Labels</ui5-button>
        <ui5-button design="Transparent" @click="showAddColForm = !showAddColForm">+ Column</ui5-button>
      </div>

      <div v-if="showAddColForm" class="add-col-bar">
        <ui5-input :value="newColId" placeholder="COLUMN_ID" @input="(e: any) => newColId = e.target.value" />
        <ui5-select @change="(e: any) => newColKind = e.detail.selectedOption.value">
          <ui5-option value="attribute" selected>Attribute</ui5-option>
          <ui5-option v-if="model.dataCategory !== 'DIMENSION'" value="measure">Measure</ui5-option>
        </ui5-select>
        <ui5-button design="Emphasized" @click="addBaseColumn">Add</ui5-button>
      </div>

      <div class="column-table">
        <div class="table-header">
          <span>Key</span>
          <span>Column</span>
          <span>Label</span>
          <span>Role</span>
          <span>Aggr</span>
          <span>Hide</span>
          <span />
        </div>

        <template v-for="col in columns" :key="col.id">
          <div class="table-row" :class="{ 'measure-row': col.semanticType === 'measure' }">
            <input
              type="checkbox"
              :disabled="col.semanticType === 'measure'"
              :checked="col.isKey"
              title="Key Attribute"
              @change="(e: any) => emit('update-column', 'attributes', col.id, { isKey: e.target.checked })"
            />
            <span class="col-name" :title="col.id">{{ col.name }}</span>
            <input
              class="compact-input"
              :value="col.label"
              placeholder="Label..."
              @change="(e: any) => emit('update-column', col.collection, col.id, { label: e.target.value })"
            />
            <select
              class="compact-select"
              :value="col.semanticType"
              :disabled="model.dataCategory === 'DIMENSION'"
              @change="(e: any) => switchSemanticRole(col, e.target.value)"
            >
              <option value="attribute">Attr</option>
              <option value="measure">Meas</option>
            </select>
            <select
              v-if="col.semanticType === 'measure'"
              class="compact-select"
              :value="col.aggregationType"
              @change="(e: any) => emit('update-column', 'baseMeasures', col.id, { aggregationType: e.target.value })"
            >
              <option v-for="ag in AGGREGATION_TYPES" :key="ag" :value="ag">{{ ag.toUpperCase() }}</option>
            </select>
            <span v-else class="dash">&mdash;</span>

            <input
              type="checkbox"
              :checked="col.hidden"
              title="Hidden"
              @change="(e: any) => emit('update-column', col.collection, col.id, { hidden: e.target.checked })"
            />

            <div class="row-btns">
              <button
                class="mini-btn"
                :class="{ active: expandedDetailId === col.id || Boolean(col.maskingExpression || col.conversion || col.semanticSubType) }"
                title="Semantics, Masking & Conversion"
                @click="expandedDetailId = expandedDetailId === col.id ? null : col.id"
              >&#9881;</button>
              <button class="mini-btn danger" title="Remove" @click="removeBaseColumn(col)">&times;</button>
            </div>
          </div>

          <div v-if="expandedDetailId === col.id" class="detail-drawer">
            <div class="drawer-row">
              <label>Source Col:</label>
              <input
                class="compact-input"
                :value="col.sourceColumn || col.id"
                @change="(e: any) => emit('update-column', col.collection, col.id, { sourceColumn: e.target.value.trim() || undefined })"
              />
            </div>
            <div class="drawer-row">
              <label>Semantic Type:</label>
              <select
                class="compact-select"
                :value="col.semanticSubType || ''"
                @change="(e: any) => emit('update-column', col.collection, col.id, { semanticSubType: e.target.value || undefined })"
              >
                <option value="">(None)</option>
                <option value="currencyCode">Currency Code</option>
                <option value="unitOfMeasure">Unit of Measure</option>
                <option value="date">Date (YYYYMMDD)</option>
                <option value="date.businessDateFrom">Business Date From</option>
                <option value="date.businessDateTo">Business Date To</option>
                <option value="geolocation.longitude">Longitude</option>
                <option value="geolocation.latitude">Latitude</option>
              </select>
            </div>
            <div v-if="col.semanticType === 'attribute'" class="drawer-row">
              <label>Label Column:</label>
              <select
                class="compact-select"
                :value="col.descriptionColumnName || ''"
                @change="(e: any) => emit('update-column', 'attributes', col.id, { descriptionColumnName: e.target.value || undefined })"
              >
                <option value="">(None)</option>
                <option v-for="a in logicalModel.attributes.filter(x => x.id !== col.id)" :key="a.id" :value="a.id">{{ a.id }}</option>
              </select>
            </div>
            <div class="drawer-row">
              <label>Data Masking:</label>
              <input
                class="compact-input mono"
                :value="col.maskingExpression || ''"
                placeholder="e.g. LEFT(&quot;ACC&quot;, 4) || 'XXXX'"
                @change="(e: any) => emit('update-column', col.collection, col.id, { maskingExpression: e.target.value.trim() || undefined })"
              />
            </div>

            <template v-if="col.semanticType === 'measure'">
              <div class="drawer-row">
                <label>Conversion:</label>
                <select
                  class="compact-select"
                  :value="col.conversion?.type || 'none'"
                  @change="(e: any) => toggleConversionEnabled(col, e.target.value)"
                >
                  <option value="none">None</option>
                  <option value="currency">Currency Conversion</option>
                  <option value="unit">Unit Conversion</option>
                </select>
              </div>
              <div v-if="col.conversion" class="conv-grid">
                <input
                  class="compact-input"
                  :value="col.conversion.sourceUnit"
                  placeholder="Source Currency/Unit or Col"
                  @change="(e: any) => setConversion(col, { ...col.conversion!, sourceUnit: e.target.value })"
                />
                <input
                  class="compact-input"
                  :value="col.conversion.targetUnit"
                  placeholder="Target (e.g. EUR or IP_CURR)"
                  @change="(e: any) => setConversion(col, { ...col.conversion!, targetUnit: e.target.value })"
                />
                <label class="tiny-chk">
                  <input
                    type="checkbox"
                    :checked="Boolean(col.conversion.targetUnitIsParameter)"
                    @change="(e: any) => setConversion(col, { ...col.conversion!, targetUnitIsParameter: e.target.checked })"
                  /> Target is IP
                </label>
                <input
                  v-if="col.conversion.type === 'currency'"
                  class="compact-input"
                  :value="col.conversion.referenceDate || ''"
                  placeholder="Ref Date / Column"
                  @change="(e: any) => setConversion(col, { ...col.conversion!, referenceDate: e.target.value || undefined })"
                />
              </div>
            </template>
          </div>
        </template>

        <div v-if="columns.length === 0" class="empty">
          No output columns yet. Click <strong>Sync from Root</strong> to populate from the top graph node.
        </div>
      </div>
    </template>

    <template v-else>
      <div class="sem-toolbar">
        <ui5-button design="Transparent" @click="addSemanticsCalc('attribute')">+ Calc Attribute</ui5-button>
        <ui5-button v-if="model.dataCategory !== 'DIMENSION'" design="Emphasized" @click="addSemanticsCalc('measure')">+ Calc Measure</ui5-button>
        <ui5-button v-if="model.dataCategory !== 'DIMENSION'" design="Transparent" @click="addSemanticsCalc('counter')">+ Counter</ui5-button>
      </div>

      <div class="calc-chips">
        <div
          v-for="item in calcItems"
          :key="item.key"
          class="calc-chip"
          :class="{ selected: selectedCalcKey === item.key }"
          @click="selectedCalcKey = item.key"
        >
          <span class="kind-dot" :class="item.kind" />
          <span>{{ item.id }}</span>
          <button class="mini-btn danger" @click.stop="removeSemanticsCalc(item)">&times;</button>
        </div>
      </div>

      <div v-if="selectedCalc" class="calc-editor">
        <div class="drawer-row">
          <label>Name:</label>
          <input
            class="compact-input"
            :value="selectedCalc.id"
            @change="(e: any) => updateSemanticsCalc(selectedCalc!, { id: e.target.value.trim(), name: e.target.value.trim() })"
          />
        </div>
        <div class="drawer-row">
          <label>Label:</label>
          <input
            class="compact-input"
            :value="selectedCalc.label || ''"
            @change="(e: any) => updateSemanticsCalc(selectedCalc!, { label: e.target.value })"
          />
        </div>
        <div class="drawer-row">
          <label>Type:</label>
          <select
            class="compact-select"
            :value="selectedCalc.dataType"
            @change="(e: any) => updateSemanticsCalc(selectedCalc!, { dataType: e.target.value })"
          >
            <option v-for="dt in HANA_DATA_TYPES" :key="dt" :value="dt">{{ dt }}</option>
          </select>
          <input
            class="compact-input"
            style="max-width:54px"
            placeholder="Len"
            :value="selectedCalc.length ?? ''"
            @change="(e: any) => updateSemanticsCalc(selectedCalc!, { length: e.target.value ? Number(e.target.value) : undefined })"
          />
          <input
            class="compact-input"
            style="max-width:54px"
            placeholder="Scale"
            :value="selectedCalc.scale ?? ''"
            @change="(e: any) => updateSemanticsCalc(selectedCalc!, { scale: e.target.value ? Number(e.target.value) : undefined })"
          />
        </div>
        <CodeExpressionEditor
          :model-value="selectedCalc.expression"
          language="sql"
          height="120px"
          placeholder='e.g. "REVENUE" - "COST"'
          @update:model-value="(val) => updateSemanticsCalc(selectedCalc!, { expression: val })"
        />
      </div>
      <div v-else class="empty">
        Select or add a Calculated Attribute, Calculated Measure, or Counter above.
      </div>
    </template>
  </div>
</template>

<style scoped>
.semantics-columns-tab { padding: 8px; display: flex; flex-direction: column; gap: 8px; font-size: 11px; }
.sub-nav { display: flex; border-bottom: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); }
.sub-tab { flex: 1; border: none; background: transparent; padding: 6px; font-size: 11px; font-weight: 600; cursor: pointer; color: var(--sapContent_LabelColor, #666); border-bottom: 2px solid transparent; }
.sub-tab.active { color: var(--sapSelectedColor, #0854a0); border-bottom-color: var(--sapSelectedColor, #0854a0); }
.sem-toolbar, .add-col-bar { display: flex; gap: 4px; align-items: center; flex-wrap: wrap; }
.add-col-bar ui5-input, .add-col-bar ui5-select { flex: 1; min-width: 80px; }
.table-header, .table-row {
  display: grid;
  grid-template-columns: 22px 1.2fr 1.1fr 56px 66px 26px 38px;
  gap: 4px;
  align-items: center;
  padding: 4px 6px;
}
.table-header {
  background: var(--sapList_HeaderBackground, #f2f2f2);
  border-bottom: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  font-weight: 600;
  font-size: 10px;
}
.table-row { border-bottom: 1px solid var(--sapList_BorderColor, #e5e5e5); }
.measure-row { background: var(--sapList_AlternatingBackground, #f9fafb); }
.col-name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.compact-input, .compact-select {
  width: 100%;
  box-sizing: border-box;
  font-size: 10px;
  padding: 2px 4px;
  border: 1px solid var(--sapField_BorderColor, #89919a);
  border-radius: 3px;
  background: var(--sapField_Background, #fff);
  color: var(--sapTextColor, #1d2d3e);
}
.mono { font-family: monospace; }
.dash { text-align: center; color: var(--sapContent_LabelColor, #666); }
.row-btns { display: flex; gap: 2px; }
.mini-btn { border: none; background: transparent; cursor: pointer; padding: 1px 3px; border-radius: 3px; color: var(--sapContent_LabelColor, #556b82); }
.mini-btn.active { color: var(--sapBrandColor, #0070f2); font-weight: 700; }
.mini-btn.danger:hover { color: var(--sapNegativeColor, #b00); }
.detail-drawer {
  padding: 8px 10px;
  background: var(--sapInformationBackground, #f0f6ff);
  border-bottom: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.drawer-row { display: flex; align-items: center; gap: 6px; }
.drawer-row label { width: 88px; font-size: 10px; color: var(--sapContent_LabelColor, #556b82); flex-shrink: 0; }
.conv-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin-top: 2px; }
.tiny-chk { font-size: 10px; display: flex; align-items: center; gap: 4px; }
.calc-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.calc-chip { display: flex; align-items: center; gap: 5px; padding: 3px 8px; border: 1px solid var(--sapGroup_ContentBorderColor, #ccc); border-radius: 14px; cursor: pointer; }
.calc-chip.selected { border-color: var(--sapSelectedColor, #0854a0); background: var(--sapInformationBackground, #e5f0fa); }
.kind-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--sapChart_OrderedColor_6, #0854a0); }
.kind-dot.measure { background: var(--sapChart_OrderedColor_2, #e8743b); }
.calc-editor { display: flex; flex-direction: column; gap: 6px; }
.empty { padding: 14px; text-align: center; color: var(--sapContent_LabelColor, #666); }
</style>
