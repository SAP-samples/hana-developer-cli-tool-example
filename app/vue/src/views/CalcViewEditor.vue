<script setup lang="ts">
import { onMounted, ref, computed, watch, onUnmounted } from 'vue'
import type { Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Splitpanes, Pane } from 'splitpanes'
import 'splitpanes/dist/splitpanes.css'
import { useCalcViewTabs, type CalcViewTab } from '../composables/calcview/useCalcViewTabs'
import { BatchCommand, MapColumnCommand } from '../composables/calcview/commands'
import { parseCalcView } from '../services/calcview/xmlParser'
import { serializeCalcView } from '../services/calcview/xmlSerializer'
import { autoLayout } from '../composables/calcview/useCalcViewLayout'
import { useCalcViewFileApi, generateSkeletonXml } from '../composables/calcview/useCalcViewFileApi'
import { useHanaApi } from '../composables/useHanaApi'
import { toast } from '../composables/useToast'
import { getAdapter } from '../adapters/environment'
import CalcViewCanvas from '../components/calcview/canvas/CalcViewCanvas.vue'
import NodePalette from '../components/calcview/canvas/NodePalette.vue'
import PropertiesPanel from '../components/calcview/properties/PropertiesPanel.vue'
import EditorToolbar from '../components/calcview/toolbar/EditorToolbar.vue'
import EditorTabBar from '../components/calcview/tabs/EditorTabBar.vue'
import CreateCalcViewDialog from '../components/calcview/dialogs/CreateCalcViewDialog.vue'
import DataSourcePicker from '../components/calcview/dialogs/DataSourcePicker.vue'
import CodeExpressionEditor from '../components/calcview/common/CodeExpressionEditor.vue'
import type { DataSourceSelection } from '../components/calcview/dialogs/DataSourcePicker.vue'
import type { NodeType, Column, CalcViewModel, Hierarchy, RestrictedMeasure } from '../services/calcview/types'
import type { Node, Edge, Connection } from '@vue-flow/core'
import '@ui5/webcomponents/dist/Title.js'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/Dialog.js'
import '@ui5/webcomponents/dist/Label.js'
import '@ui5/webcomponents/dist/BusyIndicator.js'

const route = useRoute()
const router = useRouter()
const { execute: executeHana } = useHanaApi()
const {
  readProjectFile,
  writeProjectFile,
  listProjectArtifacts,
  getDataSourceColumns,
  readRuntimeView
} = useCalcViewFileApi()
const { tabs, activeTabId, activeTab, openTab, closeTab, forceCloseTab, updateTabFilePath } = useCalcViewTabs()

const isVSCode = computed(() => {
  try {
    return getAdapter().isVSCode()
  } catch {
    return false
  }
})

const workspaceRoot = ref('')
const model = computed(() => activeTab.value?.editor.model.value ?? null)
const undoRedo = computed(() => activeTab.value?.editor.undoRedo ?? null)
const validationIssues = computed(() => activeTab.value?.editor.validationIssues.value ?? [])
const errorCount = computed(() => validationIssues.value.filter(i => i.severity === 'error').length)
const warningCount = computed(() => validationIssues.value.filter(i => i.severity === 'warning').length)

const selectedNodeId = ref<string | null>(null)
const vueFlowNodes = computed(() =>
  (activeTab.value?.editor.vueFlowNodes.value ?? []).map(n => ({
    ...n,
    selected: n.id === selectedNodeId.value
  }))
)
const vueFlowEdges = computed(() => activeTab.value?.editor.vueFlowEdges.value ?? [])

const viewMode = ref<'graphical' | 'split' | 'xml'>('graphical')
const xmlDraft = ref('')
const xmlParseError = ref('')
const xmlDirtyFromText = ref(false)

const showValidationDrawer = ref(false)
const showPreviewDrawer = ref(false)
const previewTargetName = ref('')
const previewParams = ref<Record<string, string>>({})
const previewRows = ref<Record<string, any>[]>([])
const previewLoading = ref(false)
const previewError = ref('')

const showCreateDialog = ref(false)
const createDir = ref('')
const showDataSourcePicker = ref(false)
const dataSourceTargetNodeId = ref<string | null>(null)
const showSaveAsDialog = ref(false)
const saveAsPath = ref('')

const paletteCollapsed = ref(localStorage.getItem('calcview-palette-collapsed') === 'true')
const propertiesSize = ref(Number(localStorage.getItem('calcview-properties-size') || 28))
const paletteSize = ref(Number(localStorage.getItem('calcview-palette-size') || 13))

// Keep XML editor buffer synced whenever model changes in graphical mode
watch(
  () => (model.value ? serializeCalcView(model.value) : ''),
  (serialized) => {
    if (!xmlDirtyFromText.value) {
      xmlDraft.value = serialized
      xmlParseError.value = ''
    }
  },
  { immediate: true }
)

// Track VS Code undoRedo bridge per tab
const wiredTabIds = new Set<string>()
let suppressVSCodeBridge = false

function wireTabBridge(tab: CalcViewTab) {
  if (wiredTabIds.has(tab.id)) return
  wiredTabIds.add(tab.id)
  let beforeXml = ''
  tab.editor.undoRedo.onEvent(({ action, command }) => {
    if (!isVSCode.value || suppressVSCodeBridge || !tab.editor.model.value) return
    if (action === 'beforePush') {
      beforeXml = serializeCalcView(tab.editor.model.value)
    } else if (action === 'afterPush') {
      const nextXml = serializeCalcView(tab.editor.model.value)
      getAdapter().postMessage({
        type: 'edit',
        previousXml: beforeXml,
        xml: nextXml,
        description: command?.description || 'Edit Calculation View'
      })
    }
  })
}

async function resolveMissingDataSourceColumns(tab: CalcViewTab, baseDir?: string) {
  const m = tab.editor.model.value
  if (!m || m.dataSources.length === 0) return

  const rootDir = baseDir || workspaceRoot.value || localStorage.getItem('calcview-project-path') || ''
  if (rootDir) {
    try {
      const artifacts = await listProjectArtifacts(rootDir)
      for (const ds of m.dataSources) {
        const match = artifacts.find(
          a => a.objectName === ds.objectName || a.id === ds.objectName || a.objectName.endsWith(`::${ds.objectName}`)
        )
        if (match && match.columns.length > 0) {
          tab.editor.populateDataSourceColumnsSilently(ds.id, match.columns)
        }
      }
    } catch {
      // ignore offline project scan errors
    }
  }

  // Fallback to live HANA metadata for any DataSources that still have empty/partial columns
  for (const ds of m.dataSources) {
    if (ds.columns.length === 0 || ds.columns.every(c => !c.dataType)) {
      const meta = await getDataSourceColumns({
        name: ds.objectName,
        schema: ds.schemaName,
        type: ds.type
      })
      if (meta.columns.length > 0) {
        tab.editor.populateDataSourceColumnsSilently(ds.id, meta.columns)
      }
    }
  }
}

function togglePalette() {
  paletteCollapsed.value = !paletteCollapsed.value
  localStorage.setItem('calcview-palette-collapsed', String(paletteCollapsed.value))
}

function onPanesResized(panes: { size: number }[]) {
  if (viewMode.value !== 'graphical') return
  if (paletteCollapsed.value) {
    if (panes.length >= 2) {
      propertiesSize.value = panes[panes.length - 1].size
      localStorage.setItem('calcview-properties-size', String(propertiesSize.value))
    }
  } else if (panes.length >= 3) {
    paletteSize.value = panes[0].size
    propertiesSize.value = panes[2].size
    localStorage.setItem('calcview-palette-size', String(paletteSize.value))
    localStorage.setItem('calcview-properties-size', String(propertiesSize.value))
  }
}

function handleNodeClick(node: Node) {
  selectedNodeId.value = node.id
}

function handleConnect(connection: Connection) {
  if (connection.source && connection.target && activeTab.value) {
    activeTab.value.editor.connectNodes(connection.source, connection.target, connection.targetHandle)
  }
}

function handleEdgeRemove(edge: Edge) {
  if (edge.target === '__semantics__') return
  if (activeTab.value) activeTab.value.editor.disconnectNodes(edge.source, edge.target)
}

function handleAddNode(type: NodeType, position?: { x: number; y: number }) {
  if (!activeTab.value) return
  const newId = activeTab.value.editor.addNode(type, position)
  if (newId) selectedNodeId.value = newId
}

function handleMapAll(nodeId: string) {
  if (!model.value || !activeTab.value) return
  const node = model.value.calculationViews.find(n => n.id === nodeId)
  if (!node) return

  const mappedIds = new Set(node.outputColumns.map(c => c.id))
  const columnsToMap: Column[] = []

  for (const input of node.inputs) {
    const ds = model.value.dataSources.find(d => d.id === input.node)
    if (ds) {
      for (const col of ds.columns) {
        if (!mappedIds.has(col.name)) {
          mappedIds.add(col.name)
          columnsToMap.push({ id: col.name, name: col.name, dataType: col.dataType, sourceNode: input.node })
        }
      }
    }
    const cvNode = model.value.calculationViews.find(n => n.id === input.node)
    if (cvNode) {
      for (const col of cvNode.outputColumns) {
        if (!mappedIds.has(col.id)) {
          mappedIds.add(col.id)
          columnsToMap.push({ id: col.id, name: col.name, dataType: col.dataType, sourceNode: input.node })
        }
      }
      for (const cc of cvNode.calculatedColumns) {
        if (!mappedIds.has(cc.id)) {
          mappedIds.add(cc.id)
          columnsToMap.push({ id: cc.id, name: cc.name, dataType: cc.dataType, sourceNode: input.node })
        }
      }
    }
  }

  if (columnsToMap.length > 0) {
    const modelRef = activeTab.value.editor.model as Ref<CalcViewModel>
    const commands = columnsToMap.map(col => new MapColumnCommand(modelRef, nodeId, col))
    activeTab.value.editor.undoRedo.push(new BatchCommand(commands, `Map all columns to ${nodeId}`))
  }
}

function handleAddDataSource(nodeId: string) {
  dataSourceTargetNodeId.value = nodeId
  showDataSourcePicker.value = true
}

function handleDataSourceSelected(source: DataSourceSelection) {
  showDataSourcePicker.value = false
  if (!activeTab.value || !model.value || !dataSourceTargetNodeId.value) return
  const targetId = dataSourceTargetNodeId.value
  dataSourceTargetNodeId.value = null

  const targetNode = model.value.calculationViews.find(n => n.id === targetId)
  if (targetNode?.type === 'tableFunction' && source.type === 'tableFunction') {
    activeTab.value.editor.mutate(`Configure Table Function ${source.objectName}`, (draft) => {
      const n = draft.calculationViews.find(x => x.id === targetId)
      if (!n) return
      n.tableFunctionConfig = {
        schemaName: source.schemaName || '',
        functionName: source.objectName,
        parameterMappings: (source.parameters || []).map(p => ({
          paramName: p.name,
          value: '',
          isVariable: false
        }))
      }
      for (const col of source.columns) {
        if (!n.outputColumns.some(oc => oc.id === col.name)) {
          n.outputColumns.push({ id: col.name, name: col.name, dataType: col.dataType })
        }
      }
    })
    return
  }

  activeTab.value.editor.addDataSourceToNode(targetId, source)
}

function handleRenameNode(oldId: string, newId: string) {
  if (!activeTab.value) return
  activeTab.value.editor.renameNode(oldId, newId)
  if (selectedNodeId.value === oldId) selectedNodeId.value = newId
}

function handleDeleteNode(nodeId: string) {
  if (!activeTab.value || nodeId === '__semantics__') return
  activeTab.value.editor.removeNode(nodeId)
  if (selectedNodeId.value === nodeId) selectedNodeId.value = null
}

function handleNodeAction(action: 'propagate' | 'duplicate' | 'removeKeepFlow' | 'delete' | 'preview', nodeId: string) {
  if (!activeTab.value) return
  if (action === 'propagate') {
    activeTab.value.editor.propagateToSemantics(nodeId === '__semantics__' ? undefined : nodeId)
    toast.show('Columns synced to Semantics')
  } else if (action === 'duplicate') {
    const newId = activeTab.value.editor.duplicateNode(nodeId)
    if (newId) selectedNodeId.value = newId
  } else if (action === 'removeKeepFlow') {
    activeTab.value.editor.removeNodeKeepFlow(nodeId)
    if (selectedNodeId.value === nodeId) selectedNodeId.value = null
  } else if (action === 'delete') {
    handleDeleteNode(nodeId)
  } else if (action === 'preview') {
    openPreviewForNode(nodeId)
  }
}

function handleNodeDragStop(nodeId: string, position: { x: number; y: number }) {
  if (activeTab.value) activeTab.value.editor.moveNode(nodeId, position)
}

async function handleAutoLayout() {
  if (!model.value || !activeTab.value) return
  await autoLayout(activeTab.value.editor.model as Ref<CalcViewModel>, activeTab.value.editor.undoRedo)
}

function handleUndo() {
  if (!undoRedo.value) return
  if (isVSCode.value) {
    getAdapter().postMessage({ type: 'triggerUndo' })
  } else {
    undoRedo.value.undo()
  }
}

function handleRedo() {
  if (!undoRedo.value) return
  if (isVSCode.value) {
    getAdapter().postMessage({ type: 'triggerRedo' })
  } else {
    undoRedo.value.redo()
  }
}

// --- XML Source Mode ---

function onXmlTextEdited(val: string) {
  xmlDraft.value = val
  xmlDirtyFromText.value = true
  xmlParseError.value = ''
}

function applyXmlDraft() {
  if (!activeTab.value) return
  try {
    activeTab.value.editor.applyRawXml(xmlDraft.value)
    xmlDirtyFromText.value = false
    xmlParseError.value = ''
    toast.show('XML applied to graphical model')
  } catch (e: any) {
    xmlParseError.value = e.message || 'Invalid XML'
  }
}

// --- Save / Save As ---

async function handleSave() {
  if (!activeTab.value || !model.value) return
  if (xmlDirtyFromText.value) {
    try {
      activeTab.value.editor.applyRawXml(xmlDraft.value)
      xmlDirtyFromText.value = false
    } catch (e: any) {
      xmlParseError.value = e.message || 'Invalid XML'
      toast.show(`Cannot save invalid XML: ${xmlParseError.value}`)
      return
    }
  }
  const xml = serializeCalcView(model.value)

  if (isVSCode.value) {
    getAdapter().postMessage({ type: 'requestSave', xml })
    return
  }

  const filePath = activeTab.value.filePath
  if (!filePath) {
    openSaveAs()
    return
  }
  try {
    await writeProjectFile(filePath, xml)
    activeTab.value.editor.undoRedo.markSaved()
    toast.show(`Saved ${filePath}`)
  } catch (e: any) {
    toast.show(`Save failed: ${e.message || e}`)
  }
}

function openSaveAs() {
  if (!activeTab.value || !model.value) return
  if (isVSCode.value) {
    const xml = serializeCalcView(model.value)
    getAdapter().postMessage({ type: 'requestSaveAs', xml })
    return
  }
  const defaultDir = workspaceRoot.value || localStorage.getItem('calcview-project-path') || ''
  saveAsPath.value = activeTab.value.filePath || (defaultDir ? `${defaultDir.replace(/\\/g, '/')}/${model.value.id}.hdbcalculationview` : `${model.value.id}.hdbcalculationview`)
  showSaveAsDialog.value = true
}

async function confirmSaveAs() {
  if (!activeTab.value || !model.value || !saveAsPath.value.trim()) return
  let dest = saveAsPath.value.trim()
  if (!dest.endsWith('.hdbcalculationview')) dest += '.hdbcalculationview'
  try {
    const xml = serializeCalcView(model.value)
    await writeProjectFile(dest, xml)
    updateTabFilePath(activeTab.value.id, dest)
    activeTab.value.editor.undoRedo.markSaved()
    showSaveAsDialog.value = false
    toast.show(`Saved to ${dest}`)
  } catch (e: any) {
    toast.show(`Save As failed: ${e.message || e}`)
  }
}

// --- Live Data Preview ---

function openPreviewForNode(nodeId?: string) {
  if (!model.value) return
  showPreviewDrawer.value = true
  let target = model.value.id
  if (nodeId && nodeId !== '__semantics__') {
    const n = model.value.calculationViews.find(x => x.id === nodeId)
    const ds = n?.inputs[0] ? model.value.dataSources.find(d => d.id === n.inputs[0].node) : null
    if (ds) target = ds.objectName
  }
  previewTargetName.value = target
  const initParams: Record<string, string> = {}
  for (const v of model.value.localVariables) {
    if (v.isParameter !== false) initParams[v.id] = v.defaultValue || ''
  }
  previewParams.value = initParams
  runDataPreview()
}

async function runDataPreview() {
  const obj = previewTargetName.value.trim()
  if (!obj) return
  previewLoading.value = true
  previewError.value = ''
  previewRows.value = []

  const safeObj = obj.replace(/"/g, '""')
  const paramEntries = Object.entries(previewParams.value).filter(([, val]) => val !== '')
  const placeholderClause =
    paramEntries.length > 0 && obj === model.value?.id
      ? ` (PLACEHOLDER = (${paramEntries.map(([k, v]) => `'$$${k.replace(/'/g, "''")}$$', '${v.replace(/'/g, "''")}'`).join(', ')}))`
      : ''
  const sql = `SELECT TOP 100 * FROM "${safeObj}"${placeholderClause}`

  try {
    const rows = await executeHana<Record<string, any>[]>('querySimple-ui', { query: sql })
    previewRows.value = Array.isArray(rows) ? rows : []
  } catch (e: any) {
    previewError.value = e.message || 'Data preview query failed (ensure the object is deployed and HANA is connected).'
  } finally {
    previewLoading.value = false
  }
}

const previewColumns = computed(() =>
  previewRows.value.length > 0 ? Object.keys(previewRows.value[0]) : []
)

// --- Create New ---

function handleCreateConfirm(config: {
  name: string
  dataCategory: string
  starJoin: boolean
  description: string
  initialNode: string
  directory: string
}) {
  showCreateDialog.value = false
  const xml = generateSkeletonXml(config)
  const filePath = config.directory
    ? `${config.directory.replace(/\\/g, '/')}/${config.name}.hdbcalculationview`
    : undefined
  const tab = openTab(config.name, filePath)
  wireTabBridge(tab)
  tab.editor.loadModel(parseCalcView(xml))
  router.replace({ name: 'calcViewEditor' })
}

function handleCreateCancel() {
  showCreateDialog.value = false
  router.replace({ name: 'calcViewEditor' })
}

function handleCloseTab(tabId: string) {
  const closed = closeTab(tabId)
  if (!closed) forceCloseTab(tabId)
}

// --- Keyboard ---

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName.toLowerCase()
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag.startsWith('ui5-input') || tag.startsWith('ui5-textarea')) {
    return true
  }
  return Boolean(target.closest('.monaco-editor') || target.closest('.code-expr-editor') || target.isContentEditable)
}

function handleKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    handleSave()
    return
  }
  if (isEditableElement(e.target)) return

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
    e.preventDefault()
    handleUndo()
  } else if ((e.ctrlKey || e.metaKey) && ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y')) {
    e.preventDefault()
    handleRedo()
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNodeId.value && selectedNodeId.value !== '__semantics__') {
    e.preventDefault()
    handleDeleteNode(selectedNodeId.value)
  }
}

let unsubAdapter: (() => void) | null = null

onMounted(async () => {
  document.addEventListener('keydown', handleKeydown)

  // 1. VS Code CustomEditor mode
  if (isVSCode.value) {
    const adapter = getAdapter()
    workspaceRoot.value = adapter.getWorkspaceRoot?.() || ''

    const unsub = adapter.onMessage(async (msg) => {
      if (!msg || typeof msg !== 'object') return

      if (msg.type === 'fileContent' && typeof msg.xml === 'string') {
        if (msg.workspaceRoot) workspaceRoot.value = msg.workspaceRoot
        const fPath = msg.filePath as string | undefined
        const title = fPath
          ? fPath.split(/[\\/]/).pop()?.replace('.hdbcalculationview', '') || 'CalculationView'
          : 'CalculationView'
        suppressVSCodeBridge = true
        try {
          const tab = tabs.value[0] || openTab(title, fPath)
          if (fPath) updateTabFilePath(tab.id, fPath)
          wireTabBridge(tab)
          tab.editor.loadModel(parseCalcView(msg.xml), true)
          tab.editor.undoRedo.markSaved()
          xmlDirtyFromText.value = false
          resolveMissingDataSourceColumns(tab, msg.workspaceRoot)
        } catch (err: any) {
          xmlDraft.value = msg.xml
          xmlParseError.value = err.message || 'Failed to parse XML'
          viewMode.value = 'xml'
        } finally {
          suppressVSCodeBridge = false
        }
      } else if (msg.type === 'applyUndo') {
        suppressVSCodeBridge = true
        try {
          activeTab.value?.editor.undoRedo.undo()
        } finally {
          suppressVSCodeBridge = false
        }
      } else if (msg.type === 'applyRedo') {
        suppressVSCodeBridge = true
        try {
          activeTab.value?.editor.undoRedo.redo()
        } finally {
          suppressVSCodeBridge = false
        }
      } else if (msg.type === 'saved') {
        if (msg.filePath && activeTab.value) {
          updateTabFilePath(activeTab.value.id, msg.filePath)
        }
        activeTab.value?.editor.undoRedo.markSaved()
        toast.show('Calculation View saved')
      } else if (msg.type === 'requestSave' && model.value) {
        adapter.postMessage({ type: 'save', xml: serializeCalcView(model.value) })
      }
    })
    unsubAdapter = unsub || null

    adapter.postMessage({ type: 'requestFileContent' })
    return
  }

  // 2. Browser Mode: ?file= query param
  if (route.query.file) {
    const filePath = String(route.query.file)
    try {
      const { xml } = await readProjectFile(filePath)
      const name = filePath.split(/[\\/]/).pop()?.replace('.hdbcalculationview', '') || 'Untitled'
      const dir = filePath.replace(/[\\/][^\\/]+$/, '')
      workspaceRoot.value = dir
      const tab = openTab(name, filePath)
      wireTabBridge(tab)
      tab.editor.loadModel(parseCalcView(xml))
      tab.editor.undoRedo.markSaved()
      resolveMissingDataSourceColumns(tab, dir)
    } catch (e: any) {
      toast.show(`Failed to open file: ${e.message || e}`)
    }
    router.replace({ name: 'calcViewEditor' })
    return
  }

  // 3. Browser Mode: ?runtimeView= query param (open deployed HANA view)
  if (route.query.runtimeView) {
    const viewName = String(route.query.runtimeView)
    const schema = route.query.schema ? String(route.query.schema) : undefined
    try {
      const { xml } = await readRuntimeView(viewName, schema)
      const tab = openTab(`${viewName} (Runtime)`)
      wireTabBridge(tab)
      tab.editor.loadModel(parseCalcView(xml))
      tab.editor.undoRedo.markSaved()
    } catch (e: any) {
      toast.show(`Failed to load runtime view: ${e.message || e}`)
    }
    router.replace({ name: 'calcViewEditor' })
    return
  }

  // 4. Browser Mode: ?new=true
  if (route.query.new === 'true') {
    createDir.value = String(route.query.dir || '')
    showCreateDialog.value = true
    return
  }

  // 5. Standalone Browser Demo Fallback
  if (tabs.value.length === 0) {
    const demoXml = `<?xml version="1.0" encoding="UTF-8"?>
<Calculation:scenario xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:Calculation="http://www.sap.com/ndb/BiModelCalculation.ecore" id="SALES_ANALYSIS" applyPrivilegeType="NONE" dataCategory="CUBE" schemaVersion="3.0" outputViewType="Aggregation">
  <descriptions defaultDescription="Sales Analysis with Products"/>
  <localVariables/>
  <variableMappings/>
  <dataSources>
    <DataSource id="SALES"><resourceUri>SALES</resourceUri></DataSource>
    <DataSource id="PRODUCTS"><resourceUri>PRODUCTS</resourceUri></DataSource>
  </dataSources>
  <calculationViews>
    <calculationView xsi:type="Calculation:ProjectionView" id="Projection_1">
      <viewAttributes>
        <viewAttribute id="AMOUNT"/>
        <viewAttribute id="PRODUCT_ID"/>
        <viewAttribute id="SALES_DATE"/>
      </viewAttributes>
      <input node="SALES">
        <mapping xsi:type="Calculation:AttributeMapping" target="AMOUNT" source="AMOUNT"/>
        <mapping xsi:type="Calculation:AttributeMapping" target="PRODUCT_ID" source="PRODUCT_ID"/>
        <mapping xsi:type="Calculation:AttributeMapping" target="SALES_DATE" source="SALES_DATE"/>
      </input>
    </calculationView>
    <calculationView xsi:type="Calculation:ProjectionView" id="Projection_2">
      <viewAttributes>
        <viewAttribute id="PRODUCT_NAME"/>
        <viewAttribute id="CATEGORY"/>
        <viewAttribute id="PRODUCT_ID"/>
      </viewAttributes>
      <input node="PRODUCTS">
        <mapping xsi:type="Calculation:AttributeMapping" target="PRODUCT_NAME" source="PRODUCT_NAME"/>
        <mapping xsi:type="Calculation:AttributeMapping" target="CATEGORY" source="CATEGORY"/>
        <mapping xsi:type="Calculation:AttributeMapping" target="PRODUCT_ID" source="PRODUCT_ID"/>
      </input>
    </calculationView>
    <calculationView xsi:type="Calculation:JoinView" id="Join_1" cardinality="C1_N" joinType="inner">
      <viewAttributes>
        <viewAttribute id="PRODUCT_ID"/>
        <viewAttribute id="AMOUNT"/>
        <viewAttribute id="PRODUCT_NAME"/>
      </viewAttributes>
      <calculatedViewAttributes/>
      <input node="Projection_1">
        <mapping xsi:type="Calculation:AttributeMapping" target="PRODUCT_ID" source="PRODUCT_ID"/>
        <mapping xsi:type="Calculation:AttributeMapping" target="AMOUNT" source="AMOUNT"/>
      </input>
      <input node="Projection_2">
        <mapping xsi:type="Calculation:AttributeMapping" target="PRODUCT_ID" source="PRODUCT_ID"/>
        <mapping xsi:type="Calculation:AttributeMapping" target="PRODUCT_NAME" source="PRODUCT_NAME"/>
      </input>
      <joinAttribute name="PRODUCT_ID"/>
    </calculationView>
  </calculationViews>
  <logicalModel id="Join_1">
    <attributes>
      <attribute id="PRODUCT_ID" key="true" order="1"><descriptions defaultDescription="Product ID"/><keyMapping columnObjectName="Join_1" columnName="PRODUCT_ID"/></attribute>
      <attribute id="PRODUCT_NAME" order="2"><descriptions defaultDescription="Product Name"/><keyMapping columnObjectName="Join_1" columnName="PRODUCT_NAME"/></attribute>
    </attributes>
    <calculatedAttributes/>
    <baseMeasures>
      <measure id="AMOUNT" order="3" aggregationType="sum"><descriptions defaultDescription="Amount"/><measureMapping columnObjectName="Join_1" columnName="AMOUNT"/></measure>
    </baseMeasures>
    <calculatedMeasures/>
    <restrictedMeasures/>
  </logicalModel>
  <layout>
    <shapes>
      <shape expanded="true" modelObjectName="Output" modelObjectNameSpace="MeasureGroup"><upperLeftCorner x="250" y="50"/></shape>
      <shape expanded="true" modelObjectName="Join_1" modelObjectNameSpace="CalculationView"><upperLeftCorner x="250" y="200"/></shape>
      <shape expanded="true" modelObjectName="Projection_1" modelObjectNameSpace="CalculationView"><upperLeftCorner x="80" y="380"/></shape>
      <shape expanded="true" modelObjectName="Projection_2" modelObjectNameSpace="CalculationView"><upperLeftCorner x="400" y="380"/></shape>
    </shapes>
  </layout>
</Calculation:scenario>`
    const tab = openTab('SALES_ANALYSIS')
    wireTabBridge(tab)
    tab.editor.loadModel(parseCalcView(demoXml))
    tab.editor.undoRedo.markSaved()
  }
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
  unsubAdapter?.()
})
</script>

<template>
  <div class="calc-view-editor">
    <template v-if="tabs.length > 0 || showCreateDialog || viewMode === 'xml'">
      <EditorTabBar
        v-if="!isVSCode || tabs.length > 1"
        :tabs="tabs"
        :active-tab-id="activeTabId"
        @select-tab="(id) => activeTabId = id"
        @close-tab="handleCloseTab"
      />

      <template v-if="model || viewMode === 'xml'">
        <EditorToolbar
          :can-undo="undoRedo?.canUndo.value ?? false"
          :can-redo="undoRedo?.canRedo.value ?? false"
          :file-path="activeTab?.filePath"
          :palette-visible="!paletteCollapsed"
          :view-mode="viewMode"
          :selected-node-id="selectedNodeId"
          :error-count="errorCount"
          :warning-count="warningCount"
          :is-v-s-code="isVSCode"
          @undo="handleUndo"
          @redo="handleRedo"
          @auto-layout="handleAutoLayout"
          @expand-all="activeTab?.editor.setAllNodesExpanded(true)"
          @collapse-all="activeTab?.editor.setAllNodesExpanded(false)"
          @save="handleSave"
          @save-as="openSaveAs"
          @toggle-palette="togglePalette"
          @change-view-mode="(m) => viewMode = m"
          @open-text-editor="getAdapter().postMessage({ type: 'openTextEditor' })"
          @toggle-validation="showValidationDrawer = !showValidationDrawer"
          @toggle-preview="showPreviewDrawer ? (showPreviewDrawer = false) : openPreviewForNode(selectedNodeId || undefined)"
          @propagate="handleNodeAction('propagate', selectedNodeId || '__semantics__')"
          @duplicate-selected="selectedNodeId && handleNodeAction('duplicate', selectedNodeId)"
          @delete-selected="selectedNodeId && handleDeleteNode(selectedNodeId)"
        />

        <!-- Full XML Mode -->
        <div v-if="viewMode === 'xml'" class="xml-full-pane">
          <div class="xml-bar">
            <span>.hdbcalculationview XML Source</span>
            <div class="xml-bar-right">
              <span v-if="xmlParseError" class="xml-err">{{ xmlParseError }}</span>
              <ui5-button v-if="xmlDirtyFromText" design="Emphasized" @click="applyXmlDraft">Apply XML to Graph</ui5-button>
            </div>
          </div>
          <div class="xml-editor-body">
            <CodeExpressionEditor
              :model-value="xmlDraft"
              language="xml"
              line-numbers="on"
              height="100%"
              @update:model-value="onXmlTextEdited"
            />
          </div>
        </div>

        <!-- Graphical or Split Mode -->
        <Splitpanes v-else-if="model" class="editor-splitpanes" @resized="onPanesResized">
          <Pane v-if="!paletteCollapsed" :size="paletteSize" :min-size="9" :max-size="22">
            <NodePalette @add-node="(t) => handleAddNode(t)" />
          </Pane>

          <Pane :size="viewMode === 'split' ? 42 : (paletteCollapsed ? (100 - propertiesSize) : (100 - paletteSize - propertiesSize))">
            <CalcViewCanvas
              :nodes="vueFlowNodes"
              :edges="vueFlowEdges"
              @node-click="handleNodeClick"
              @pane-click="selectedNodeId = '__semantics__'"
              @connect="handleConnect"
              @edge-remove="handleEdgeRemove"
              @node-drag-stop="handleNodeDragStop"
              @drop-node="(type, pos) => handleAddNode(type, pos)"
              @add-datasource="handleAddDataSource"
              @remove-datasource="(nid, dsid) => activeTab?.editor.removeInputFromNode(nid, dsid)"
              @toggle-expand="(nid) => activeTab?.editor.toggleNodeExpanded(nid)"
              @node-action="handleNodeAction"
            />
          </Pane>

          <Pane v-if="viewMode === 'split'" :size="30" :min-size="18">
            <div class="xml-full-pane">
              <div class="xml-bar">
                <span>XML Source</span>
                <ui5-button v-if="xmlDirtyFromText" design="Emphasized" @click="applyXmlDraft">Apply</ui5-button>
              </div>
              <div v-if="xmlParseError" class="xml-err-banner">{{ xmlParseError }}</div>
              <div class="xml-editor-body">
                <CodeExpressionEditor
                  :model-value="xmlDraft"
                  language="xml"
                  line-numbers="on"
                  height="100%"
                  @update:model-value="onXmlTextEdited"
                />
              </div>
            </div>
          </Pane>

          <Pane :size="viewMode === 'split' ? 28 : propertiesSize" :min-size="18" :max-size="55">
            <PropertiesPanel
              :model="model"
              :selected-node-id="selectedNodeId"
              @map-column="(nodeId, col) => activeTab?.editor.mapColumn(nodeId, col)"
              @unmap-column="(nodeId, colId) => activeTab?.editor.unmapColumn(nodeId, colId)"
              @map-all="handleMapAll"
              @add-data-source="handleAddDataSource"
              @remove-input="(nodeId, inpId) => activeTab?.editor.removeInputFromNode(nodeId, inpId)"
              @swap-inputs="(nodeId, a, b) => activeTab?.editor.swapNodeInputs(nodeId, a, b)"
              @propagate="(nodeId) => handleNodeAction('propagate', nodeId || '__semantics__')"
              @add-join-condition="(nodeId, cond) => activeTab?.editor.addJoinCondition(nodeId, cond)"
              @remove-join-condition="(nodeId, idx) => activeTab?.editor.removeJoinCondition(nodeId, idx)"
              @add-calculated-column="(nodeId, col) => activeTab?.editor.addCalculatedColumn(nodeId, col)"
              @remove-calculated-column="(nodeId, colId) => activeTab?.editor.removeCalculatedColumn(nodeId, colId)"
              @update-calculated-column="(nodeId, colId, updates) => activeTab?.editor.updateCalculatedColumn(nodeId, colId, updates)"
              @set-filter="(nodeId, expr) => activeTab?.editor.setFilterExpression(nodeId, expr)"
              @add-variable="(v) => activeTab?.editor.addVariable(v)"
              @remove-variable="(id) => activeTab?.editor.removeVariable(id)"
              @update-variable="(id, updates) => activeTab?.editor.updateVariable(id, updates)"
              @update-column="(collection, colId, updates) => activeTab?.editor.updateColumnProperties(collection, colId, updates)"
              @add-hierarchy="(h) => activeTab?.editor.addHierarchy(h)"
              @remove-hierarchy="(id) => activeTab?.editor.removeHierarchy(id)"
              @add-restricted-measure="(rm) => activeTab?.editor.addRestrictedMeasure(rm)"
              @remove-restricted-measure="(id) => activeTab?.editor.removeRestrictedMeasure(id)"
              @rename-node="handleRenameNode"
              @delete-node="handleDeleteNode"
              @mutate="(desc, fn) => activeTab?.editor.mutate(desc, fn)"
            />
          </Pane>
        </Splitpanes>

        <!-- Validation Drawer -->
        <div v-if="showValidationDrawer" class="bottom-drawer">
          <div class="drawer-header">
            <strong>Model Validation ({{ validationIssues.length }} issues)</strong>
            <button class="drawer-close" @click="showValidationDrawer = false">&times;</button>
          </div>
          <div class="drawer-body">
            <div v-if="validationIssues.length === 0" class="valid-ok">
              &#10003; Calculation View structure is valid and ready for HDI deployment.
            </div>
            <div
              v-for="(issue, idx) in validationIssues"
              :key="idx"
              class="issue-item"
              :class="issue.severity"
              @click="issue.nodeId && (selectedNodeId = issue.nodeId)"
            >
              <span class="sev-tag">{{ issue.severity.toUpperCase() }}</span>
              <span class="issue-msg">{{ issue.message }}</span>
              <span v-if="issue.nodeId" class="issue-node">{{ issue.nodeId === '__semantics__' ? 'Semantics' : issue.nodeId }}</span>
            </div>
          </div>
        </div>

        <!-- Live Data Preview Drawer -->
        <div v-if="showPreviewDrawer" class="bottom-drawer preview-drawer">
          <div class="drawer-header">
            <div class="preview-controls">
              <strong>Data Preview:</strong>
              <input v-model="previewTargetName" class="preview-obj-input" placeholder="Deployed View or Table Name" />
              <template v-for="(val, key) in previewParams" :key="key">
                <span class="param-lbl">{{ key }}=</span>
                <input v-model="previewParams[key]" class="preview-param-input" />
              </template>
              <ui5-button design="Emphasized" @click="runDataPreview">Run Top 100</ui5-button>
            </div>
            <button class="drawer-close" @click="showPreviewDrawer = false">&times;</button>
          </div>
          <ui5-busy-indicator :active="previewLoading" size="S" class="drawer-body">
            <div v-if="previewError" class="preview-err">{{ previewError }}</div>
            <div v-else-if="previewRows.length === 0 && !previewLoading" class="preview-empty">
              No rows returned.
            </div>
            <div v-else class="preview-table-wrap">
              <table class="preview-table">
                <thead>
                  <tr>
                    <th v-for="col in previewColumns" :key="col">{{ col }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, rIdx) in previewRows" :key="rIdx">
                    <td v-for="col in previewColumns" :key="col">{{ row[col] }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </ui5-busy-indicator>
        </div>

        <!-- Status Bar -->
        <div v-if="model" class="status-bar">
          <span>{{ activeTab?.filePath || model.id }}</span>
          <span>&middot;</span>
          <span>{{ model.dataCategory }}<template v-if="model.starJoin"> (Star Join)</template></span>
          <span>&middot;</span>
          <span>{{ model.calculationViews.length }} nodes, {{ model.dataSources.length }} sources</span>
          <span v-if="undoRedo?.isDirty.value" class="dirty-badge">Modified</span>
        </div>
      </template>
    </template>

    <div v-else class="empty-state">
      <ui5-title level="H4">Loading Calculation View...</ui5-title>
    </div>

    <CreateCalcViewDialog
      :open="showCreateDialog"
      :directory="createDir"
      @confirm="handleCreateConfirm"
      @cancel="handleCreateCancel"
    />

    <DataSourcePicker
      :open="showDataSourcePicker"
      :workspace-root="workspaceRoot"
      @select="handleDataSourceSelected"
      @cancel="showDataSourcePicker = false"
    />

    <ui5-dialog :open="showSaveAsDialog" header-text="Save Calculation View As" @close="showSaveAsDialog = false">
      <div class="save-as-body">
        <ui5-label required>Target File Path (.hdbcalculationview):</ui5-label>
        <ui5-input :value="saveAsPath" @input="(e: any) => saveAsPath = e.target.value" />
      </div>
      <div slot="footer" class="save-as-footer">
        <ui5-button design="Emphasized" @click="confirmSaveAs">Save</ui5-button>
        <ui5-button design="Transparent" @click="showSaveAsDialog = false">Cancel</ui5-button>
      </div>
    </ui5-dialog>
  </div>
</template>

<style scoped>
.calc-view-editor {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.editor-splitpanes {
  flex: 1;
  min-height: 0;
}

.xml-full-pane {
  flex: 1;
  height: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
}

.xml-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 12px;
  font-size: 11px;
  font-weight: 600;
  background: var(--sapList_HeaderBackground, #f2f2f2);
  border-bottom: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
}

.xml-bar-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.xml-err,
.xml-err-banner {
  color: var(--sapNegativeTextColor, #b00);
  font-size: 11px;
  padding: 4px 8px;
}

.xml-editor-body {
  flex: 1;
  min-height: 0;
}

.bottom-drawer {
  height: 190px;
  flex-shrink: 0;
  border-top: 2px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  background: var(--sapGroup_ContentBackground, #fff);
  display: flex;
  flex-direction: column;
}

.preview-drawer {
  height: 230px;
}

.drawer-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 12px;
  background: var(--sapList_HeaderBackground, #f2f2f2);
  border-bottom: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  font-size: 12px;
}

.drawer-close {
  border: none;
  background: transparent;
  font-size: 16px;
  cursor: pointer;
  color: var(--sapContent_LabelColor, #666);
}

.drawer-body {
  flex: 1;
  overflow: auto;
  padding: 6px 12px;
  font-size: 11px;
}

.valid-ok {
  color: var(--sapPositiveTextColor, #188918);
  padding: 8px 0;
}

.issue-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px;
  border-bottom: 1px solid var(--sapList_BorderColor, #e5e5e5);
  cursor: pointer;
}

.issue-item:hover {
  background: var(--sapList_Hover_Background, #e8f0fe);
}

.sev-tag {
  font-size: 9px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 3px;
}

.issue-item.error .sev-tag {
  background: var(--sapErrorBackground, #ffeaf4);
  color: var(--sapNegativeTextColor, #b00);
}

.issue-item.warning .sev-tag {
  background: var(--sapWarningBackground, #fff8d6);
  color: var(--sapCriticalTextColor, #b44f00);
}

.issue-msg { flex: 1; }
.issue-node { font-family: monospace; color: var(--sapContent_LabelColor, #666); }

.preview-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.preview-obj-input,
.preview-param-input {
  font-size: 11px;
  padding: 3px 6px;
  border: 1px solid var(--sapField_BorderColor, #89919a);
  border-radius: 4px;
  background: var(--sapField_Background, #fff);
  color: var(--sapTextColor, #1d2d3e);
  font-family: monospace;
}

.preview-param-input { width: 90px; }
.param-lbl { font-size: 10px; font-family: monospace; }
.preview-err { color: var(--sapNegativeTextColor, #b00); padding: 8px; }
.preview-empty { color: var(--sapContent_LabelColor, #666); padding: 8px; }

.preview-table-wrap { overflow: auto; }
.preview-table { width: 100%; border-collapse: collapse; font-size: 11px; }
.preview-table th, .preview-table td { padding: 4px 8px; border-bottom: 1px solid var(--sapList_BorderColor, #e5e5e5); text-align: left; white-space: nowrap; }
.preview-table th { background: var(--sapList_HeaderBackground, #f2f2f2); position: sticky; top: 0; }

.status-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3px 12px;
  font-size: 11px;
  color: var(--sapContent_LabelColor, #556b82);
  background: var(--sapPageFooter_Background, #f5f6f7);
  border-top: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  flex-shrink: 0;
}

.dirty-badge {
  margin-left: auto;
  color: var(--sapCriticalTextColor, #b44f00);
  font-weight: 600;
}

.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}

.save-as-body {
  padding: 16px;
  min-width: 420px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.save-as-body ui5-input { width: 100%; }
.save-as-footer { display: flex; gap: 8px; justify-content: flex-end; padding: 8px 16px; }
</style>

<style>
.editor-splitpanes .splitpanes__splitter {
  background: var(--sapGroup_ContentBorderColor, #d9d9d9) !important;
  min-width: 4px !important;
  width: 4px !important;
}
.editor-splitpanes .splitpanes__splitter:hover {
  background: var(--sapBrandColor, #0854a0) !important;
}
</style>
