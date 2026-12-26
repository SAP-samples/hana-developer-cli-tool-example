import { XMLParser } from 'fast-xml-parser'
import type {
  CalcViewModel, CalcViewNode, DataSource, Column, ColumnInfo, ColumnMapping,
  LogicalModel, NodeShape, LayoutInfo,
  NodeType, NodeInput, Variable, VariableMapping,
  JoinConfig, JoinCondition, JoinType, JoinCardinality,
  RankConfig, WindowFunctionConfig, WindowFunctionDef,
  TableFunctionConfig, HierarchyFunctionConfig, AnonymizeConfig,
  CalculatedColumn, Hierarchy, HierarchyLevel,
  RestrictedMeasure, RestrictionFilter, SharedDimensionJoin,
  MeasureConversion, ExceptionAggregation, ExpressionLanguage
} from './types'

const ARRAY_ELEMENTS = new Set([
  'DataSource', 'calculationView', 'viewAttribute', 'input',
  'mapping', 'attribute', 'measure', 'shape', 'localVariable', 'variable',
  'variableMapping', 'calculatedAttribute', 'calculatedMeasure',
  'restrictedMeasure', 'joinAttribute', 'calculatedViewAttribute',
  'level', 'hierarchy', 'inlineHierarchy', 'valueFilter', 'filter',
  'partitionViewAttributeName', 'order', 'function', 'argument',
  'orderAttribute', 'partitionAttribute', 'logicalJoin', 'attributeRef',
  'attributeName', 'listEntry', 'parameter'
])

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseAttributeValue: false,
  parseTagValue: false,
  trimValues: true,
  isArray: (name, jpath) => {
    // <calculationView><filter> is a single filter node, whereas <restriction><filter> is an array
    if (name === 'filter') {
      return String(jpath).includes('restriction')
    }
    return ARRAY_ELEMENTS.has(name)
  }
})

function ensureArray<T = any>(val: any): T[] {
  if (val === undefined || val === null || val === '') return []
  return Array.isArray(val) ? val : [val]
}

function stripHash(ref: string | undefined): string {
  if (!ref) return ''
  return ref.startsWith('#') ? ref.slice(1) : ref
}

function extractDescription(descriptions: any): string {
  if (!descriptions) return ''
  if (Array.isArray(descriptions)) {
    for (const d of descriptions) {
      if (d && d['@_defaultDescription']) return String(d['@_defaultDescription'])
    }
    return ''
  }
  return descriptions['@_defaultDescription'] || ''
}

export function parseCalcView(xml: string): CalcViewModel {
  const parsed = parser.parse(xml)
  const scenario = parsed['Calculation:scenario'] || parsed['scenario']
  if (!scenario) {
    throw new Error('Invalid .hdbcalculationview XML: missing <Calculation:scenario> root element')
  }

  const rawAttrs: Record<string, string> = {}
  for (const [k, v] of Object.entries(scenario)) {
    if (k.startsWith('@_') && typeof v === 'string') {
      rawAttrs[k] = v
    }
  }

  const dataSources = parseDataSources(scenario.dataSources)
  const calculationViews = parseCalculationViews(scenario.calculationViews)
  const inlineHierarchies = parseInlineHierarchies(scenario.inlineHierarchy)
  const logicalModel = parseLogicalModel(scenario.logicalModel, inlineHierarchies)

  // Infer offline columns for DataSources from existing <input><mapping> references
  inferDataSourceColumnsFromMappings(dataSources, calculationViews, logicalModel, scenario.logicalModel?.['@_id'])

  const starJoin = Boolean(
    (logicalModel.sharedDimensions && logicalModel.sharedDimensions.length > 0) ||
    ensureArray(scenario.layout?.shapes?.shape).some(
      (s: any) => s['@_modelObjectNameSpace'] === 'StarJoinViewNodeInput' || s['@_modelObjectNameSpace'] === 'StarJoinViewNodeSharedCV'
    )
  )

  return {
    id: scenario['@_id'] || 'UNTITLED_VIEW',
    description: extractDescription(scenario.descriptions),
    dataCategory: (scenario['@_dataCategory'] as any) || 'DEFAULT',
    applyPrivilegeType: scenario['@_applyPrivilegeType'] || (scenario['@_checkAnalyticPrivileges'] === 'true' ? 'ANALYTIC_PRIVILEGE' : 'NONE'),
    schemaVersion: scenario['@_schemaVersion'] || '3.0',
    outputViewType: scenario['@_outputViewType'] as any,
    dimensionType: scenario['@_dimensionType'] as any,
    defaultClient: scenario['@_defaultClient'],
    defaultLanguage: scenario['@_defaultLanguage'],
    visibility: scenario['@_visibility'] as any,
    cacheInvalidationPeriod: scenario['@_cacheInvalidationPeriod'] as any,
    enforceSqlExecution: scenario['@_enforceSqlExecution'] !== undefined ? scenario['@_enforceSqlExecution'] === 'true' : undefined,
    hierarchyGeneration: scenario['@_hierarchyGeneration'] as any,
    maskMode: scenario['@_maskMode'] as any,
    pruningTable: scenario['@_pruningTable'] || undefined,
    deprecated: scenario['@_deprecated'] === 'true' ? true : undefined,
    deprecationOption: scenario['@_deprecationOption'] as any,
    deprecationNote: scenario['@_deprecationNote'] || undefined,
    starJoin: starJoin || undefined,
    dataSources,
    calculationViews,
    logicalModel,
    localVariables: parseVariables(scenario.localVariables),
    variableMappings: parseVariableMappings(scenario.variableMappings),
    layout: parseLayout(scenario.layout),
    _unknownElements: [],
    _rawScenarioAttrs: rawAttrs,
    outputNodeId: stripHash(scenario.logicalModel?.['@_id']) || undefined
  }
}

function parseDataSources(ds: any): DataSource[] {
  if (!ds || !ds.DataSource) return []
  const sources = ensureArray(ds.DataSource)
  return sources.map((s: any): DataSource => {
    const uri = typeof s.resourceUri === 'string' ? s.resourceUri : (s.resourceUri?.['#text'] || s['@_id'])
    const result: DataSource = {
      id: stripHash(s['@_id']),
      type: inferDataSourceType(s, uri),
      schemaName: s['@_schemaName'] || s.columnObject?.['@_schemaName'],
      objectName: stripHash(uri),
      columns: []
    }
    if (s['@_temporalSource'] === 'true') {
      result.temporalSource = true
      result.systemTime1 = s['@_systemTime1']
      result.systemTime2 = s['@_systemTime2']
    }
    return result
  })
}

function inferDataSourceType(source: any, uri: string): DataSource['type'] {
  const rawType = (source['@_type'] || '').toUpperCase()
  if (rawType === 'CALCULATION_VIEW' || rawType === 'CALCULATIONVIEW') return 'calculationView'
  if (rawType === 'TABLE_FUNCTION' || rawType === 'TABLEFUNCTION') return 'tableFunction'
  if (rawType === 'DATA_BASE_VIEW' || rawType === 'VIEW') return 'view'
  if (rawType === 'DATA_BASE_TABLE' || rawType === 'TABLE') return 'table'
  if (uri && uri.includes('::') && !rawType) {
    // Could be a namespaced table or calculation view; default to calculationView only if explicitly marked, otherwise table
  }
  return 'table'
}

function parseCalculationViews(cv: any): CalcViewNode[] {
  if (!cv || !cv.calculationView) return []
  return ensureArray(cv.calculationView).map(parseCalcViewNode)
}

function parseCalcViewNode(node: any): CalcViewNode {
  const nodeType = inferNodeType(node)
  const inputs = parseInputs(node.input)
  let outputColumns = parseViewAttributes(node.viewAttributes, inputs)

  const filterRaw = node.filter
  let filterExpression: string | undefined
  if (typeof filterRaw === 'string') {
    filterExpression = filterRaw || undefined
  } else if (filterRaw && typeof filterRaw === 'object') {
    filterExpression = filterRaw.formula || filterRaw['#text'] || undefined
  }

  const result: CalcViewNode = {
    id: stripHash(node['@_id']),
    description: extractDescription(node.descriptions) || undefined,
    type: nodeType,
    inputs,
    outputColumns,
    calculatedColumns: parseCalculatedViewAttributes(node.calculatedViewAttributes),
    filterExpression,
    filterExpressionLanguage: (node['@_filterExpressionLanguage'] as ExpressionLanguage) || undefined,
    keepFlag: node['@_keepFlag'] === 'true' ? true : undefined
  }

  if (nodeType === 'join' || nodeType === 'nonEquiJoin') {
    const { joinConfig, hiddenJoinAttrIds } = parseJoinConfig(node, nodeType, inputs)
    result.joinConfig = joinConfig
    if (hiddenJoinAttrIds.size > 0) {
      result.outputColumns = result.outputColumns.filter(c => !hiddenJoinAttrIds.has(c.id))
    }
  } else if (nodeType === 'rank') {
    result.rankConfig = parseRankConfig(node)
  } else if (nodeType === 'windowFunction') {
    result.windowFunctionConfig = parseWindowFunctionConfig(node)
  } else if (nodeType === 'union') {
    result.unionConfig = {
      pruningType: node['@_pruningTable'] ? 'CONFIG_TABLE' : 'NONE'
    }
  } else if (nodeType === 'tableFunction') {
    result.tableFunctionConfig = parseTableFunctionConfig(node)
  } else if (nodeType === 'hierarchyFunction') {
    result.hierarchyFunctionConfig = parseHierarchyFunctionConfig(node, inputs)
  } else if (nodeType === 'anonymize') {
    result.anonymizeConfig = parseAnonymizeConfig(node)
  }

  return result
}

function inferNodeType(node: any): NodeType {
  const xsiType = node['@_xsi:type'] || ''
  if (xsiType.includes('NonEquiJoinView')) return 'nonEquiJoin'
  if (xsiType.includes('JoinView')) return 'join'
  if (xsiType.includes('UnionView')) return 'union'
  if (xsiType.includes('MinusView')) return 'minus'
  if (xsiType.includes('IntersectView')) return 'intersect'
  if (xsiType.includes('AggregationView')) return 'aggregation'
  if (xsiType.includes('RankView')) return 'rank'
  if (xsiType.includes('WindowFunctionView')) return 'windowFunction'
  if (xsiType.includes('TableFunctionView')) return 'tableFunction'
  if (xsiType.includes('HierarchyView') || xsiType.includes('HierarchyFunctionView')) return 'hierarchyFunction'
  if (xsiType.includes('AnonymizeView')) return 'anonymize'
  if (xsiType.includes('ProjectionView')) return 'projection'
  return 'projection'
}

function parseInputs(inputRaw: any): NodeInput[] {
  if (!inputRaw) return []
  return ensureArray(inputRaw).map((i: any): NodeInput => {
    const nodeRef = stripHash(i['@_node'])
    const rawMappings = ensureArray(i.mapping)
    const mappings: ColumnMapping[] = rawMappings.map((m: any): ColumnMapping => {
      const xsi = m['@_xsi:type'] || ''
      if (xsi.includes('ConstantAttributeMapping')) {
        return {
          type: 'constant',
          target: m['@_target'] || '',
          constantValue: m['@_value'] ?? '',
          isNull: m['@_null'] === 'true'
        }
      }
      return {
        type: 'attribute',
        target: m['@_target'] || '',
        source: m['@_source'] || m['@_target'] || ''
      }
    })

    const result: NodeInput = {
      name: stripHash(i['@_name']) || nodeRef,
      node: nodeRef
    }
    if (mappings.length > 0) result.mappings = mappings
    if (i['@_emptyUnionBehavior']) result.emptyUnionBehavior = i['@_emptyUnionBehavior'] as any
    if (i['@_tableParameterName']) result.tableParameterName = i['@_tableParameterName']
    return result
  })
}

function parseViewAttributes(va: any, inputs: NodeInput[]): Column[] {
  if (!va || !va.viewAttribute) return []
  // Build target -> { source, sourceNode } lookup from non-union single/join inputs
  const sourceByTarget = new Map<string, { source: string; sourceNode: string }>()
  for (const inp of inputs) {
    for (const m of inp.mappings || []) {
      if (m.type === 'attribute' && m.source && !sourceByTarget.has(m.target)) {
        sourceByTarget.set(m.target, { source: m.source, sourceNode: inp.node })
      }
    }
  }

  return ensureArray(va.viewAttribute).map((a: any): Column => {
    const id = a['@_id']
    const mapped = sourceByTarget.get(id)
    const col: Column = {
      id,
      name: id,
      dataType: a['@_datatype'] || '',
      semanticType: a['@_semanticType'] as any,
      aggregationType: a['@_aggregationType']
    }
    if (a['@_length']) col.length = parseInt(a['@_length'], 10)
    if (a['@_scale']) col.scale = parseInt(a['@_scale'], 10)
    if (a['@_hidden'] === 'true') col.hidden = true
    if (a['@_keepFlag'] === 'true') col.keepFlag = true
    if (a['@_transparentFilter'] === 'true') col.transparentFilter = true
    const desc = extractDescription(a.descriptions)
    if (desc && desc !== id) col.label = desc
    if (mapped) {
      if (mapped.source !== id) col.sourceColumn = mapped.source
      col.sourceNode = mapped.sourceNode
    }
    return col
  })
}

function parseCalculatedViewAttributes(cva: any): CalculatedColumn[] {
  if (!cva || !cva.calculatedViewAttribute) return []
  return ensureArray(cva.calculatedViewAttribute).map((a: any): CalculatedColumn => {
    const col: CalculatedColumn = {
      id: a['@_id'],
      name: a['@_id'],
      dataType: a['@_datatype'] || 'NVARCHAR',
      expression: typeof a.formula === 'string' ? a.formula : (a.formula?.['#text'] || ''),
      aggregationType: a['@_aggregationType'],
      expressionLanguage: (a['@_expressionLanguage'] as ExpressionLanguage) || undefined
    }
    if (a['@_length']) col.length = parseInt(a['@_length'], 10)
    if (a['@_precision']) col.precision = parseInt(a['@_precision'], 10)
    if (a['@_scale']) col.scale = parseInt(a['@_scale'], 10)
    if (a['@_hidden'] === 'true') col.hidden = true
    const desc = extractDescription(a.descriptions)
    if (desc) col.label = desc
    return col
  })
}

function parseJoinConfig(
  cv: any,
  nodeType: 'join' | 'nonEquiJoin',
  inputs: NodeInput[]
): { joinConfig: JoinConfig; hiddenJoinAttrIds: Set<string> } {
  const rawJoinType = cv['@_joinType'] || 'inner'
  const joinType: JoinType = rawJoinType === 'textTable' ? 'textJoin' : (rawJoinType as JoinType)
  const cardinality = parseCardinality(cv['@_cardinality'] || 'C1_1')
  const hiddenJoinAttrIds = new Set<string>()
  const hiddenAttrSet = new Set(
    ensureArray(cv.viewAttributes?.viewAttribute)
      .filter((va: any) => va['@_hidden'] === 'true' && String(va['@_id'] || '').startsWith('JOIN$'))
      .map((va: any) => String(va['@_id']))
  )

  const conditions: JoinCondition[] = []
  if (nodeType === 'nonEquiJoin' && cv.joinExpression) {
    const expr = typeof cv.joinExpression === 'string'
      ? cv.joinExpression
      : (cv.joinExpression['#text'] || '')
    // Parse simple clauses like "Left"."COL1"="Right"."COL2" and "Left"."PRICE">"Right"."MEAN"
    const clauseRe = /"[^"]+"\."([^"]+)"\s*(=|!=|<=|>=|<|>)\s*"[^"]+"\."([^"]+)"/g
    let match: RegExpExecArray | null
    while ((match = clauseRe.exec(expr)) !== null) {
      conditions.push({
        leftColumn: match[1],
        operator: match[2] as JoinCondition['operator'],
        rightColumn: match[3]
      })
    }
    return {
      joinConfig: {
        joinType,
        cardinality,
        conditions,
        dynamic: cv['@_dynamic'] === 'true' ? true : undefined,
        optimizeJoinColumns: cv['@_optimizeJoinColumns'] === 'true' ? true : undefined,
        joinExpression: expr
      },
      hiddenJoinAttrIds
    }
  }

  const joinAttributes = ensureArray(cv.joinAttribute)
  const leftMappings = inputs[0]?.mappings || []
  const rightMappings = inputs[1]?.mappings || []

  for (const ja of joinAttributes) {
    const attrName = typeof ja === 'string' ? ja : (ja['@_name'] || '')
    if (!attrName) continue

    const leftMap = leftMappings.find(m => m.type === 'attribute' && m.target === attrName)
    const rightMap = rightMappings.find(m => m.type === 'attribute' && m.target === attrName)

    let leftCol = leftMap?.source || attrName
    let rightCol = rightMap?.source || attrName

    if (!leftMap && !rightMap && attrName.startsWith('JOIN$')) {
      const parts = attrName.slice(5).split('$')
      if (parts.length >= 2) {
        leftCol = parts[0]
        rightCol = parts.slice(1).join('$')
      }
    }

    if (hiddenAttrSet.has(attrName)) {
      hiddenJoinAttrIds.add(attrName)
    }

    conditions.push({
      leftColumn: leftCol,
      rightColumn: rightCol,
      operator: (ja['@_operator'] as JoinCondition['operator']) || '='
    })
  }

  return {
    joinConfig: {
      joinType,
      cardinality,
      conditions,
      dynamic: cv['@_dynamic'] === 'true' ? true : undefined,
      languageColumn: cv['@_languageColumn'] || undefined,
      optimizeJoinColumns: cv['@_optimizeJoinColumns'] === 'true' ? true : undefined
    },
    hiddenJoinAttrIds
  }
}

function parseCardinality(raw: string): JoinCardinality {
  const map: Record<string, JoinCardinality> = {
    'C1_1': '1..1',
    'C1_N': '1..N',
    'CN_1': 'N..1',
    'CN_N': 'N..M',
    'CN_M': 'N..M',
    '1..1': '1..1',
    '1..N': '1..N',
    'N..1': 'N..1',
    'N..M': 'N..M'
  }
  return map[raw] || '1..1'
}

function parseRankConfig(node: any): RankConfig {
  const rf = node.rankingFilter || {}
  const partitions = ensureArray(rf.partitionViewAttributeName).map((p: any) =>
    typeof p === 'string' ? p : (p['@_id'] || '')
  ).filter(Boolean)

  const orders = ensureArray(rf.order).map((o: any) => ({
    column: o['@_byViewAttributeName'] || o['@_column'] || '',
    direction: ((o['@_direction'] || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC') as 'ASC' | 'DESC'
  })).filter(o => o.column)

  const threshold = rf.rankThreshold || {}
  const rawCount = threshold['@_value'] ?? threshold['@_constantValue'] ?? rf['@_value'] ?? '10'
  const count = parseInt(String(rawCount), 10) || 10
  const variableName = threshold['@_variableName'] || undefined
  const allValues = threshold['@_allValues'] === 'true' ? true : undefined
  const rankColumnName = typeof rf.rankViewAttributeName === 'string'
    ? rf.rankViewAttributeName
    : (rf.rankViewAttributeName?.['@_id'] || undefined)

  const thresholdType: 'top' | 'bottom' =
    rf['@_thresholdType'] === 'bottom' || (orders.length > 0 && orders[0].direction === 'ASC' && rf['@_offsetReference'] === 'BACK')
      ? 'bottom'
      : 'top'

  return {
    rankType: (rf['@_type'] as RankConfig['rankType']) || 'RANK',
    orderBy: orders,
    thresholdType,
    count,
    variableName,
    allValues,
    offset: rf['@_offset'] !== undefined ? parseInt(String(rf['@_offset']), 10) : undefined,
    partitionColumns: partitions,
    dynamicPartitionAttributes: rf['@_dynamicPartitionAttributes'] === 'true' ? true : undefined,
    rankColumnName
  }
}

function parseWindowFunctionConfig(node: any): WindowFunctionConfig {
  const funcs = ensureArray(node.functions?.function).map((fn: any, idx: number): WindowFunctionDef => {
    const args = ensureArray(fn.arguments?.argument).map((a: any) =>
      typeof a === 'string' ? a : String(a?.['#text'] ?? '')
    )
    const rc = fn.resultColumn
    const resultColumn = typeof rc === 'string' ? rc : (rc?.['#text'] || rc?.['@_id'] || `WinCol_${idx + 1}`)
    return {
      id: `wf_${idx + 1}`,
      name: (fn['@_name'] || 'ROW_NUMBER') as WindowFunctionDef['name'],
      arguments: args,
      resultColumn,
      dataType: (typeof rc === 'object' && rc?.['@_datatype']) || 'DECIMAL',
      length: typeof rc === 'object' && rc?.['@_length'] ? parseInt(rc['@_length'], 10) : undefined,
      scale: typeof rc === 'object' && rc?.['@_scale'] ? parseInt(rc['@_scale'], 10) : undefined
    }
  })

  const orderBy = ensureArray(node.orderAttributes?.orderAttribute).map((oa: any) => ({
    column: typeof oa === 'string' ? oa : (oa['#text'] || oa['@_name'] || ''),
    direction: ((oa['@_direction'] || 'ASC').toUpperCase() === 'DESC' ? 'DESC' : 'ASC') as 'ASC' | 'DESC'
  })).filter(o => o.column)

  const partitionColumns = ensureArray(node.partitionAttributes?.partitionAttribute).map((pa: any) =>
    typeof pa === 'string' ? pa : (pa['#text'] || pa['@_name'] || '')
  ).filter(Boolean)

  return { functions: funcs, partitionColumns, orderBy }
}

function parseTableFunctionConfig(node: any): TableFunctionConfig {
  const rawName = node['@_tableFunctionName'] || ''
  let schemaName = node['@_schemaName'] || ''
  let functionName = rawName
  if (rawName.includes('.') && !rawName.includes('::')) {
    const parts = rawName.split('.')
    schemaName = schemaName || parts[0]
    functionName = parts.slice(1).join('.')
  }
  const paramMappings = ensureArray(node.variableMapping).map((vm: any) => {
    const paramName = vm.targetVariable?.['@_name'] || vm['@_target'] || ''
    const rawLv = Array.isArray(vm.localVariable) ? vm.localVariable[0] : vm.localVariable
    const localVar = typeof rawLv === 'string' ? rawLv : rawLv?.['#text']
    const constVal = vm['@_constantValue'] ?? vm.constantValue
    return {
      paramName,
      value: localVar || String(constVal ?? ''),
      isVariable: Boolean(localVar)
    }
  }).filter(p => p.paramName)

  return { schemaName, functionName, parameterMappings: paramMappings }
}

function parseHierarchyFunctionConfig(node: any, inputs: NodeInput[]): HierarchyFunctionConfig {
  const hp = node.hierarchyParameters || {}
  return {
    hierarchyType: (node['@_hierarchyType'] || hp['@_hierarchyType'] || 'parentChild') as 'leveled' | 'parentChild',
    sourceNode: inputs[0]?.node || hp['@_sourceNode'] || '',
    parentColumn: node['@_parentColumn'] || hp['@_parentColumn'] || undefined,
    childColumn: node['@_childColumn'] || hp['@_childColumn'] || undefined,
    startRankColumn: node['@_startRankColumn'] || undefined,
    depth: node['@_depth'] ? parseInt(node['@_depth'], 10) : undefined,
    orphanHandling: node['@_orphanHandling'] as any,
    cycleHandling: node['@_cycleHandling'] as any,
    levels: parseLevels(node.levels)
  }
}

function parseAnonymizeConfig(node: any): AnonymizeConfig {
  const rawMethod = (node['@_method'] || node.anonymizationMethod?.['@_type'] || 'kAnonymity') as string
  const method: AnonymizeConfig['method'] =
    rawMethod.toLowerCase().includes('differential') ? 'differentialPrivacy'
    : rawMethod.toLowerCase().includes('diversity') ? 'lDiversity'
    : 'kAnonymity'

  const params = ensureArray(node.parameter)
  const getParam = (name: string) => params.find((p: any) => p['@_name'] === name)?.['@_value']

  return {
    method,
    k: Number(node['@_k'] ?? getParam('k') ?? 5),
    l: node['@_l'] || getParam('l') ? Number(node['@_l'] ?? getParam('l')) : undefined,
    epsilon: node['@_epsilon'] || getParam('epsilon') ? Number(node['@_epsilon'] ?? getParam('epsilon')) : undefined,
    sensitivity: node['@_sensitivity'] || getParam('sensitivity') ? Number(node['@_sensitivity'] ?? getParam('sensitivity')) : undefined,
    sequenceColumn: node['@_sequenceColumn'] || getParam('sequenceColumn') || undefined,
    sensitiveColumn: node['@_sensitiveColumn'] || getParam('sensitiveColumn') || undefined
  }
}

function parseInlineHierarchies(inlineRaw: any): Hierarchy[] {
  if (!inlineRaw) return []
  return ensureArray(inlineRaw).map((h: any): Hierarchy => {
    const xsi = h['@_xsi:type'] || ''
    const isParentChild = xsi.includes('ParentChild') || h['@_type'] === 'parentChild' || Boolean(h.attributeParentPair)
    const pair = ensureArray(h.attributeParentPair)[0]
    const rawLevels = ensureArray(h.levels?.level)
    const levels: HierarchyLevel[] | undefined = !isParentChild && rawLevels.length > 0
      ? rawLevels.map((l: any, idx: number): HierarchyLevel => {
          const col = l['@_levelAttribute'] || l['@_column'] || ''
          const lvl: HierarchyLevel = {
            name: l['@_name'] || col || `Level_${idx + 1}`,
            column: col,
            ordinal: parseInt(l['@_order'] || l['@_ordinal'] || String(idx + 1), 10)
          }
          if (l['@_orderAttribute'] && l['@_orderAttribute'] !== col) {
            lvl.orderAttribute = l['@_orderAttribute']
          }
          if (l['@_sortDirection'] && l['@_sortDirection'] !== 'ASC') {
            lvl.sortDirection = l['@_sortDirection'] as 'ASC' | 'DESC'
          }
          return lvl
        })
      : undefined

    return {
      id: h['@_id'],
      name: extractDescription(h.descriptions) || h['@_id'],
      type: isParentChild ? 'parentChild' : 'leveled',
      levels,
      parentColumn: pair?.['@_parentAttribute'] || h.parentColumn || undefined,
      childColumn: pair?.['@_attribute'] || h.childColumn || undefined,
      rootNodeVisibility: h['@_rootNodeVisibility'] as any,
      orphanedNodesHandling: h['@_orphanedNodesHandling'] as any,
      cycleHandling: h['@_cycleHandling'] as any,
      aggregateAllNodes: h['@_aggregateAllNodes'] !== undefined ? h['@_aggregateAllNodes'] === 'true' : undefined
    }
  })
}

function parseLogicalModel(lm: any, inlineHierarchies: Hierarchy[] = []): LogicalModel {
  if (!lm) {
    return {
      attributes: [],
      calculatedAttributes: [],
      baseMeasures: [],
      calculatedMeasures: [],
      restrictedMeasures: [],
      hierarchies: inlineHierarchies
    }
  }
  const legacyHierarchies = parseHierarchies(lm.hierarchies)
  const mergedHierarchies = [...inlineHierarchies]
  for (const lh of legacyHierarchies) {
    if (!mergedHierarchies.some(h => h.id === lh.id)) mergedHierarchies.push(lh)
  }

  const sharedDimensions = parseSharedDimensions(lm.sharedDimensions)
  // Filter out internal `$local` star-join helper attributes from user-visible attributes if desired,
  // UNLESS there are no sharedDimensions. Keep real attributes intact.
  const allAttrs = parseAttributes(lm.attributes)
  const attributes = sharedDimensions.length > 0
    ? allAttrs.filter(a => !a.id.endsWith('$local'))
    : allAttrs

  return {
    attributes,
    calculatedAttributes: parseCalculatedLogicalAttributes(lm.calculatedAttributes),
    baseMeasures: parseMeasures(lm.baseMeasures),
    calculatedMeasures: parseCalculatedMeasures(lm.calculatedMeasures),
    restrictedMeasures: parseRestrictedMeasures(lm.restrictedMeasures),
    hierarchies: mergedHierarchies,
    ...(sharedDimensions.length > 0 ? { sharedDimensions } : {})
  }
}

function parseAttributes(attrs: any): Column[] {
  if (!attrs || !attrs.attribute) return []
  return ensureArray(attrs.attribute).map((a: any): Column => {
    const id = a['@_id']
    const sourceCol = a.keyMapping?.['@_columnName']
    const col: Column = {
      id,
      name: id,
      dataType: a['@_datatype'] || '',
      label: extractDescription(a.descriptions),
      semanticType: 'attribute',
      hidden: a['@_hidden'] === 'true'
    }
    if (sourceCol && sourceCol !== id) col.sourceColumn = sourceCol
    if (a['@_key'] === 'true') col.isKey = true
    if (a['@_order']) col.order = parseInt(a['@_order'], 10)
    if (a['@_displayAttribute'] === 'true') col.displayAttribute = true
    if (a['@_descriptionColumnName']) col.descriptionColumnName = a['@_descriptionColumnName']
    if (a['@_semanticType'] && a['@_semanticType'] !== 'empty') col.semanticSubType = a['@_semanticType']
    if (typeof a.maskingExpression === 'string' && a.maskingExpression) {
      col.maskingExpression = a.maskingExpression
    }
    return col
  })
}

function parseMeasures(measures: any): Column[] {
  if (!measures || !measures.measure) return []
  return ensureArray(measures.measure).map((m: any): Column => {
    const id = m['@_id']
    const sourceCol = m.measureMapping?.['@_columnName']
    const col: Column = {
      id,
      name: id,
      dataType: m['@_datatype'] || '',
      label: extractDescription(m.descriptions),
      semanticType: 'measure',
      aggregationType: m['@_aggregationType'] || 'sum',
      hidden: m['@_hidden'] === 'true'
    }
    if (sourceCol && sourceCol !== id) col.sourceColumn = sourceCol
    if (m['@_order']) col.order = parseInt(m['@_order'], 10)
    if (m['@_measureType']) col.measureType = m['@_measureType'] as any
    if (m['@_semanticType'] && m['@_semanticType'] !== 'empty') col.semanticSubType = m['@_semanticType']
    if (typeof m.maskingExpression === 'string' && m.maskingExpression) {
      col.maskingExpression = m.maskingExpression
    }
    const conv = parseMeasureConversion(m.measureConversion)
    if (conv) col.conversion = conv
    const exc = parseExceptionAggregation(m.exceptionAggregation || m.exceptionAggregationMetadata, m['@_exceptionAggregationType'])
    if (exc) col.exceptionAggregation = exc
    return col
  })
}

function parseMeasureConversion(mc: any): MeasureConversion | undefined {
  if (!mc) return undefined
  const xsi = mc['@_xsi:type'] || ''
  const isUnit = xsi.includes('UnitConversion') || mc['@_type'] === 'unit'
  const srcAttr = ensureArray(mc.sourceCurrency?.attribute)[0]?.['@_name'] || ensureArray(mc.sourceUnit?.attribute)[0]?.['@_name']
  const srcFixed = mc.sourceCurrency?.['#text'] || mc.sourceUnit?.['#text'] || mc['@_sourceUnit'] || ''
  const tgtParam = mc.targetCurrency?.['@_parameterName'] || mc.targetUnit?.['@_parameterName']
  const tgtAttr = ensureArray(mc.targetCurrency?.attribute)[0]?.['@_name'] || ensureArray(mc.targetUnit?.attribute)[0]?.['@_name']
  const tgtFixed = mc.targetCurrency?.['#text'] || mc.targetUnit?.['#text'] || mc['@_targetUnit'] || ''
  const refParam = mc.referenceDate?.['@_parameterName']
  const refAttr = ensureArray(mc.referenceDate?.attribute)[0]?.['@_name']
  const refFixed = mc.referenceDate?.['@_fixed'] || mc['@_referenceDate']
  return {
    type: isUnit ? 'unit' : 'currency',
    client: mc.client?.['@_fixed'] || mc['@_client'],
    schema: mc.schema?.['@_schemaName'] || mc['@_schema'],
    sourceUnit: srcAttr || srcFixed,
    sourceUnitIsColumn: Boolean(srcAttr),
    targetUnit: tgtParam || tgtAttr || tgtFixed,
    targetUnitIsParameter: Boolean(tgtParam),
    targetUnitIsColumn: Boolean(tgtAttr),
    referenceDate: refParam || refAttr || refFixed,
    referenceDateIsParameter: Boolean(refParam),
    referenceDateIsColumn: Boolean(refAttr),
    exchangeRateType: mc['@_rateType'] || mc.exchangeRateType || 'M',
    uponFailure: (mc['@_errorHandling'] || mc['@_uponFailure'] || 'FAIL') as any
  }
}

function parseExceptionAggregation(ea: any, typeAttr?: string): ExceptionAggregation | undefined {
  if (!ea && !typeAttr) return undefined
  const attrs = ensureArray(ea?.attribute).map((a: any) => a['@_attributeName'] || a['@_id'] || '').filter(Boolean)
  if (attrs.length === 0 && !typeAttr) return undefined
  return {
    aggregationType: (ea?.['@_type'] || typeAttr || 'COUNT_DISTINCT') as ExceptionAggregation['aggregationType'],
    attributeNames: attrs
  }
}

function parseCalculatedLogicalAttributes(ca: any): CalculatedColumn[] {
  if (!ca || !ca.calculatedAttribute) return []
  return ensureArray(ca.calculatedAttribute).map((a: any): CalculatedColumn => {
    const kc = a.keyCalculation || a
    const formula = typeof kc.formula === 'string' ? kc.formula : (a.formula || '')
    const col: CalculatedColumn = {
      id: a['@_id'],
      name: a['@_id'],
      dataType: kc['@_datatype'] || a['@_datatype'] || 'NVARCHAR',
      expression: formula,
      aggregationType: a['@_aggregationType'],
      label: extractDescription(a.descriptions),
      expressionLanguage: (kc['@_expressionLanguage'] || a['@_expressionLanguage']) as ExpressionLanguage | undefined
    }
    if (kc['@_length'] || a['@_length']) col.length = parseInt(kc['@_length'] || a['@_length'], 10)
    if (kc['@_scale'] || a['@_scale']) col.scale = parseInt(kc['@_scale'] || a['@_scale'], 10)
    if (a['@_hidden'] === 'true') col.hidden = true
    if (a['@_order']) col.order = parseInt(a['@_order'], 10)
    return col
  })
}

function parseCalculatedMeasures(cm: any): CalculatedColumn[] {
  if (!cm) return []
  const items = [
    ...ensureArray(cm.measure),
    ...ensureArray(cm.calculatedMeasure)
  ]
  return items.map((m: any): CalculatedColumn => {
    const col: CalculatedColumn = {
      id: m['@_id'],
      name: m['@_id'],
      dataType: m['@_datatype'] || 'DECIMAL',
      expression: typeof m.formula === 'string' ? m.formula : (m.formula?.['#text'] || ''),
      aggregationType: m['@_aggregationType'] || 'sum',
      label: extractDescription(m.descriptions),
      expressionLanguage: (m['@_expressionLanguage'] as ExpressionLanguage) || undefined
    }
    if (m['@_length']) col.length = parseInt(m['@_length'], 10)
    if (m['@_precision']) col.precision = parseInt(m['@_precision'], 10)
    if (m['@_scale']) col.scale = parseInt(m['@_scale'], 10)
    if (m['@_hidden'] === 'true') col.hidden = true
    if (m['@_order']) col.order = parseInt(m['@_order'], 10)
    if (m['@_calculatedMeasureType'] === 'counter') col.calculatedMeasureType = 'counter'
    const conv = parseMeasureConversion(m.measureConversion)
    if (conv) col.conversion = conv
    const exc = parseExceptionAggregation(m.exceptionAggregation || m.exceptionAggregationMetadata, m['@_exceptionAggregationType'])
    if (exc) col.exceptionAggregation = exc
    return col
  })
}

function parseRestrictedMeasures(rm: any): RestrictedMeasure[] {
  if (!rm) return []
  const items = [
    ...ensureArray(rm.measure),
    ...ensureArray(rm.restrictedMeasure)
  ]
  return items.map((m: any): RestrictedMeasure => {
    const rawExpr = Array.isArray(m.restrictionExpression) ? m.restrictionExpression[0] : m.restrictionExpression
    const res: RestrictedMeasure = {
      id: m['@_id'],
      name: m['@_id'],
      baseMeasure: m['@_baseMeasure'] || '',
      label: extractDescription(m.descriptions),
      restriction: parseRestrictionFilters(m.restriction)
    }
    if (m['@_aggregationType']) res.aggregationType = m['@_aggregationType']
    if (m['@_datatype']) res.dataType = m['@_datatype']
    if (m['@_length']) res.length = parseInt(m['@_length'], 10)
    if (m['@_scale']) res.scale = parseInt(m['@_scale'], 10)
    if (m['@_hidden'] === 'true') res.hidden = true
    if (typeof rawExpr === 'string' && rawExpr) res.restrictionExpression = rawExpr
    const exc = parseExceptionAggregation(m.exceptionAggregation || m.exceptionAggregationMetadata, m['@_exceptionAggregationType'])
    if (exc) res.exceptionAggregation = exc
    return res
  })
}

function parseRestrictionFilters(restriction: any): RestrictionFilter[] {
  if (!restriction) return []
  const filters = ensureArray(restriction.filter)
  return filters.map((f: any) => {
    const valueFilters = ensureArray(f.valueFilter)
    return {
      attributeName: f['@_attributeName'] || f['@_columnName'] || '',
      operator: (valueFilters[0]?.['@_operator'] || '=') as RestrictionFilter['operator'],
      values: valueFilters.map((vf: any) => vf['@_value'] ?? vf['@_lowValue'] ?? ''),
      including: valueFilters[0]?.['@_including'] !== 'false' ? undefined : false
    }
  })
}

function parseHierarchies(h: any): Hierarchy[] {
  if (!h || !h.hierarchy) return []
  return ensureArray(h.hierarchy).map((hier: any): Hierarchy => ({
    id: hier['@_id'],
    name: extractDescription(hier.descriptions) || hier['@_id'],
    type: hier['@_type'] || 'leveled',
    levels: parseLevels(hier.levels),
    parentColumn: hier.parentColumn || undefined,
    childColumn: hier.childColumn || undefined
  }))
}

function parseLevels(levels: any): HierarchyLevel[] | undefined {
  if (!levels || !levels.level) return undefined
  return ensureArray(levels.level).map((l: any, idx: number): HierarchyLevel => ({
    name: l['@_name'] || l['@_levelAttribute'] || `Level_${idx + 1}`,
    column: l['@_column'] || l['@_levelAttribute'] || '',
    ordinal: parseInt(l['@_ordinal'] || l['@_order'] || String(idx + 1), 10)
  }))
}

function parseSharedDimensions(sd: any): SharedDimensionJoin[] {
  if (!sd || !sd.logicalJoin) return []
  return ensureArray(sd.logicalJoin).map((lj: any, idx: number): SharedDimensionJoin => {
    const factCols = ensureArray(lj.attributes?.attributeRef).map((r: any) =>
      String(typeof r === 'string' ? r : (r['#text'] || '')).replace(/\$local$/, '')
    ).filter(Boolean)
    const dimCols = ensureArray(lj.associatedAttributeNames?.attributeName).map((r: any) =>
      String(typeof r === 'string' ? r : (r['#text'] || ''))
    ).filter(Boolean)
    const jt = lj.properties?.['@_joinType'] || 'referential'
    return {
      id: `star_${idx + 1}`,
      associatedObjectUri: lj['@_associatedObjectUri'] || '',
      factColumns: factCols,
      dimensionColumns: dimCols,
      joinType: (jt === 'leftOuter' || jt === 'inner' ? jt : 'referential'),
      cardinality: lj.properties?.['@_cardinality'] ? parseCardinality(lj.properties['@_cardinality']) : undefined
    }
  })
}

function parseVariables(vars: any): Variable[] {
  if (!vars) return []
  const result: Variable[] = []

  // Canonical HANA <variable id="..." parameter="true|false"><variableProperties .../></variable>
  for (const v of ensureArray(vars.variable)) {
    const vp = v.variableProperties || {}
    const selTypeRaw = (vp.selection?.['@_type'] || '').toLowerCase()
    const selectionType: Variable['selectionType'] =
      selTypeRaw.includes('interval') ? 'interval'
      : selTypeRaw.includes('range') ? 'range'
      : 'single'
    const defaultExpr = typeof vp.defaultExpression === 'string' ? vp.defaultExpression : undefined
    const defaultRangeLow = vp.defaultRange?.['@_lowValue']
    const defaultVal = vp['@_defaultValue'] ?? defaultExpr ?? defaultRangeLow
    const vdType = (vp.valueDomain?.['@_type'] || 'empty') as Variable['valueDomain']
    const refCol = ensureArray(vp.valueDomain?.attribute)[0]?.['@_name']
    const staticEntries = ensureArray(vp.valueDomain?.listEntry).map((le: any) => ({
      id: le['@_id'] || '',
      description: extractDescription(le.descriptions) || undefined
    })).filter(e => e.id)

    const variable: Variable = {
      id: v['@_id'],
      name: v['@_id'],
      isParameter: v['@_parameter'] !== 'false',
      dataType: vp['@_datatype'] || 'NVARCHAR',
      mandatory: vp['@_mandatory'] === 'true',
      description: extractDescription(v.descriptions)?.trim() || undefined
    }
    if (vp['@_length'] && vp['@_length'] !== '0') variable.length = parseInt(vp['@_length'], 10)
    if (vp['@_scale'] && vp['@_scale'] !== 'NaN' && vp['@_scale'] !== 'null') variable.scale = parseInt(vp['@_scale'], 10)
    if (defaultVal !== undefined) variable.defaultValue = String(defaultVal)
    if (defaultExpr !== undefined) variable.isExpression = true
    if (vp.selection) {
      variable.selectionType = selectionType
      if (vp.selection['@_multiLine'] === 'true') variable.multiLine = true
    }
    if (vdType && vdType !== 'empty') variable.valueDomain = vdType
    if (refCol) variable.referenceColumn = refCol
    if (staticEntries.length > 0) variable.staticEntries = staticEntries
    result.push(variable)
  }

  // Legacy test fixture <localVariable id="..." datatype="..." .../>
  for (const v of ensureArray(vars.localVariable)) {
    result.push({
      id: v['@_id'],
      name: v['@_id'],
      isParameter: true,
      dataType: v['@_datatype'] || 'NVARCHAR',
      defaultValue: v['@_defaultValue'],
      mandatory: v['@_mandatory'] === 'true'
    })
  }

  return result
}

function parseVariableMappings(vm: any): VariableMapping[] {
  if (!vm) return []
  const result: VariableMapping[] = []

  // Canonical HANA <mapping xsi:type="Variable:VariableMapping" dataSource="...">
  for (const m of ensureArray(vm.mapping)) {
    const ds = stripHash(m['@_dataSource'])
    const targetVar = m.targetVariable?.['@_name'] || ''
    const resourceUri = m.targetVariable?.['@_resourceUri']
    const rawLv = Array.isArray(m.localVariable) ? m.localVariable[0] : m.localVariable
    const localVar = typeof rawLv === 'string' ? rawLv : (rawLv?.['#text'] || '')
    const constVal = m['@_constantValue'] ?? m.constantValue
    result.push({
      sourceVariable: targetVar,
      targetVariable: localVar || String(constVal ?? ''),
      nodeId: ds,
      ...(resourceUri ? { resourceUri } : {}),
      ...(constVal !== undefined && !localVar ? { isConstant: true } : {})
    })
  }

  // Legacy test fixture <variableMapping dataSource="..." target="..." node="..."/>
  for (const m of ensureArray(vm.variableMapping)) {
    result.push({
      sourceVariable: m['@_dataSource'] || '',
      targetVariable: m['@_target'] || '',
      nodeId: stripHash(m['@_node'] || '')
    })
  }

  return result
}

function parseLayout(layout: any): LayoutInfo {
  if (!layout || !layout.shapes || !layout.shapes.shape) {
    return { shapes: [] }
  }
  const shapes = ensureArray(layout.shapes.shape)
  return {
    shapes: shapes
      // Keep primary canvas shapes (MeasureGroup + CalculationView); skip internal JoinNodeInput sub-shapes
      .filter((s: any) => s['@_modelObjectType'] !== 'JoinNodeInput')
      .map((s: any): NodeShape => {
        const shape: NodeShape = {
          modelObjectName: stripHash(s['@_modelObjectName']),
          modelObjectNameSpace: s['@_modelObjectNameSpace'] || '',
          expanded: s['@_expanded'] !== 'false',
          upperLeftCorner: {
            x: parseInt(s.upperLeftCorner?.['@_x'] || '0', 10),
            y: parseInt(s.upperLeftCorner?.['@_y'] || '0', 10)
          }
        }
        return shape
      })
  }
}

function inferDataSourceColumnsFromMappings(
  dataSources: DataSource[],
  nodes: CalcViewNode[],
  logicalModel: LogicalModel,
  logicalModelRootId?: string
) {
  const byDsId = new Map<string, Map<string, ColumnInfo>>()
  for (const ds of dataSources) {
    byDsId.set(ds.id, new Map())
  }

  for (const node of nodes) {
    for (const input of node.inputs) {
      const colMap = byDsId.get(input.node)
      if (!colMap) continue
      if (input.mappings && input.mappings.length > 0) {
        for (const m of input.mappings) {
          if (m.type === 'attribute' && m.source && !colMap.has(m.source)) {
            const outCol = node.outputColumns.find(c => c.id === m.target)
            colMap.set(m.source, {
              name: m.source,
              dataType: outCol?.dataType || ''
            })
          }
        }
      } else if (node.inputs.length === 1) {
        for (const outCol of node.outputColumns) {
          const name = outCol.sourceColumn || outCol.name
          if (!colMap.has(name)) {
            colMap.set(name, { name, dataType: outCol.dataType || '' })
          }
        }
      }
    }
  }

  // Also check if logicalModel directly references a DataSource (when calculationViews is empty)
  const rootId = stripHash(logicalModelRootId)
  if (rootId && byDsId.has(rootId)) {
    const colMap = byDsId.get(rootId)!
    for (const a of logicalModel.attributes) {
      const src = a.sourceColumn || a.id
      if (!colMap.has(src)) colMap.set(src, { name: src, dataType: a.dataType || '', isKey: a.isKey })
    }
    for (const m of logicalModel.baseMeasures) {
      const src = m.sourceColumn || m.id
      if (!colMap.has(src)) colMap.set(src, { name: src, dataType: m.dataType || 'DECIMAL' })
    }
  }

  for (const ds of dataSources) {
    if (ds.columns.length === 0) {
      const inferred = byDsId.get(ds.id)
      if (inferred && inferred.size > 0) {
        ds.columns = Array.from(inferred.values())
      }
    }
  }
}
