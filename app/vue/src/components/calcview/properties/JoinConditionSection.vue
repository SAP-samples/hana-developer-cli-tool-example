<script setup lang="ts">
import { ref, computed } from 'vue'
import type { CalcViewNode, CalcViewModel, JoinCondition, JoinType, JoinCardinality } from '../../../services/calcview/types'
import CodeExpressionEditor from '../common/CodeExpressionEditor.vue'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/Option.js'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/CheckBox.js'

const props = defineProps<{
  node: CalcViewNode
  model: CalcViewModel
}>()

const emit = defineEmits<{
  'add-condition': [condition: JoinCondition]
  'remove-condition': [index: number]
  'mutate': [description: string, fn: (draft: CalcViewModel) => void]
}>()

const showAddForm = ref(false)
const newLeftCol = ref('')
const newRightCol = ref('')
const newOperator = ref<'=' | '<' | '>' | '<=' | '>=' | '!='>('=')

const isNonEqui = computed(() => props.node.type === 'nonEquiJoin')

function getColsForInput(slot: number): string[] {
  if (props.node.inputs.length <= slot) return []
  const inputNode = props.node.inputs[slot].node
  const ds = props.model.dataSources.find(d => d.id === inputNode)
  if (ds && ds.columns.length > 0) return ds.columns.map(c => c.name)
  const cv = props.model.calculationViews.find(n => n.id === inputNode)
  if (cv) return [...cv.outputColumns.map(c => c.name), ...cv.calculatedColumns.map(c => c.name)]
  return []
}

const leftInputColumns = computed(() => getColsForInput(0))
const rightInputColumns = computed(() => getColsForInput(1))

function updateJoinProp(updates: Partial<NonNullable<CalcViewNode['joinConfig']>>, desc: string) {
  emit('mutate', desc, (draft) => {
    const n = draft.calculationViews.find(x => x.id === props.node.id)
    if (!n) return
    if (!n.joinConfig) {
      n.joinConfig = { joinType: 'inner', cardinality: '1..1', conditions: [] }
    }
    Object.assign(n.joinConfig, updates)
  })
}

function addCondition() {
  const left = newLeftCol.value.trim()
  const right = newRightCol.value.trim()
  if (left && right) {
    emit('add-condition', {
      leftColumn: left,
      rightColumn: right,
      operator: isNonEqui.value ? newOperator.value : '='
    })
    newLeftCol.value = ''
    newRightCol.value = ''
    showAddForm.value = false
  }
}
</script>

<template>
  <div class="join-condition-section">
    <div class="join-props-grid">
      <div class="prop-item">
        <label>Join Type</label>
        <ui5-select @change="(e: any) => updateJoinProp({ joinType: e.detail.selectedOption.value as JoinType }, 'Change Join Type')">
          <ui5-option value="inner" :selected="!node.joinConfig || node.joinConfig.joinType === 'inner'">Inner</ui5-option>
          <ui5-option value="leftOuter" :selected="node.joinConfig?.joinType === 'leftOuter'">Left Outer</ui5-option>
          <ui5-option value="rightOuter" :selected="node.joinConfig?.joinType === 'rightOuter'">Right Outer</ui5-option>
          <ui5-option value="fullOuter" :selected="node.joinConfig?.joinType === 'fullOuter'">Full Outer</ui5-option>
          <template v-if="!isNonEqui">
            <ui5-option value="referential" :selected="node.joinConfig?.joinType === 'referential'">Referential</ui5-option>
            <ui5-option value="textJoin" :selected="node.joinConfig?.joinType === 'textJoin'">Text Join</ui5-option>
            <ui5-option value="semi" :selected="node.joinConfig?.joinType === 'semi'">Left Semi</ui5-option>
            <ui5-option value="anti" :selected="node.joinConfig?.joinType === 'anti'">Left Anti</ui5-option>
          </template>
        </ui5-select>
      </div>
      <div class="prop-item">
        <label>Cardinality</label>
        <ui5-select @change="(e: any) => updateJoinProp({ cardinality: e.detail.selectedOption.value as JoinCardinality }, 'Change Cardinality')">
          <ui5-option value="1..1" :selected="!node.joinConfig || node.joinConfig.cardinality === '1..1'">1..1</ui5-option>
          <ui5-option value="1..N" :selected="node.joinConfig?.cardinality === '1..N'">1..N</ui5-option>
          <ui5-option value="N..1" :selected="node.joinConfig?.cardinality === 'N..1'">N..1</ui5-option>
          <ui5-option value="N..M" :selected="node.joinConfig?.cardinality === 'N..M'">N..M</ui5-option>
        </ui5-select>
      </div>
    </div>

    <div v-if="node.joinConfig?.joinType === 'textJoin'" class="lang-row">
      <label>Language Column (Right Table)</label>
      <ui5-input
        :value="node.joinConfig?.languageColumn || ''"
        placeholder="e.g. SPRAS or LANGUAGE"
        @change="(e: any) => updateJoinProp({ languageColumn: e.target.value?.trim() || undefined }, 'Set Language Column')"
      />
    </div>

    <div class="flags-row">
      <ui5-checkbox
        :checked="Boolean(node.joinConfig?.dynamic)"
        text="Dynamic Join"
        @change="(e: any) => updateJoinProp({ dynamic: e.target.checked || undefined }, 'Toggle Dynamic Join')"
      />
      <ui5-checkbox
        :checked="Boolean(node.joinConfig?.optimizeJoinColumns)"
        text="Optimize Join Columns"
        @change="(e: any) => updateJoinProp({ optimizeJoinColumns: e.target.checked || undefined }, 'Toggle Optimize Join Columns')"
      />
    </div>

    <div class="section-header">
      <span>Join Conditions ({{ node.inputs[0]?.node || 'Left' }} &harr; {{ node.inputs[1]?.node || 'Right' }})</span>
      <ui5-button design="Transparent" @click="showAddForm = !showAddForm">+ Add</ui5-button>
    </div>

    <div class="conditions-list">
      <div
        v-for="(cond, idx) in node.joinConfig?.conditions ?? []"
        :key="idx"
        class="condition-chip"
      >
        <span class="chip-col left">{{ cond.leftColumn }}</span>
        <span class="chip-op">{{ cond.operator }}</span>
        <span class="chip-col right">{{ cond.rightColumn }}</span>
        <ui5-button
          design="Transparent"
          icon="decline"
          class="chip-remove"
          @click="emit('remove-condition', idx)"
        />
      </div>
      <div v-if="!node.joinConfig?.conditions?.length && !node.joinConfig?.joinExpression" class="no-conditions">
        No join conditions defined
      </div>
    </div>

    <div v-if="showAddForm" class="add-form">
      <template v-if="leftInputColumns.length > 0">
        <ui5-select @change="(e: any) => newLeftCol = e.detail.selectedOption.value">
          <ui5-option value="">Left column...</ui5-option>
          <ui5-option v-for="col in leftInputColumns" :key="col" :value="col">{{ col }}</ui5-option>
        </ui5-select>
      </template>
      <ui5-input
        v-else
        :value="newLeftCol"
        placeholder="Left column..."
        @input="(e: any) => newLeftCol = e.target.value"
      />

      <ui5-select
        v-if="isNonEqui"
        @change="(e: any) => newOperator = e.detail.selectedOption.value"
      >
        <ui5-option value="=">=</ui5-option>
        <ui5-option value="!=">!=</ui5-option>
        <ui5-option value="&lt;">&lt;</ui5-option>
        <ui5-option value="&gt;">&gt;</ui5-option>
        <ui5-option value="&lt;=">&lt;=</ui5-option>
        <ui5-option value="&gt;=">&gt;=</ui5-option>
      </ui5-select>

      <template v-if="rightInputColumns.length > 0">
        <ui5-select @change="(e: any) => newRightCol = e.detail.selectedOption.value">
          <ui5-option value="">Right column...</ui5-option>
          <ui5-option v-for="col in rightInputColumns" :key="col" :value="col">{{ col }}</ui5-option>
        </ui5-select>
      </template>
      <ui5-input
        v-else
        :value="newRightCol"
        placeholder="Right column..."
        @input="(e: any) => newRightCol = e.target.value"
      />

      <ui5-button design="Emphasized" @click="addCondition">Add</ui5-button>
    </div>

    <div v-if="isNonEqui" class="non-equi-expr">
      <label>SQL Join Expression (optional override)</label>
      <CodeExpressionEditor
        :model-value="node.joinConfig?.joinExpression || ''"
        language="sql"
        height="72px"
        placeholder='e.g. "Left"."COUNTRY" = "Right"."COUNTRY" AND "Left"."PRICE" > "Right"."LIMIT"'
        @update:model-value="(val) => updateJoinProp({ joinExpression: val || undefined }, 'Update Non-Equi Join Expression')"
      />
    </div>
  </div>
</template>

<style scoped>
.join-condition-section {
  padding: 10px 12px;
  border-bottom: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.join-props-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.prop-item,
.lang-row,
.non-equi-expr {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.prop-item label,
.lang-row label,
.non-equi-expr label {
  font-size: 10px;
  font-weight: 600;
  color: var(--sapContent_LabelColor, #666);
}

.prop-item ui5-select,
.lang-row ui5-input {
  width: 100%;
}

.flags-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 10px;
  font-weight: 700;
  color: var(--sapTextColor, #333);
  text-transform: uppercase;
  letter-spacing: 0.4px;
}

.conditions-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.condition-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  background: var(--sapList_Background, #fff);
  border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  border-radius: 6px;
  font-size: 11px;
}

.chip-col {
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--sapButton_Lite_Background, #f5f6f7);
  font-family: monospace;
}

.chip-col.left { color: var(--sapChart_OrderedColor_1, #5899da); }
.chip-col.right { color: var(--sapChart_OrderedColor_2, #e8743b); }
.chip-op { color: var(--sapContent_LabelColor, #666); font-weight: 700; }
.chip-remove { margin-left: auto; }

.no-conditions {
  color: var(--sapContent_LabelColor, #666);
  font-size: 11px;
}

.add-form {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
}

.add-form ui5-select,
.add-form ui5-input {
  flex: 1;
  min-width: 90px;
}
</style>
