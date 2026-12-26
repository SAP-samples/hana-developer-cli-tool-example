<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useHanaApi } from '../../../composables/useHanaApi'
import { useCalcViewFileApi, type ProjectArtifactInfo } from '../../../composables/calcview/useCalcViewFileApi'
import { getAdapter } from '../../../adapters/environment'
import type { ColumnInfo } from '../../../services/calcview/types'
import '@ui5/webcomponents/dist/Dialog.js'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/TabContainer.js'
import '@ui5/webcomponents/dist/Tab.js'
import '@ui5/webcomponents/dist/BusyIndicator.js'
import '@ui5/webcomponents/dist/SegmentedButton.js'
import '@ui5/webcomponents/dist/SegmentedButtonItem.js'

export interface DataSourceSelection {
  id: string
  type: 'table' | 'view' | 'calculationView' | 'tableFunction'
  schemaName?: string
  objectName: string
  columns: ColumnInfo[]
  parameters?: { name: string; dataType: string }[]
}

const props = defineProps<{
  open: boolean
  workspaceRoot?: string
  allowedTypes?: Array<'table' | 'view' | 'calculationView' | 'tableFunction'>
}>()

const emit = defineEmits<{
  'select': [source: DataSourceSelection]
  'cancel': []
}>()

const { execute } = useHanaApi()
const { listProjectArtifacts, getDataSourceColumns } = useCalcViewFileApi()

const activeSourceMode = ref<'project' | 'database'>('project')
const projectDir = ref('')
const projectArtifacts = ref<ProjectArtifactInfo[]>([])
const projectTypeFilter = ref<'all' | 'table' | 'view' | 'calculationView' | 'tableFunction'>('all')
const projectFilterText = ref('')
const selectedArtifactPath = ref<string | null>(null)

const dbType = ref<'tables' | 'views' | 'calcViews' | 'functions'>('tables')
const dbQuery = ref('')
const dbResults = ref<Array<{ schema: string; name: string; type: DataSourceSelection['type'] }>>([])
const selectedDbIndex = ref<number | null>(null)

const loading = ref(false)
const adding = ref(false)
const error = ref('')

function resolveDefaultProjectDir(): string {
  if (props.workspaceRoot) return props.workspaceRoot
  try {
    const ws = getAdapter().getWorkspaceRoot?.()
    if (ws) return ws
  } catch { /* ignore */ }
  return localStorage.getItem('calcview-project-path') || ''
}

watch(() => props.open, async (isOpen) => {
  if (!isOpen) return
  error.value = ''
  selectedArtifactPath.value = null
  selectedDbIndex.value = null
  projectDir.value = resolveDefaultProjectDir()
  if (projectDir.value) {
    activeSourceMode.value = 'project'
    await loadWorkspaceArtifacts()
  } else {
    activeSourceMode.value = 'database'
    await handleDbSearch()
  }
})

const filteredArtifacts = computed(() => {
  const q = projectFilterText.value.trim().toLowerCase()
  return projectArtifacts.value.filter(a => {
    if (props.allowedTypes && !props.allowedTypes.includes(a.type)) return false
    if (projectTypeFilter.value !== 'all' && a.type !== projectTypeFilter.value) return false
    if (!q) return true
    return a.objectName.toLowerCase().includes(q) || a.filePath.toLowerCase().includes(q)
  })
})

const selectedArtifact = computed(() =>
  filteredArtifacts.value.find(a => a.filePath === selectedArtifactPath.value) ?? null
)

async function loadWorkspaceArtifacts() {
  if (!projectDir.value.trim()) return
  loading.value = true
  error.value = ''
  try {
    localStorage.setItem('calcview-project-path', projectDir.value.trim())
    projectArtifacts.value = await listProjectArtifacts(projectDir.value.trim())
  } catch (e: any) {
    error.value = e.message || 'Failed to scan project directory'
    projectArtifacts.value = []
  } finally {
    loading.value = false
  }
}

function onModeSwitch(e: any) {
  const mode = e.detail?.selectedItems?.[0]?.dataset?.mode as 'project' | 'database' | undefined
  if (!mode || mode === activeSourceMode.value) return
  activeSourceMode.value = mode
  error.value = ''
  if (mode === 'project' && projectDir.value && projectArtifacts.value.length === 0) {
    loadWorkspaceArtifacts()
  } else if (mode === 'database' && dbResults.value.length === 0) {
    handleDbSearch()
  }
}

function onProjectTypeSwitch(e: any) {
  const t = e.detail?.selectedItems?.[0]?.dataset?.type as any
  if (t) projectTypeFilter.value = t
}

function onDbTypeSwitch(e: any) {
  const t = e.detail?.selectedItems?.[0]?.dataset?.dbtype as typeof dbType.value | undefined
  if (t && t !== dbType.value) {
    dbType.value = t
    handleDbSearch()
  }
}

async function handleDbSearch() {
  loading.value = true
  error.value = ''
  dbResults.value = []
  selectedDbIndex.value = null
  const pattern = dbQuery.value.trim() ? `*${dbQuery.value.trim()}*` : '*'

  try {
    if (dbType.value === 'tables') {
      const data = await execute<Array<{ TABLE_NAME: string; SCHEMA_NAME: string }>>('tables-ui', { table: pattern, limit: 100 })
      dbResults.value = (data || []).map(r => ({ schema: r.SCHEMA_NAME, name: r.TABLE_NAME, type: 'table' }))
    } else if (dbType.value === 'views') {
      const data = await execute<Array<{ VIEW_NAME: string; SCHEMA_NAME: string }>>('views-ui', { view: pattern, limit: 100 })
      dbResults.value = (data || []).map(r => ({ schema: r.SCHEMA_NAME, name: r.VIEW_NAME, type: 'view' }))
    } else if (dbType.value === 'calcViews') {
      const data = await execute<Array<{ VIEW_NAME: string; SCHEMA_NAME: string }>>('calcViewAnalyzer', { view: pattern, limit: 100 })
      dbResults.value = (data || []).map(r => ({ schema: r.SCHEMA_NAME, name: r.VIEW_NAME, type: 'calculationView' }))
    } else if (dbType.value === 'functions') {
      const data = await execute<Array<{ FUNCTION_NAME: string; SCHEMA_NAME: string }>>('functions-ui', { function: pattern, limit: 100 })
      dbResults.value = (data || []).map(r => ({ schema: r.SCHEMA_NAME, name: r.FUNCTION_NAME, type: 'tableFunction' }))
    }
  } catch (e: any) {
    error.value = e.message || 'Database search failed (check HANA connection)'
  } finally {
    loading.value = false
  }
}

const canAdd = computed(() => {
  if (adding.value) return false
  return activeSourceMode.value === 'project'
    ? Boolean(selectedArtifact.value)
    : selectedDbIndex.value !== null
})

async function handleAdd() {
  if (activeSourceMode.value === 'project') {
    const art = selectedArtifact.value
    if (!art) return
    let cols = art.columns
    let params = art.parameters
    // If artifact has no static DDL columns (e.g. .hdbsynonym or .hdbview), try resolving from HANA DB
    if (cols.length === 0) {
      adding.value = true
      const meta = await getDataSourceColumns({ name: art.objectName, schema: art.schemaName, type: art.type })
      if (meta.columns.length > 0) cols = meta.columns
      if (meta.parameters.length > 0) params = meta.parameters
      adding.value = false
    }
    emit('select', {
      id: art.objectName,
      type: art.type,
      schemaName: art.schemaName,
      objectName: art.objectName,
      columns: cols,
      parameters: params
    })
    return
  }

  if (selectedDbIndex.value === null) return
  const item = dbResults.value[selectedDbIndex.value]
  if (!item) return

  adding.value = true
  const meta = await getDataSourceColumns({
    name: item.name,
    schema: item.schema,
    type: item.type
  })
  adding.value = false

  emit('select', {
    id: item.name,
    type: item.type,
    schemaName: item.schema,
    objectName: item.name,
    columns: meta.columns,
    parameters: meta.parameters
  })
}

function handleCancel() {
  emit('cancel')
}

function typeBadge(type: DataSourceSelection['type']): string {
  if (type === 'calculationView') return 'CALC VIEW'
  if (type === 'tableFunction') return 'FUNCTION'
  if (type === 'view') return 'VIEW'
  return 'TABLE'
}
</script>

<template>
  <ui5-dialog :open="open" header-text="Add Data Source" @close="handleCancel">
    <div class="picker-content">
      <div class="mode-row">
        <ui5-segmented-button @selection-change="onModeSwitch">
          <ui5-segmented-button-item data-mode="project" :selected="activeSourceMode === 'project'">
            Workspace Project
          </ui5-segmented-button-item>
          <ui5-segmented-button-item data-mode="database" :selected="activeSourceMode === 'database'">
            HANA Database
          </ui5-segmented-button-item>
        </ui5-segmented-button>
      </div>

      <template v-if="activeSourceMode === 'project'">
        <div class="search-row">
          <ui5-input
            class="search-input"
            :value="projectDir"
            placeholder="Workspace / db directory path..."
            @change="(e: any) => { projectDir = e.target.value; loadWorkspaceArtifacts() }"
          />
          <ui5-button @click="loadWorkspaceArtifacts">Scan</ui5-button>
        </div>

        <div class="filter-bar">
          <ui5-segmented-button @selection-change="onProjectTypeSwitch">
            <ui5-segmented-button-item data-type="all" :selected="projectTypeFilter === 'all'">All</ui5-segmented-button-item>
            <ui5-segmented-button-item data-type="table" :selected="projectTypeFilter === 'table'">Tables</ui5-segmented-button-item>
            <ui5-segmented-button-item data-type="view" :selected="projectTypeFilter === 'view'">Views</ui5-segmented-button-item>
            <ui5-segmented-button-item data-type="calculationView" :selected="projectTypeFilter === 'calculationView'">Calc Views</ui5-segmented-button-item>
            <ui5-segmented-button-item data-type="tableFunction" :selected="projectTypeFilter === 'tableFunction'">Functions</ui5-segmented-button-item>
          </ui5-segmented-button>
          <ui5-input
            class="filter-input"
            :value="projectFilterText"
            placeholder="Filter by name..."
            @input="(e: any) => projectFilterText = e.target.value"
          />
        </div>

        <ui5-busy-indicator :active="loading || adding" size="M" class="results-area">
          <div v-if="error" class="error-msg">{{ error }}</div>
          <div v-else-if="!projectDir" class="empty-msg">
            Enter your project root or <code>db/src</code> folder above and click Scan.
          </div>
          <div v-else-if="filteredArtifacts.length === 0 && !loading" class="empty-msg">
            No matching design-time HANA artifacts found.
          </div>
          <div v-else class="results-list">
            <div
              v-for="art in filteredArtifacts"
              :key="art.filePath"
              class="result-item"
              :class="{ selected: selectedArtifactPath === art.filePath }"
              @click="selectedArtifactPath = art.filePath"
              @dblclick="selectedArtifactPath = art.filePath; handleAdd()"
            >
              <div class="item-left">
                <span class="type-badge">{{ typeBadge(art.type) }}</span>
                <span class="item-name">{{ art.objectName }}</span>
              </div>
              <span class="item-schema">{{ art.columns.length }} cols</span>
            </div>
          </div>
        </ui5-busy-indicator>

        <div v-if="selectedArtifact && selectedArtifact.columns.length > 0" class="col-preview">
          <span class="preview-label">Columns:</span>
          <span v-for="c in selectedArtifact.columns.slice(0, 12)" :key="c.name" class="preview-chip">
            {{ c.name }} <small>{{ c.dataType }}</small>
          </span>
          <span v-if="selectedArtifact.columns.length > 12" class="preview-more">
            +{{ selectedArtifact.columns.length - 12 }} more
          </span>
        </div>
      </template>

      <template v-else>
        <div class="filter-bar">
          <ui5-segmented-button @selection-change="onDbTypeSwitch">
            <ui5-segmented-button-item data-dbtype="tables" :selected="dbType === 'tables'">Tables</ui5-segmented-button-item>
            <ui5-segmented-button-item data-dbtype="views" :selected="dbType === 'views'">Views</ui5-segmented-button-item>
            <ui5-segmented-button-item data-dbtype="calcViews" :selected="dbType === 'calcViews'">Calc Views</ui5-segmented-button-item>
            <ui5-segmented-button-item data-dbtype="functions" :selected="dbType === 'functions'">Functions</ui5-segmented-button-item>
          </ui5-segmented-button>
        </div>

        <div class="search-row">
          <ui5-input
            class="search-input"
            :value="dbQuery"
            placeholder="Filter object name (leave empty to list)..."
            @input="(e: any) => dbQuery = e.target.value"
            @keydown.enter="handleDbSearch"
          />
          <ui5-button design="Emphasized" @click="handleDbSearch">Search</ui5-button>
        </div>

        <ui5-busy-indicator :active="loading || adding" size="M" class="results-area">
          <div v-if="error" class="error-msg">{{ error }}</div>
          <div v-else-if="dbResults.length === 0 && !loading" class="empty-msg">
            No matching database objects found.
          </div>
          <div v-else class="results-list">
            <div
              v-for="(item, index) in dbResults"
              :key="`${item.schema}.${item.name}`"
              class="result-item"
              :class="{ selected: selectedDbIndex === index }"
              @click="selectedDbIndex = index"
              @dblclick="selectedDbIndex = index; handleAdd()"
            >
              <div class="item-left">
                <span class="type-badge">{{ typeBadge(item.type) }}</span>
                <span class="item-name">{{ item.name }}</span>
              </div>
              <span class="item-schema">{{ item.schema }}</span>
            </div>
          </div>
        </ui5-busy-indicator>
      </template>
    </div>

    <div slot="footer" class="dialog-footer">
      <ui5-button design="Emphasized" :disabled="!canAdd" @click="handleAdd">
        {{ adding ? 'Loading Columns...' : 'Add Data Source' }}
      </ui5-button>
      <ui5-button design="Transparent" @click="handleCancel">Cancel</ui5-button>
    </div>
  </ui5-dialog>
</template>

<style scoped>
.picker-content {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  min-width: 540px;
}

.mode-row {
  display: flex;
  justify-content: center;
}

.search-row,
.filter-bar {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}

.search-input,
.filter-input {
  flex: 1;
  min-width: 160px;
}

.results-area {
  min-height: 220px;
  max-height: 320px;
  display: flex;
  flex-direction: column;
}

.results-list {
  overflow-y: auto;
  border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  border-radius: 6px;
  max-height: 300px;
}

.result-item {
  padding: 7px 12px;
  border-bottom: 1px solid var(--sapList_BorderColor, #e5e5e5);
  cursor: pointer;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
}

.result-item:hover {
  background: var(--sapList_Hover_Background, #e8f0fe);
}

.result-item.selected {
  background: var(--sapList_Active_Background, #0a6ed1);
  color: var(--sapList_Active_TextColor, #fff);
}

.result-item.selected .item-schema,
.result-item.selected .type-badge {
  color: var(--sapList_Active_TextColor, #fff);
  border-color: rgba(255, 255, 255, 0.5);
}

.item-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.type-badge {
  font-size: 9px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 3px;
  border: 1px solid var(--sapGroup_ContentBorderColor, #ccc);
  color: var(--sapContent_LabelColor, #556b82);
}

.item-name {
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-schema {
  color: var(--sapContent_LabelColor, #666);
  font-size: 11px;
}

.col-preview {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
  padding-top: 4px;
  font-size: 10px;
}

.preview-label {
  font-weight: 600;
  color: var(--sapContent_LabelColor, #666);
}

.preview-chip {
  padding: 2px 6px;
  background: var(--sapButton_Lite_Background, #f5f6f7);
  border-radius: 4px;
  font-family: monospace;
}

.preview-chip small {
  color: var(--sapContent_LabelColor, #666);
}

.error-msg {
  color: var(--sapNegativeColor, #b00);
  padding: 12px;
  text-align: center;
  font-size: 12px;
}

.empty-msg {
  color: var(--sapContent_LabelColor, #666);
  padding: 24px;
  text-align: center;
  font-size: 12px;
}

.dialog-footer {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  padding: 8px 16px;
}
</style>
