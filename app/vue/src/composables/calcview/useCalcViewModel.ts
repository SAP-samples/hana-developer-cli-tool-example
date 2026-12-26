import { ref, computed, type Ref } from 'vue'
import type { Node, Edge } from '@vue-flow/core'
import type {
  CalcViewModel, CalcViewNode, NodeType, Column, ColumnInfo,
  JoinCondition, CalculatedColumn, Variable, Hierarchy, RestrictedMeasure, DataSource
} from '../../services/calcview/types'
import { NODE_TYPE_DEFINITIONS, isNumericDataType } from '../../services/calcview/nodeTypes'
import { validateCalcView, type ValidationIssue } from '../../services/calcview/validator'
import { resolveRootOutputId } from '../../services/calcview/xmlSerializer'
import { parseCalcView } from '../../services/calcview/xmlParser'
import { createUndoRedoStack } from './useCalcViewUndoRedo'
import {
  MutateModelCommand,
  AddNodeCommand,
  RemoveNodeCommand,
  ConnectNodesCommand,
  DisconnectNodesCommand,
  MapColumnCommand,
  UnmapColumnCommand,
  AddJoinConditionCommand,
  RemoveJoinConditionCommand,
  AddCalculatedColumnCommand,
  RemoveCalculatedColumnCommand,
  UpdateCalculatedColumnCommand,
  SetFilterExpressionCommand,
  AddVariableCommand,
  RemoveVariableCommand,
  UpdateVariableCommand,
  MoveNodeCommand,
  AddHierarchyCommand,
  RemoveHierarchyCommand,
  AddRestrictedMeasureCommand,
  RemoveRestrictedMeasureCommand,
  UpdateColumnPropertiesCommand,
  RenameNodeCommand
} from './commands'

export function useCalcViewModel() {
  const model = ref<CalcViewModel | null>(null)
  const undoRedo = createUndoRedoStack()

  const validationIssues = computed<ValidationIssue[]>(() => {
    if (!model.value) return []
    return validateCalcView(model.value)
  })

  const vueFlowNodes = computed<Node[]>(() => {
    if (!model.value) return []
    const m = model.value
    const issues = validationIssues.value
    const nodes: Node[] = []

    const semanticsShape = m.layout.shapes.find(s => s.modelObjectName === 'Output')
    const semIssues = issues.filter(i => i.nodeId === '__semantics__')
    const semSeverity = semIssues.some(i => i.severity === 'error')
      ? 'error'
      : semIssues.some(i => i.severity === 'warning')
        ? 'warning'
        : null

    // Direct DataSources attached directly to Semantics (when calculationViews is empty)
    const directDataSources = m.calculationViews.length === 0 ? m.dataSources : []

    nodes.push({
      id: '__semantics__',
      type: 'semantics',
      position: {
        x: semanticsShape?.upperLeftCorner.x ?? 220,
        y: semanticsShape?.upperLeftCorner.y ?? 50
      },
      data: {
        label: 'Semantics',
        viewId: m.id,
        dataCategory: m.dataCategory,
        starJoin: Boolean(m.starJoin || (m.logicalModel.sharedDimensions && m.logicalModel.sharedDimensions.length > 0)),
        sharedDimensionCount: m.logicalModel.sharedDimensions?.length ?? 0,
        attributeCount: m.logicalModel.attributes.length + m.logicalModel.calculatedAttributes.length,
        measureCount: m.logicalModel.baseMeasures.length + m.logicalModel.calculatedMeasures.length + m.logicalModel.restrictedMeasures.length,
        directDataSources,
        validationSeverity: semSeverity
      }
    })

    for (const cvNode of m.calculationViews) {
      const shape = m.layout.shapes.find(s => s.modelObjectName === cvNode.id)
      const typeDef = NODE_TYPE_DEFINITIONS[cvNode.type] || NODE_TYPE_DEFINITIONS.projection
      const attachedDataSources = cvNode.inputs
        .map(inp => m.dataSources.find(d => d.id === inp.node))
        .filter((d): d is DataSource => Boolean(d))
      const nodeIssues = issues.filter(i => i.nodeId === cvNode.id)
      const severity = nodeIssues.some(i => i.severity === 'error')
        ? 'error'
        : nodeIssues.some(i => i.severity === 'warning')
          ? 'warning'
          : null

      let badge = ''
      if ((cvNode.type === 'join' || cvNode.type === 'nonEquiJoin') && cvNode.joinConfig) {
        badge = `${cvNode.joinConfig.joinType} · ${cvNode.joinConfig.cardinality}`
      } else if (cvNode.type === 'rank' && cvNode.rankConfig) {
        badge = `${cvNode.rankConfig.thresholdType.toUpperCase()} ${cvNode.rankConfig.allValues ? 'ALL' : (cvNode.rankConfig.variableName || cvNode.rankConfig.count)}`
      } else if (cvNode.type === 'windowFunction' && cvNode.windowFunctionConfig) {
        badge = `${cvNode.windowFunctionConfig.functions.length} fn`
      } else if (cvNode.type === 'tableFunction' && cvNode.tableFunctionConfig?.functionName) {
        badge = cvNode.tableFunctionConfig.functionName
      } else if (cvNode.type === 'anonymize' && cvNode.anonymizeConfig) {
        badge = cvNode.anonymizeConfig.method
      }

      nodes.push({
        id: cvNode.id,
        type: cvNode.type,
        position: {
          x: shape?.upperLeftCorner.x ?? 220,
          y: shape?.upperLeftCorner.y ?? 260
        },
        data: {
          label: cvNode.id,
          nodeType: cvNode.type,
          typeDef,
          expanded: shape ? shape.expanded : true,
          columnCount: cvNode.outputColumns.length,
          calcColumnCount: cvNode.calculatedColumns.length,
          inputCount: cvNode.inputs.length,
          hasFilter: Boolean(cvNode.filterExpression),
          badge,
          dataSources: attachedDataSources,
          validationSeverity: severity
        }
      })
    }

    return nodes
  })

  const vueFlowEdges = computed<Edge[]>(() => {
    if (!model.value) return []
    const m = model.value
    const edges: Edge[] = []
    const nodeIds = new Set(m.calculationViews.map(n => n.id))
    const rootNodeId = resolveRootOutputId(m)

    for (const cvNode of m.calculationViews) {
      const hasParent = m.calculationViews.some(
        other => other.inputs.some(i => i.node === cvNode.id)
      )

      if (!hasParent || cvNode.id === rootNodeId) {
        edges.push({
          id: `e-${cvNode.id}-semantics`,
          source: cvNode.id,
          target: '__semantics__',
          type: 'dataFlow'
        })
      }

      cvNode.inputs.forEach((input, idx) => {
        if (nodeIds.has(input.node)) {
          const isDualHandle =
            cvNode.type === 'join' ||
            cvNode.type === 'nonEquiJoin' ||
            cvNode.type === 'minus' ||
            cvNode.type === 'intersect'
          edges.push({
            id: `e-${input.node}-${cvNode.id}`,
            source: input.node,
            target: cvNode.id,
            ...(isDualHandle ? { targetHandle: idx === 0 ? 'left' : 'right' } : {}),
            type: 'dataFlow'
          })
        }
      })
    }

    return edges
  })

  function loadModel(newModel: CalcViewModel, resetHistory = true) {
    model.value = newModel
    if (resetHistory) undoRedo.reset()
  }

  function mutate(description: string, mutator: (draft: CalcViewModel) => void) {
    if (!model.value) return
    undoRedo.push(new MutateModelCommand(model as Ref<CalcViewModel>, description, mutator))
  }

  function generateNodeId(type: NodeType): string {
    const typeDef = NODE_TYPE_DEFINITIONS[type]
    const prefix = typeDef.label.replace(/\s+/g, '_')
    if (!model.value) return `${prefix}_1`
    let idx = 1
    while (model.value.calculationViews.some(n => n.id === `${prefix}_${idx}`)) {
      idx++
    }
    return `${prefix}_${idx}`
  }

  function createDefaultNode(id: string, type: NodeType): CalcViewNode {
    return {
      id,
      type,
      inputs: [],
      outputColumns: [],
      calculatedColumns: [],
      ...(type === 'join' || type === 'nonEquiJoin'
        ? { joinConfig: { joinType: 'inner' as const, cardinality: '1..1' as const, conditions: [] } }
        : {}),
      ...(type === 'rank'
        ? { rankConfig: { rankType: 'RANK' as const, orderBy: [], thresholdType: 'top' as const, count: 10, partitionColumns: [], rankColumnName: 'Rank_Column' } }
        : {}),
      ...(type === 'windowFunction'
        ? { windowFunctionConfig: { functions: [], partitionColumns: [], orderBy: [] } }
        : {}),
      ...(type === 'union'
        ? { unionConfig: { pruningType: 'NONE' as const } }
        : {}),
      ...(type === 'tableFunction'
        ? { tableFunctionConfig: { schemaName: '', functionName: '', parameterMappings: [] } }
        : {}),
      ...(type === 'hierarchyFunction'
        ? { hierarchyFunctionConfig: { hierarchyType: 'parentChild' as const, sourceNode: '' } }
        : {}),
      ...(type === 'anonymize'
        ? { anonymizeConfig: { method: 'kAnonymity' as const, k: 5 } }
        : {})
    }
  }

  function addNode(type: NodeType, position?: { x: number; y: number }): string | null {
    if (!model.value) return null
    const m = model as Ref<CalcViewModel>
    const id = generateNodeId(type)
    const count = model.value.calculationViews.length
    const pos = position ?? {
      x: 180 + (count % 3) * 60,
      y: 220 + count * 90
    }
    const node = createDefaultNode(id, type)

    // If this view previously pointed Semantics directly at a single DataSource with 0 nodes,
    // automatically wire that DataSource into the newly added node so the user doesn't lose it!
    if (count === 0 && model.value.dataSources.length === 1 && type !== 'tableFunction') {
      const ds = model.value.dataSources[0]
      node.inputs.push({ name: ds.id, node: ds.id })
      for (const col of ds.columns) {
        node.outputColumns.push({
          id: col.name,
          name: col.name,
          dataType: col.dataType,
          sourceNode: ds.id
        })
      }
    }

    undoRedo.push(new AddNodeCommand(m, node, pos))
    return id
  }

  function removeNode(nodeId: string) {
    if (!model.value) return
    undoRedo.push(new RemoveNodeCommand(model as Ref<CalcViewModel>, nodeId))
  }

  function removeNodeKeepFlow(nodeId: string) {
    if (!model.value) return
    const target = model.value.calculationViews.find(n => n.id === nodeId)
    if (!target) return
    if (target.inputs.length !== 1) {
      removeNode(nodeId)
      return
    }
    const childRef = target.inputs[0].node
    mutate(`Remove ${nodeId} and reconnect flow`, (draft) => {
      draft.calculationViews = draft.calculationViews.filter(n => n.id !== nodeId)
      draft.layout.shapes = draft.layout.shapes.filter(s => s.modelObjectName !== nodeId)
      for (const parent of draft.calculationViews) {
        for (const inp of parent.inputs) {
          if (inp.node === nodeId) {
            inp.node = childRef
            inp.name = childRef
          }
        }
      }
      if (draft.outputNodeId === nodeId) {
        draft.outputNodeId = childRef
      }
    })
  }

  function duplicateNode(nodeId: string): string | null {
    if (!model.value) return null
    const orig = model.value.calculationViews.find(n => n.id === nodeId)
    if (!orig) return null
    const newId = generateNodeId(orig.type)
    const origShape = model.value.layout.shapes.find(s => s.modelObjectName === nodeId)
    const pos = {
      x: (origShape?.upperLeftCorner.x ?? 200) + 180,
      y: (origShape?.upperLeftCorner.y ?? 260) + 30
    }
    mutate(`Duplicate ${nodeId} as ${newId}`, (draft) => {
      const copy: CalcViewNode = JSON.parse(JSON.stringify(orig))
      copy.id = newId
      // If any input is a DataSource already bound to another node, create a BAS-style aliased DataSource reference if needed
      draft.calculationViews.push(copy)
      draft.layout.shapes.push({
        modelObjectName: newId,
        modelObjectNameSpace: 'CalculationView',
        expanded: true,
        upperLeftCorner: pos
      })
    })
    return newId
  }

  function wouldCreateCycle(sourceId: string, targetId: string): boolean {
    if (!model.value) return false
    if (sourceId === targetId) return true
    const visited = new Set<string>()
    const stack = [sourceId]
    while (stack.length > 0) {
      const curr = stack.pop()!
      if (curr === targetId) return true
      if (visited.has(curr)) continue
      visited.add(curr)
      const node = model.value.calculationViews.find(n => n.id === curr)
      if (node) {
        for (const inp of node.inputs) stack.push(inp.node)
      }
    }
    return false
  }

  function connectNodes(sourceId: string, targetId: string, targetHandle?: string | null): boolean {
    if (!model.value) return false
    if (sourceId === '__semantics__') return false
    if (targetId === '__semantics__') {
      undoRedo.push(new ConnectNodesCommand(model as Ref<CalcViewModel>, sourceId, '__semantics__'))
      return true
    }
    if (wouldCreateCycle(sourceId, targetId)) return false

    const target = model.value.calculationViews.find(n => n.id === targetId)
    if (!target) return false
    const maxInputs = NODE_TYPE_DEFINITIONS[target.type]?.maxInputs ?? 1

    if (target.inputs.some(i => i.node === sourceId)) return false

    if (target.inputs.length >= maxInputs) {
      // Allow replacing an input when maxInputs === 1 or when dropping on 'left' / 'right' handle
      mutate(`Connect ${sourceId} → ${targetId}`, (draft) => {
        const t = draft.calculationViews.find(n => n.id === targetId)
        if (!t) return
        if (maxInputs === 1) {
          t.inputs = [{ name: sourceId, node: sourceId }]
        } else if (maxInputs === 2) {
          const slot = targetHandle === 'right' ? 1 : 0
          t.inputs[slot] = { name: sourceId, node: sourceId }
        }
      })
      return true
    }

    if (maxInputs === 2 && targetHandle === 'left' && target.inputs.length === 1) {
      mutate(`Connect ${sourceId} → ${targetId} (left)`, (draft) => {
        const t = draft.calculationViews.find(n => n.id === targetId)
        if (t) t.inputs.unshift({ name: sourceId, node: sourceId })
      })
      return true
    }

    undoRedo.push(new ConnectNodesCommand(model as Ref<CalcViewModel>, sourceId, targetId))
    return true
  }

  function disconnectNodes(sourceId: string, targetId: string) {
    if (!model.value) return
    undoRedo.push(new DisconnectNodesCommand(model as Ref<CalcViewModel>, sourceId, targetId))
  }

  function addDataSourceToNode(
    nodeId: string,
    source: { id: string; type: DataSource['type']; schemaName?: string; objectName: string; columns?: ColumnInfo[] }
  ) {
    if (!model.value) return
    mutate(`Add data source ${source.objectName} to ${nodeId}`, (draft) => {
      // If this DataSource ID is already used by another node, HANA allows sharing or aliasing (`NodeId$$$$ObjectName$$`)
      let dsId = source.id
      const existingDs = draft.dataSources.find(d => d.id === dsId)
      const usedElsewhere = draft.calculationViews.some(
        n => n.id !== nodeId && n.inputs.some(i => i.node === dsId)
      )
      if (existingDs && usedElsewhere) {
        dsId = `${nodeId}$$$$${source.objectName}$$`
      }

      let dsEntry = draft.dataSources.find(d => d.id === dsId)
      if (!dsEntry) {
        dsEntry = {
          id: dsId,
          type: source.type,
          schemaName: source.schemaName,
          objectName: source.objectName,
          columns: source.columns ? [...source.columns] : (existingDs ? [...existingDs.columns] : [])
        }
        draft.dataSources.push(dsEntry)
      } else if (source.columns && source.columns.length > 0 && dsEntry.columns.length === 0) {
        dsEntry.columns = [...source.columns]
      }

      if (nodeId === '__semantics__') {
        draft.outputNodeId = dsId
        return
      }

      const target = draft.calculationViews.find(n => n.id === nodeId)
      if (!target) return
      const maxInputs = NODE_TYPE_DEFINITIONS[target.type]?.maxInputs ?? 1
      if (!target.inputs.some(i => i.node === dsId)) {
        if (maxInputs === 1 && target.inputs.length >= 1) {
          target.inputs = [{ name: dsId, node: dsId }]
        } else if (target.inputs.length < maxInputs) {
          target.inputs.push({ name: dsId, node: dsId })
        }
      }
    })
  }

  function removeInputFromNode(nodeId: string, inputNodeId: string) {
    if (!model.value) return
    mutate(`Remove input ${inputNodeId} from ${nodeId}`, (draft) => {
      const node = draft.calculationViews.find(n => n.id === nodeId)
      if (!node) return
      node.inputs = node.inputs.filter(i => i.node !== inputNodeId)
      node.outputColumns = node.outputColumns.filter(c => c.sourceNode !== inputNodeId)
      // Garbage-collect unreferenced DataSources if no node or outputNodeId uses them
      const stillUsed =
        draft.outputNodeId === inputNodeId ||
        draft.calculationViews.some(n => n.inputs.some(i => i.node === inputNodeId))
      if (!stillUsed) {
        draft.dataSources = draft.dataSources.filter(d => d.id !== inputNodeId)
      }
    })
  }

  function swapNodeInputs(nodeId: string, indexA: number, indexB: number) {
    if (!model.value) return
    mutate(`Swap inputs on ${nodeId}`, (draft) => {
      const node = draft.calculationViews.find(n => n.id === nodeId)
      if (!node || !node.inputs[indexA] || !node.inputs[indexB]) return
      const tmp = node.inputs[indexA]
      node.inputs[indexA] = node.inputs[indexB]
      node.inputs[indexB] = tmp
      if (node.joinConfig && indexA === 0 && indexB === 1) {
        for (const cond of node.joinConfig.conditions) {
          const left = cond.leftColumn
          cond.leftColumn = cond.rightColumn
          cond.rightColumn = left
        }
      }
    })
  }

  function toggleNodeExpanded(nodeId: string) {
    if (!model.value) return
    const shapeName = nodeId === '__semantics__' ? 'Output' : nodeId
    const shape = model.value.layout.shapes.find(s => s.modelObjectName === shapeName)
    if (shape) {
      shape.expanded = !shape.expanded
    } else {
      model.value.layout.shapes.push({
        modelObjectName: shapeName,
        modelObjectNameSpace: nodeId === '__semantics__' ? 'MeasureGroup' : 'CalculationView',
        expanded: false,
        upperLeftCorner: { x: 200, y: 200 }
      })
    }
  }

  function setAllNodesExpanded(expanded: boolean) {
    if (!model.value) return
    for (const cv of model.value.calculationViews) {
      let shape = model.value.layout.shapes.find(s => s.modelObjectName === cv.id)
      if (shape) {
        shape.expanded = expanded
      } else {
        model.value.layout.shapes.push({
          modelObjectName: cv.id,
          modelObjectNameSpace: 'CalculationView',
          expanded,
          upperLeftCorner: { x: 200, y: 200 }
        })
      }
    }
  }

  /**
   * Propagate columns from `startNodeId` all the way up through ancestor nodes and into Semantics!
   */
  function propagateToSemantics(startNodeId?: string) {
    if (!model.value) return
    mutate('Propagate columns to Semantics', (draft) => {
      // Walk up from startNodeId if provided
      if (startNodeId && startNodeId !== '__semantics__') {
        let currentId: string | undefined = startNodeId
        const visited = new Set<string>()
        while (currentId && !visited.has(currentId)) {
          visited.add(currentId)
          const currNode = draft.calculationViews.find(n => n.id === currentId)
          if (!currNode) break
          const currCols = [
            ...currNode.outputColumns,
            ...currNode.calculatedColumns.map(cc => ({
              id: cc.id,
              name: cc.name,
              dataType: cc.dataType,
              aggregationType: cc.aggregationType,
              label: cc.label
            })),
            ...(currNode.rankConfig?.rankColumnName ? [{
              id: currNode.rankConfig.rankColumnName,
              name: currNode.rankConfig.rankColumnName,
              dataType: 'INTEGER'
            }] : []),
            ...(currNode.windowFunctionConfig?.functions.map(fn => ({
              id: fn.resultColumn,
              name: fn.resultColumn,
              dataType: fn.dataType || 'DECIMAL'
            })) || [])
          ]
          const parent = draft.calculationViews.find(other => other.inputs.some(i => i.node === currentId))
          if (!parent) break
          for (const col of currCols) {
            if (!parent.outputColumns.some(oc => oc.id === col.id)) {
              parent.outputColumns.push({
                id: col.id,
                name: col.name,
                dataType: col.dataType,
                sourceNode: currentId,
                aggregationType: parent.type === 'aggregation' && isNumericDataType(col.dataType) ? (col.aggregationType || 'sum') : undefined
              })
            }
          }
          currentId = parent.id
        }
      }

      // Sync Semantics from the root node (or root DataSource)
      syncDraftSemanticsFromRoot(draft)
    })
  }

  function syncDraftSemanticsFromRoot(draft: CalcViewModel) {
    const rootId = resolveRootOutputId(draft)
    draft.outputNodeId = rootId || draft.outputNodeId
    const rootNode = draft.calculationViews.find(n => n.id === rootId)
    const rootDs = !rootNode ? draft.dataSources.find(d => d.id === rootId) : undefined

    const candidateCols: Array<{ id: string; dataType: string; aggregationType?: string; label?: string; isKey?: boolean }> = []
    if (rootNode) {
      for (const c of rootNode.outputColumns) {
        if (!c.hidden) {
          candidateCols.push({ id: c.id, dataType: c.dataType, aggregationType: c.aggregationType, label: c.label, isKey: c.isKey })
        }
      }
      for (const cc of rootNode.calculatedColumns) {
        if (!cc.hidden) {
          candidateCols.push({ id: cc.id, dataType: cc.dataType, aggregationType: cc.aggregationType, label: cc.label })
        }
      }
      if (rootNode.rankConfig?.rankColumnName) {
        candidateCols.push({ id: rootNode.rankConfig.rankColumnName, dataType: 'INTEGER', label: rootNode.rankConfig.rankColumnName })
      }
      for (const wf of rootNode.windowFunctionConfig?.functions || []) {
        candidateCols.push({ id: wf.resultColumn, dataType: wf.dataType || 'DECIMAL', label: wf.resultColumn })
      }
    } else if (rootDs) {
      for (const c of rootDs.columns) {
        candidateCols.push({ id: c.name, dataType: c.dataType, isKey: c.isKey })
      }
    }

    const existingIds = new Set([
      ...draft.logicalModel.attributes.map(a => a.sourceColumn || a.id),
      ...draft.logicalModel.baseMeasures.map(m => m.sourceColumn || m.id)
    ])

    for (const cand of candidateCols) {
      if (existingIds.has(cand.id)) continue
      const shouldBeMeasure =
        draft.dataCategory === 'CUBE' &&
        !cand.isKey &&
        !cand.id.toUpperCase().endsWith('_ID') &&
        !cand.id.toUpperCase().endsWith('ID') &&
        (Boolean(cand.aggregationType) || isNumericDataType(cand.dataType))

      if (shouldBeMeasure) {
        draft.logicalModel.baseMeasures.push({
          id: cand.id,
          name: cand.id,
          dataType: cand.dataType || 'DECIMAL',
          semanticType: 'measure',
          aggregationType: cand.aggregationType || 'sum',
          label: cand.label || cand.id
        })
      } else {
        draft.logicalModel.attributes.push({
          id: cand.id,
          name: cand.id,
          dataType: cand.dataType || 'NVARCHAR',
          semanticType: 'attribute',
          isKey: cand.isKey,
          label: cand.label || cand.id
        })
      }
    }
  }

  function applyRawXml(xml: string) {
    const parsed = parseCalcView(xml)
    if (!model.value) {
      loadModel(parsed)
      return
    }
    mutate('Apply XML source edits', (draft) => {
      Object.assign(draft, parsed)
    })
  }

  /**
   * Populate DataSource column metadata silently without creating undo entries.
   */
  function populateDataSourceColumnsSilently(dsId: string, columns: ColumnInfo[]) {
    if (!model.value || columns.length === 0) return
    const ds = model.value.dataSources.find(d => d.id === dsId || d.objectName === dsId)
    if (ds) {
      ds.columns = columns
    }
  }

  function mapColumn(nodeId: string, column: Column) {
    if (!model.value) return
    undoRedo.push(new MapColumnCommand(model as Ref<CalcViewModel>, nodeId, column))
  }

  function unmapColumn(nodeId: string, columnId: string) {
    if (!model.value) return
    undoRedo.push(new UnmapColumnCommand(model as Ref<CalcViewModel>, nodeId, columnId))
  }

  function addJoinCondition(nodeId: string, condition: JoinCondition) {
    if (!model.value) return
    undoRedo.push(new AddJoinConditionCommand(model as Ref<CalcViewModel>, nodeId, condition))
  }

  function removeJoinCondition(nodeId: string, index: number) {
    if (!model.value) return
    undoRedo.push(new RemoveJoinConditionCommand(model as Ref<CalcViewModel>, nodeId, index))
  }

  function addCalculatedColumn(nodeId: string, column: CalculatedColumn) {
    if (!model.value) return
    undoRedo.push(new AddCalculatedColumnCommand(model as Ref<CalcViewModel>, nodeId, column))
  }

  function removeCalculatedColumn(nodeId: string, columnId: string) {
    if (!model.value) return
    undoRedo.push(new RemoveCalculatedColumnCommand(model as Ref<CalcViewModel>, nodeId, columnId))
  }

  function updateCalculatedColumn(nodeId: string, columnId: string, updates: Partial<CalculatedColumn>) {
    if (!model.value) return
    undoRedo.push(new UpdateCalculatedColumnCommand(model as Ref<CalcViewModel>, nodeId, columnId, updates))
  }

  function setFilterExpression(nodeId: string, expression: string | undefined) {
    if (!model.value) return
    undoRedo.push(new SetFilterExpressionCommand(model as Ref<CalcViewModel>, nodeId, expression))
  }

  function addVariable(variable: Variable) {
    if (!model.value) return
    undoRedo.push(new AddVariableCommand(model as Ref<CalcViewModel>, variable))
  }

  function removeVariable(variableId: string) {
    if (!model.value) return
    undoRedo.push(new RemoveVariableCommand(model as Ref<CalcViewModel>, variableId))
  }

  function updateVariable(variableId: string, updates: Partial<Variable>) {
    if (!model.value) return
    undoRedo.push(new UpdateVariableCommand(model as Ref<CalcViewModel>, variableId, updates))
  }

  function addHierarchy(hierarchy: Hierarchy) {
    if (!model.value) return
    undoRedo.push(new AddHierarchyCommand(model as Ref<CalcViewModel>, hierarchy))
  }

  function removeHierarchy(hierarchyId: string) {
    if (!model.value) return
    undoRedo.push(new RemoveHierarchyCommand(model as Ref<CalcViewModel>, hierarchyId))
  }

  function addRestrictedMeasure(measure: RestrictedMeasure) {
    if (!model.value) return
    undoRedo.push(new AddRestrictedMeasureCommand(model as Ref<CalcViewModel>, measure))
  }

  function removeRestrictedMeasure(measureId: string) {
    if (!model.value) return
    undoRedo.push(new RemoveRestrictedMeasureCommand(model as Ref<CalcViewModel>, measureId))
  }

  function updateColumnProperties(collectionKey: 'attributes' | 'baseMeasures', columnId: string, updates: Partial<Column>) {
    if (!model.value) return
    undoRedo.push(new UpdateColumnPropertiesCommand(model as Ref<CalcViewModel>, collectionKey, columnId, updates))
  }

  function renameNode(oldId: string, newId: string) {
    if (!model.value) return
    if (model.value.calculationViews.some(n => n.id === newId)) return
    undoRedo.push(new RenameNodeCommand(model as Ref<CalcViewModel>, oldId, newId))
  }

  function moveNode(nodeId: string, position: { x: number; y: number }) {
    if (!model.value) return
    undoRedo.push(new MoveNodeCommand(model as Ref<CalcViewModel>, nodeId, position))
  }

  return {
    model,
    undoRedo,
    validationIssues,
    vueFlowNodes,
    vueFlowEdges,
    loadModel,
    mutate,
    addNode,
    removeNode,
    removeNodeKeepFlow,
    duplicateNode,
    connectNodes,
    disconnectNodes,
    addDataSourceToNode,
    removeInputFromNode,
    swapNodeInputs,
    toggleNodeExpanded,
    setAllNodesExpanded,
    propagateToSemantics,
    applyRawXml,
    populateDataSourceColumnsSilently,
    mapColumn,
    unmapColumn,
    addJoinCondition,
    removeJoinCondition,
    addCalculatedColumn,
    removeCalculatedColumn,
    updateCalculatedColumn,
    setFilterExpression,
    addVariable,
    removeVariable,
    updateVariable,
    addHierarchy,
    removeHierarchy,
    addRestrictedMeasure,
    removeRestrictedMeasure,
    updateColumnProperties,
    renameNode,
    moveNode
  }
}
