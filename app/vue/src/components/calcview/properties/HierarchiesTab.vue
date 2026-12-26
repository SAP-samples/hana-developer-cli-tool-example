<script setup lang="ts">
import { ref } from 'vue'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/Option.js'
import '@ui5/webcomponents/dist/Dialog.js'
import '@ui5/webcomponents/dist/CheckBox.js'
import type { CalcViewModel, LogicalModel, Hierarchy, HierarchyLevel } from '../../../services/calcview/types'

const props = defineProps<{
  logicalModel: LogicalModel
}>()

const emit = defineEmits<{
  'add-hierarchy': [hierarchy: Hierarchy]
  'remove-hierarchy': [hierarchyId: string]
  'mutate': [description: string, fn: (draft: CalcViewModel) => void]
}>()

const showDialog = ref(false)
const editingOriginalId = ref<string | null>(null)
const formId = ref('')
const formName = ref('')
const formType = ref<'leveled' | 'parentChild'>('leveled')
const formParentCol = ref('')
const formChildCol = ref('')
const formOrphan = ref<Hierarchy['orphanedNodesHandling']>('ROOT_NODES')
const formCycle = ref<Hierarchy['cycleHandling']>('BREAKUP')
const formAggregateAll = ref(true)
const formLevels = ref<HierarchyLevel[]>([])

function openAddDialog() {
  editingOriginalId.value = null
  formId.value = ''
  formName.value = ''
  formType.value = 'leveled'
  formParentCol.value = ''
  formChildCol.value = ''
  formOrphan.value = 'ROOT_NODES'
  formCycle.value = 'BREAKUP'
  formAggregateAll.value = true
  formLevels.value = []
  showDialog.value = true
}

function openEditDialog(h: Hierarchy) {
  editingOriginalId.value = h.id
  formId.value = h.id
  formName.value = h.name
  formType.value = h.type
  formParentCol.value = h.parentColumn || ''
  formChildCol.value = h.childColumn || ''
  formOrphan.value = h.orphanedNodesHandling || 'ROOT_NODES'
  formCycle.value = h.cycleHandling || 'BREAKUP'
  formAggregateAll.value = h.aggregateAllNodes !== false
  formLevels.value = h.levels ? h.levels.map(l => ({ ...l })) : []
  showDialog.value = true
}

function addLevel() {
  formLevels.value.push({ name: '', column: '', ordinal: formLevels.value.length + 1 })
}

function removeLevel(index: number) {
  formLevels.value.splice(index, 1)
  formLevels.value.forEach((l, i) => { l.ordinal = i + 1 })
}

function confirmSave() {
  if (!formId.value.trim()) return
  const hierarchy: Hierarchy = {
    id: formId.value.trim(),
    name: formName.value.trim() || formId.value.trim(),
    type: formType.value,
    orphanedNodesHandling: formOrphan.value,
    cycleHandling: formCycle.value,
    aggregateAllNodes: formAggregateAll.value,
    ...(formType.value === 'leveled' ? {
      levels: formLevels.value.map((l, i) => ({
        name: l.name || l.column || `Level_${i + 1}`,
        column: l.column,
        ordinal: i + 1
      }))
    } : {
      parentColumn: formParentCol.value,
      childColumn: formChildCol.value
    })
  }

  if (editingOriginalId.value) {
    emit('mutate', `Update hierarchy ${hierarchy.id}`, (draft) => {
      const idx = draft.logicalModel.hierarchies.findIndex(x => x.id === editingOriginalId.value)
      if (idx >= 0) draft.logicalModel.hierarchies[idx] = hierarchy
    })
  } else {
    emit('add-hierarchy', hierarchy)
  }
  showDialog.value = false
}
</script>

<template>
  <div class="hierarchies-tab">
    <div class="tab-header">
      <span class="tab-title">Hierarchies ({{ logicalModel.hierarchies.length }})</span>
      <ui5-button design="Emphasized" @click="openAddDialog">+ Add</ui5-button>
    </div>

    <div class="hierarchy-list">
      <div v-for="h in logicalModel.hierarchies" :key="h.id" class="hierarchy-item">
        <div class="hierarchy-header">
          <span class="hierarchy-name">{{ h.id }}</span>
          <span class="hierarchy-type">{{ h.type }}</span>
          <ui5-button design="Transparent" icon="edit" @click="openEditDialog(h)" />
          <ui5-button design="Transparent" icon="decline" @click="emit('remove-hierarchy', h.id)" />
        </div>
        <div v-if="h.type === 'leveled' && h.levels" class="hierarchy-levels">
          <span v-for="level in h.levels" :key="level.ordinal" class="level-chip">
            {{ level.ordinal }}. {{ level.name }} ({{ level.column }})
          </span>
        </div>
        <div v-if="h.type === 'parentChild'" class="hierarchy-pc">
          Parent: <code>{{ h.parentColumn }}</code> &rarr; Child: <code>{{ h.childColumn }}</code>
        </div>
      </div>
      <div v-if="logicalModel.hierarchies.length === 0" class="empty">No hierarchies defined</div>
    </div>

    <ui5-dialog :open="showDialog" :header-text="editingOriginalId ? 'Edit Hierarchy' : 'Add Hierarchy'" @close="showDialog = false">
      <div class="add-dialog-content">
        <div class="form-row">
          <label>ID</label>
          <ui5-input :value="formId" placeholder="HIERARCHY_ID" @input="(e: any) => formId = e.target.value" />
        </div>
        <div class="form-row">
          <label>Description</label>
          <ui5-input :value="formName" placeholder="Display Name" @input="(e: any) => formName = e.target.value" />
        </div>
        <div class="form-row">
          <label>Type</label>
          <ui5-select @change="(e: any) => formType = e.detail.selectedOption.value">
            <ui5-option value="leveled" :selected="formType === 'leveled'">Leveled Hierarchy</ui5-option>
            <ui5-option value="parentChild" :selected="formType === 'parentChild'">Parent-Child Hierarchy</ui5-option>
          </ui5-select>
        </div>

        <template v-if="formType === 'leveled'">
          <div class="levels-section">
            <div class="levels-header">
              <span>Levels</span>
              <ui5-button design="Transparent" @click="addLevel">+ Level</ui5-button>
            </div>
            <div v-for="(level, idx) in formLevels" :key="idx" class="level-row">
              <ui5-input :value="level.name" placeholder="Level name" @input="(e: any) => level.name = e.target.value" />
              <ui5-select @change="(e: any) => level.column = e.detail.selectedOption.value">
                <ui5-option value="">Attribute...</ui5-option>
                <ui5-option v-for="attr in logicalModel.attributes" :key="attr.id" :value="attr.id" :selected="level.column === attr.id">{{ attr.id }}</ui5-option>
              </ui5-select>
              <ui5-button design="Transparent" icon="decline" @click="removeLevel(idx)" />
            </div>
          </div>
        </template>

        <template v-else>
          <div class="form-row">
            <label>Parent Column</label>
            <ui5-select @change="(e: any) => formParentCol = e.detail.selectedOption.value">
              <ui5-option value="">Select...</ui5-option>
              <ui5-option v-for="attr in logicalModel.attributes" :key="attr.id" :value="attr.id" :selected="formParentCol === attr.id">{{ attr.id }}</ui5-option>
            </ui5-select>
          </div>
          <div class="form-row">
            <label>Child Column</label>
            <ui5-select @change="(e: any) => formChildCol = e.detail.selectedOption.value">
              <ui5-option value="">Select...</ui5-option>
              <ui5-option v-for="attr in logicalModel.attributes" :key="attr.id" :value="attr.id" :selected="formChildCol === attr.id">{{ attr.id }}</ui5-option>
            </ui5-select>
          </div>
        </template>

        <div class="row-2">
          <div class="form-row">
            <label>Orphan Nodes</label>
            <ui5-select @change="(e: any) => formOrphan = e.detail.selectedOption.value">
              <ui5-option value="ROOT_NODES" :selected="formOrphan === 'ROOT_NODES'">Root Nodes</ui5-option>
              <ui5-option value="IGNORE" :selected="formOrphan === 'IGNORE'">Ignore</ui5-option>
              <ui5-option value="ERROR" :selected="formOrphan === 'ERROR'">Error</ui5-option>
            </ui5-select>
          </div>
          <div class="form-row">
            <label>Cycle Handling</label>
            <ui5-select @change="(e: any) => formCycle = e.detail.selectedOption.value">
              <ui5-option value="BREAKUP" :selected="formCycle === 'BREAKUP'">Break Up</ui5-option>
              <ui5-option value="ERROR" :selected="formCycle === 'ERROR'">Error</ui5-option>
            </ui5-select>
          </div>
        </div>

        <ui5-checkbox :checked="formAggregateAll" text="Aggregate All Nodes" @change="(e: any) => formAggregateAll = e.target.checked" />
      </div>
      <div slot="footer" class="dialog-footer">
        <ui5-button design="Emphasized" :disabled="!formId.trim()" @click="confirmSave">Save</ui5-button>
        <ui5-button design="Transparent" @click="showDialog = false">Cancel</ui5-button>
      </div>
    </ui5-dialog>
  </div>
</template>

<style scoped>
.hierarchies-tab { padding: 8px; }
.tab-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.tab-title { font-size: 11px; font-weight: 600; color: var(--sapTextColor, #333); }
.hierarchy-item { border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); border-radius: 6px; padding: 8px; margin-bottom: 6px; }
.hierarchy-header { display: flex; align-items: center; gap: 6px; }
.hierarchy-name { font-weight: 500; font-size: 12px; }
.hierarchy-type { color: var(--sapContent_LabelColor, #666); font-size: 10px; background: var(--sapList_HeaderBackground, #f2f2f2); padding: 2px 6px; border-radius: 4px; margin-right: auto; }
.hierarchy-levels { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.level-chip { font-size: 10px; background: var(--sapButton_Lite_Background, #f0f0f0); padding: 2px 6px; border-radius: 4px; }
.hierarchy-pc { font-size: 10px; color: var(--sapContent_LabelColor, #666); margin-top: 4px; }
.empty { padding: 16px; text-align: center; color: var(--sapContent_LabelColor, #666); font-size: 11px; }
.add-dialog-content { padding: 16px; min-width: 420px; display: flex; flex-direction: column; gap: 10px; }
.row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.form-row { display: flex; flex-direction: column; gap: 3px; }
.form-row label { font-size: 11px; color: var(--sapContent_LabelColor, #666); }
.form-row ui5-input, .form-row ui5-select { width: 100%; }
.levels-section { border-top: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); padding-top: 8px; }
.levels-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; font-size: 11px; font-weight: 600; }
.level-row { display: flex; gap: 6px; align-items: center; margin-bottom: 4px; }
.level-row ui5-input, .level-row ui5-select { flex: 1; }
.dialog-footer { display: flex; gap: 8px; justify-content: flex-end; padding: 8px 16px; }
</style>
