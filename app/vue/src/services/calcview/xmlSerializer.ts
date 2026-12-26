import { XMLBuilder } from 'fast-xml-parser'
import type {
  CalcViewModel, CalcViewNode, DataSource, LogicalModel, Hierarchy,
  Column, CalculatedColumn, RestrictedMeasure, MeasureConversion,
  ExceptionAggregation, SharedDimensionJoin, NodeInput, ColumnMapping
} from './types'

const builder = new XMLBuilder({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  format: true,
  indentBy: '  ',
  suppressEmptyNode: false,
  suppressBooleanAttributes: false
})

export function resolveRootOutputId(model: CalcViewModel): string {
  if (model.outputNodeId) {
    const existsAsNode = model.calculationViews.some(n => n.id === model.outputNodeId)
    const existsAsDs = model.dataSources.some(d => d.id === model.outputNodeId)
    if (existsAsNode || existsAsDs || model.calculationViews.length === 0) {
      return model.outputNodeId
    }
  }
  if (model.calculationViews.length > 0) {
    const topNodes = model.calculationViews.filter(
      n => !model.calculationViews.some(other => other.inputs.some(i => i.node === n.id))
    )
    if (topNodes.length > 0) return topNodes[topNodes.length - 1].id
    return model.calculationViews[model.calculationViews.length - 1].id
  }
  if (model.dataSources.length === 1) {
    return model.dataSources[0].id
  }
  return model.outputNodeId || ''
}

export function serializeCalcView(model: CalcViewModel): string {
  const rootNodeId = resolveRootOutputId(model)
  const hasVariablesOrMappings =
    model.localVariables.length > 0 ||
    model.variableMappings.length > 0 ||
    model.calculationViews.some(n => (n.tableFunctionConfig?.parameterMappings?.length ?? 0) > 0)
  const hasHierarchies = model.logicalModel.hierarchies.length > 0
  const hasConversions =
    model.logicalModel.baseMeasures.some(m => Boolean(m.conversion)) ||
    model.logicalModel.calculatedMeasures.some(m => Boolean(m.conversion))

  const defaultOutputViewType =
    model.outputViewType ||
    (model.starJoin ? undefined : model.dataCategory === 'DIMENSION' ? 'Projection' : 'Aggregation')

  const scenario: Record<string, unknown> = {
    '@_xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
    '@_xmlns:Calculation': 'http://www.sap.com/ndb/BiModelCalculation.ecore',
    ...(hasHierarchies ? { '@_xmlns:Dimension': 'http://www.sap.com/ndb/BiModelDimension.ecore' } : {}),
    ...(hasVariablesOrMappings ? { '@_xmlns:Variable': 'http://www.sap.com/ndb/BiModelVariable.ecore' } : {}),
    ...(hasConversions ? { '@_xmlns:Conversion': 'http://www.sap.com/ndb/BiModelConversion.ecore' } : {}),
    '@_id': model.id,
    '@_applyPrivilegeType': model.applyPrivilegeType || 'NONE',
    '@_dataCategory': model.dataCategory,
    '@_schemaVersion': model.schemaVersion || '3.0',
    ...(model.dataCategory === 'DIMENSION' && model.dimensionType ? { '@_dimensionType': model.dimensionType } : {}),
    ...(defaultOutputViewType ? { '@_outputViewType': defaultOutputViewType } : {}),
    ...(model.defaultClient ? { '@_defaultClient': model.defaultClient } : {}),
    ...(model.defaultLanguage ? { '@_defaultLanguage': model.defaultLanguage } : {}),
    ...(model.visibility ? { '@_visibility': model.visibility } : {}),
    ...(model.cacheInvalidationPeriod ? { '@_cacheInvalidationPeriod': model.cacheInvalidationPeriod } : {}),
    ...(model.enforceSqlExecution !== undefined ? { '@_enforceSqlExecution': String(model.enforceSqlExecution) } : {}),
    ...(model.hierarchyGeneration ? { '@_hierarchyGeneration': model.hierarchyGeneration } : {}),
    ...(model.maskMode ? { '@_maskMode': model.maskMode } : {}),
    ...(model.pruningTable ? { '@_pruningTable': model.pruningTable } : {}),
    ...(model.deprecated ? {
      '@_deprecated': 'true',
      ...(model.deprecationOption ? { '@_deprecationOption': model.deprecationOption } : {}),
      ...(model.deprecationNote ? { '@_deprecationNote': model.deprecationNote } : {})
    } : {}),
    descriptions: { '@_defaultDescription': model.description },
    localVariables: serializeVariables(model),
    variableMappings: serializeVariableMappings(model),
    dataSources: serializeDataSources(model.dataSources),
    calculationViews: serializeCalculationViews(model),
    ...(hasHierarchies ? { inlineHierarchy: serializeInlineHierarchies(model.logicalModel.hierarchies) } : {}),
    logicalModel: {
      ...(rootNodeId ? { '@_id': rootNodeId } : {}),
      ...serializeLogicalModel(model.logicalModel, rootNodeId)
    },
    layout: serializeLayout(model)
  }

  const xmlObj = {
    '?xml': { '@_version': '1.0', '@_encoding': 'UTF-8' },
    'Calculation:scenario': scenario
  }
  return builder.build(xmlObj)
}

function serializeVariables(model: CalcViewModel): unknown {
  if (model.localVariables.length === 0) return ''
  return {
    variable: model.localVariables.map(v => {
      const selType = v.selectionType === 'interval' ? 'Interval' : v.selectionType === 'range' ? 'Range' : 'SingleValue'
      const vp: Record<string, unknown> = {
        '@_datatype': v.dataType || 'NVARCHAR',
        ...(v.length !== undefined ? { '@_length': String(v.length) } : {}),
        ...(v.scale !== undefined ? { '@_scale': String(v.scale) } : {}),
        '@_mandatory': v.mandatory ? 'true' : 'false',
        ...(!v.isExpression && v.defaultValue !== undefined ? { '@_defaultValue': v.defaultValue } : {}),
        ...(v.isExpression ? { '@_defaultExpressionLanguage': 'SQL' } : {}),
        valueDomain: {
          '@_type': v.valueDomain || 'empty',
          ...(v.valueDomain === 'AttributeValue' && v.referenceColumn ? {
            attribute: { '@_name': v.referenceColumn }
          } : {}),
          ...(v.valueDomain === 'StaticList' && v.staticEntries?.length ? {
            listEntry: v.staticEntries.map(e => ({
              '@_id': e.id,
              ...(e.description ? { descriptions: { '@_defaultDescription': e.description } } : {})
            }))
          } : {})
        },
        selection: {
          '@_multiLine': v.multiLine ? 'true' : 'false',
          '@_type': selType
        },
        ...(v.isExpression && v.defaultValue !== undefined ? { defaultExpression: v.defaultValue } : {})
      }
      return {
        '@_id': v.id,
        '@_parameter': v.isParameter === false ? 'false' : 'true',
        descriptions: { '@_defaultDescription': v.description || v.name || v.id },
        variableProperties: vp
      }
    })
  }
}

function serializeVariableMappings(model: CalcViewModel): unknown {
  if (model.variableMappings.length === 0) return ''
  return {
    mapping: model.variableMappings.map(m => ({
      '@_xsi:type': 'Variable:VariableMapping',
      '@_dataSource': m.nodeId,
      targetVariable: {
        '@_name': m.sourceVariable,
        ...(m.resourceUri ? { '@_resourceUri': m.resourceUri } : { '@_resourceUri': m.nodeId })
      },
      ...(m.isConstant
        ? { '@_constantValue': m.targetVariable }
        : { localVariable: m.targetVariable })
    }))
  }
}

function serializeDataSources(sources: DataSource[]): unknown {
  if (sources.length === 0) return ''
  const typeMap: Record<DataSource['type'], string | undefined> = {
    table: undefined,
    view: 'DATA_BASE_VIEW',
    calculationView: 'CALCULATION_VIEW',
    tableFunction: 'TABLE_FUNCTION'
  }
  return {
    DataSource: sources.map(s => ({
      '@_id': s.id,
      ...(typeMap[s.type] ? { '@_type': typeMap[s.type] } : {}),
      ...(s.schemaName ? { '@_schemaName': s.schemaName } : {}),
      ...(s.temporalSource ? {
        '@_temporalSource': 'true',
        ...(s.systemTime1 ? { '@_systemTime1': s.systemTime1 } : {}),
        ...(s.systemTime2 ? { '@_systemTime2': s.systemTime2 } : {})
      } : {}),
      resourceUri: s.objectName
    }))
  }
}

function serializeCalculationViews(model: CalcViewModel): unknown {
  if (model.calculationViews.length === 0) return ''
  return {
    calculationView: model.calculationViews.map(node => serializeNode(node, model))
  }
}

function resolveInputMappings(node: CalcViewNode, input: NodeInput, inputIndex: number, model: CalcViewModel): Record<string, unknown>[] {
  // 1. If explicit per-input mappings are present (e.g. Union, parsed Join, aliased columns), use them
  //    while keeping them synced with current node.outputColumns
  if (input.mappings && input.mappings.length > 0) {
    const outSet = new Set(node.outputColumns.map(c => c.id))
    const valid = input.mappings.filter(m => outSet.has(m.target))
    if (node.type === 'union') {
      // Ensure every outputColumn is represented in each Union input
      const mappedTargets = new Set(valid.map(m => m.target))
      const extras: ColumnMapping[] = []
      for (const outCol of node.outputColumns) {
        if (!mappedTargets.has(outCol.id)) {
          extras.push({ type: 'constant', target: outCol.id, constantValue: '', isNull: true })
        }
      }
      return [...valid, ...extras].map(serializeColumnMapping)
    }
    return valid.map(serializeColumnMapping)
  }

  // 2. Otherwise compute accurate per-input mappings based on sourceNode / available columns of this input
  const availableInThisInput = getAvailableColumnNamesForInput(input.node, model)

  const mappings: Record<string, unknown>[] = []
  for (const col of node.outputColumns) {
    const srcCol = col.sourceColumn || col.id
    if (node.inputs.length === 1) {
      mappings.push({
        '@_xsi:type': 'Calculation:AttributeMapping',
        '@_target': col.id,
        '@_source': srcCol
      })
    } else if (col.sourceNode) {
      if (col.sourceNode === input.node) {
        mappings.push({
          '@_xsi:type': 'Calculation:AttributeMapping',
          '@_target': col.id,
          '@_source': srcCol
        })
      }
    } else if (availableInThisInput.size > 0) {
      if (availableInThisInput.has(srcCol)) {
        // If both inputs have the same column (e.g. join key), map it from the first input unless it's a joinAttribute
        const isJoinKey = node.joinConfig?.conditions.some(c => c.leftColumn === srcCol || c.rightColumn === srcCol)
        if (inputIndex === 0 || isJoinKey || !getAvailableColumnNamesForInput(node.inputs[0].node, model).has(srcCol)) {
          mappings.push({
            '@_xsi:type': 'Calculation:AttributeMapping',
            '@_target': col.id,
            '@_source': srcCol
          })
        }
      }
    } else if (inputIndex === 0) {
      mappings.push({
        '@_xsi:type': 'Calculation:AttributeMapping',
        '@_target': col.id,
        '@_source': srcCol
      })
    }
  }
  return mappings
}

function getAvailableColumnNamesForInput(sourceId: string, model: CalcViewModel): Set<string> {
  const ds = model.dataSources.find(d => d.id === sourceId)
  if (ds && ds.columns.length > 0) {
    return new Set(ds.columns.map(c => c.name))
  }
  const cv = model.calculationViews.find(n => n.id === sourceId)
  if (cv) {
    return new Set([
      ...cv.outputColumns.map(c => c.id),
      ...cv.calculatedColumns.map(c => c.id)
    ])
  }
  return new Set()
}

function serializeColumnMapping(m: ColumnMapping): Record<string, unknown> {
  if (m.type === 'constant') {
    return {
      '@_xsi:type': 'Calculation:ConstantAttributeMapping',
      '@_target': m.target,
      '@_null': m.isNull ? 'true' : 'false',
      '@_value': m.isNull ? '' : (m.constantValue ?? '')
    }
  }
  return {
    '@_xsi:type': 'Calculation:AttributeMapping',
    '@_target': m.target,
    '@_source': m.source || m.target
  }
}

function serializeNode(node: CalcViewNode, model: CalcViewModel): Record<string, unknown> {
  const xsiType = getXsiType(node.type)
  const viewAttrs: Record<string, unknown>[] = node.outputColumns.map(c => ({
    '@_id': c.id,
    ...(c.dataType && node.type === 'union' ? { '@_datatype': c.dataType } : {}),
    ...(c.length && node.type === 'union' ? { '@_length': String(c.length) } : {}),
    ...(c.aggregationType && (node.type === 'aggregation' || node.type === 'projection' || node.type === 'join' || node.type === 'union')
      ? { '@_aggregationType': c.aggregationType } : {}),
    ...(c.hidden ? { '@_hidden': 'true' } : {}),
    ...(c.keepFlag ? { '@_keepFlag': 'true' } : {}),
    ...(c.transparentFilter ? { '@_transparentFilter': 'true' } : {}),
    ...(c.label ? { descriptions: { '@_defaultDescription': c.label } } : {})
  }))

  const serializedInputs = node.inputs.map((inp, idx) => {
    const mappings = resolveInputMappings(node, inp, idx, model)
    return {
      '@_node': inp.node,
      ...(inp.emptyUnionBehavior ? { '@_emptyUnionBehavior': inp.emptyUnionBehavior } : (node.type === 'union' ? { '@_emptyUnionBehavior': 'NO_ROW' } : {})),
      ...(inp.tableParameterName ? { '@_tableParameterName': inp.tableParameterName } : {}),
      ...(mappings.length > 0 ? { mapping: mappings } : {})
    }
  })

  // Handle JoinView conditions where leftColumn !== rightColumn by synthesizing hidden JOIN$ attributes
  const joinAttributes: Record<string, unknown>[] = []
  if (node.type === 'join' && node.joinConfig) {
    for (const cond of node.joinConfig.conditions) {
      if (cond.leftColumn === cond.rightColumn) {
        joinAttributes.push({ '@_name': cond.leftColumn })
        // Ensure both inputs map the join key
        for (const si of serializedInputs.slice(0, 2)) {
          const maps = (si.mapping as Record<string, unknown>[] | undefined) || []
          if (!maps.some(m => m['@_target'] === cond.leftColumn)) {
            maps.push({
              '@_xsi:type': 'Calculation:AttributeMapping',
              '@_target': cond.leftColumn,
              '@_source': cond.leftColumn
            })
            si.mapping = maps
          }
        }
      } else {
        const syntheticId = `JOIN$${cond.leftColumn}$${cond.rightColumn}`
        if (!viewAttrs.some(va => va['@_id'] === syntheticId)) {
          viewAttrs.push({ '@_id': syntheticId, '@_hidden': 'true' })
        }
        if (serializedInputs[0]) {
          const maps0 = (serializedInputs[0].mapping as Record<string, unknown>[] | undefined) || []
          if (!maps0.some(m => m['@_target'] === syntheticId)) {
            maps0.push({ '@_xsi:type': 'Calculation:AttributeMapping', '@_target': syntheticId, '@_source': cond.leftColumn })
            serializedInputs[0].mapping = maps0
          }
        }
        if (serializedInputs[1]) {
          const maps1 = (serializedInputs[1].mapping as Record<string, unknown>[] | undefined) || []
          if (!maps1.some(m => m['@_target'] === syntheticId)) {
            maps1.push({ '@_xsi:type': 'Calculation:AttributeMapping', '@_target': syntheticId, '@_source': cond.rightColumn })
            serializedInputs[1].mapping = maps1
          }
        }
        joinAttributes.push({ '@_name': syntheticId })
      }
    }
  }

  // Synthesize NonEquiJoin expression if conditions exist and joinExpression wasn't manually set
  let nonEquiExpr = node.joinConfig?.joinExpression
  if (node.type === 'nonEquiJoin' && !nonEquiExpr && node.joinConfig?.conditions.length) {
    const leftNode = node.inputs[0]?.node || 'Left'
    const rightNode = node.inputs[1]?.node || 'Right'
    nonEquiExpr = node.joinConfig.conditions
      .map(c => `"${leftNode}"."${c.leftColumn}" ${c.operator} "${rightNode}"."${c.rightColumn}"`)
      .join(' AND ')
  }

  const joinTypeXml = node.joinConfig?.joinType === 'textJoin' ? 'textTable' : node.joinConfig?.joinType

  const obj: Record<string, unknown> = {
    '@_xsi:type': xsiType,
    '@_id': node.id,
    ...(node.filterExpressionLanguage ? { '@_filterExpressionLanguage': node.filterExpressionLanguage } : (node.filterExpression ? { '@_filterExpressionLanguage': 'SQL' } : {})),
    ...(node.keepFlag ? { '@_keepFlag': 'true' } : {}),
    ...(node.joinConfig && (node.type === 'join' || node.type === 'nonEquiJoin') ? {
      '@_joinType': joinTypeXml || 'inner',
      '@_cardinality': serializeCardinality(node.joinConfig.cardinality),
      ...(node.joinConfig.dynamic ? { '@_dynamic': 'true' } : {}),
      ...(node.joinConfig.languageColumn ? { '@_languageColumn': node.joinConfig.languageColumn } : {}),
      ...(node.joinConfig.optimizeJoinColumns ? { '@_optimizeJoinColumns': 'true' } : {})
    } : {}),
    ...(node.type === 'tableFunction' && node.tableFunctionConfig ? {
      '@_tableFunctionName': node.tableFunctionConfig.schemaName
        ? `${node.tableFunctionConfig.schemaName}.${node.tableFunctionConfig.functionName}`
        : node.tableFunctionConfig.functionName
    } : {}),
    ...(node.type === 'hierarchyFunction' && node.hierarchyFunctionConfig ? {
      '@_hierarchyType': node.hierarchyFunctionConfig.hierarchyType,
      ...(node.hierarchyFunctionConfig.parentColumn ? { '@_parentColumn': node.hierarchyFunctionConfig.parentColumn } : {}),
      ...(node.hierarchyFunctionConfig.childColumn ? { '@_childColumn': node.hierarchyFunctionConfig.childColumn } : {}),
      ...(node.hierarchyFunctionConfig.startRankColumn ? { '@_startRankColumn': node.hierarchyFunctionConfig.startRankColumn } : {}),
      ...(node.hierarchyFunctionConfig.depth !== undefined ? { '@_depth': String(node.hierarchyFunctionConfig.depth) } : {}),
      ...(node.hierarchyFunctionConfig.orphanHandling ? { '@_orphanHandling': node.hierarchyFunctionConfig.orphanHandling } : {}),
      ...(node.hierarchyFunctionConfig.cycleHandling ? { '@_cycleHandling': node.hierarchyFunctionConfig.cycleHandling } : {})
    } : {}),
    ...(node.type === 'anonymize' && node.anonymizeConfig ? {
      '@_method': node.anonymizeConfig.method
    } : {}),
    ...(node.description ? { descriptions: { '@_defaultDescription': node.description } } : {}),
    viewAttributes: viewAttrs.length > 0 ? { viewAttribute: viewAttrs } : '',
    calculatedViewAttributes: node.calculatedColumns.length > 0 ? {
      calculatedViewAttribute: node.calculatedColumns.map(c => ({
        '@_id': c.id,
        '@_datatype': c.dataType,
        ...(c.length !== undefined ? { '@_length': String(c.length) } : {}),
        ...(c.precision !== undefined ? { '@_precision': String(c.precision) } : {}),
        ...(c.scale !== undefined ? { '@_scale': String(c.scale) } : {}),
        ...(c.aggregationType ? { '@_aggregationType': c.aggregationType } : {}),
        ...(c.hidden ? { '@_hidden': 'true' } : {}),
        '@_expressionLanguage': c.expressionLanguage || 'SQL',
        ...(c.label ? { descriptions: { '@_defaultDescription': c.label } } : {}),
        formula: c.expression
      }))
    } : '',
    ...(serializedInputs.length > 0 ? { input: serializedInputs } : {}),
    ...(node.filterExpression ? { filter: node.filterExpression } : {}),
    ...(joinAttributes.length > 0 ? { joinAttribute: joinAttributes } : {}),
    ...(node.type === 'nonEquiJoin' && nonEquiExpr ? { joinExpression: nonEquiExpr } : {}),
    ...(node.type === 'rank' && node.rankConfig ? {
      rankingFilter: serializeRankConfig(node.rankConfig)
    } : {}),
    ...(node.type === 'windowFunction' && node.windowFunctionConfig ? serializeWindowFunctionParts(node.windowFunctionConfig) : {}),
    ...(node.type === 'tableFunction' && node.tableFunctionConfig?.parameterMappings?.length ? {
      variableMapping: node.tableFunctionConfig.parameterMappings.map(pm => ({
        '@_xsi:type': 'Variable:VariableMapping',
        targetVariable: { '@_name': pm.paramName },
        ...(pm.isVariable !== false ? { localVariable: pm.value } : { '@_constantValue': pm.value })
      }))
    } : {}),
    ...(node.type === 'hierarchyFunction' && node.hierarchyFunctionConfig?.hierarchyType === 'leveled' && node.hierarchyFunctionConfig.levels?.length ? {
      levels: {
        level: node.hierarchyFunctionConfig.levels.map((l, idx) => ({
          '@_name': l.name,
          '@_column': l.column,
          '@_ordinal': String(idx + 1)
        }))
      }
    } : {}),
    ...(node.type === 'anonymize' && node.anonymizeConfig ? {
      parameter: serializeAnonymizeParameters(node.anonymizeConfig)
    } : {})
  }
  return obj
}

function serializeRankConfig(rc: NonNullable<CalcViewNode['rankConfig']>): Record<string, unknown> {
  return {
    '@_type': rc.rankType || 'RANK',
    ...(rc.offset !== undefined ? { '@_offset': String(rc.offset) } : {}),
    '@_offsetReference': rc.thresholdType === 'bottom' ? 'BACK' : 'FRONT',
    '@_thresholdType': rc.thresholdType,
    '@_dynamicPartitionAttributes': rc.dynamicPartitionAttributes ? 'true' : 'false',
    ...(rc.partitionColumns?.length ? {
      partitionViewAttributeName: rc.partitionColumns.map(col => ({ '@_id': col }))
    } : {}),
    ...(rc.orderBy.length ? {
      order: rc.orderBy.map(o => ({
        '@_byViewAttributeName': o.column,
        '@_direction': o.direction
      }))
    } : {}),
    rankThreshold: rc.allValues
      ? { '@_allValues': 'true' }
      : rc.variableName
        ? { '@_variableName': rc.variableName }
        : { '@_value': String(rc.count) },
    ...(rc.rankColumnName ? { rankViewAttributeName: rc.rankColumnName } : {})
  }
}

function serializeWindowFunctionParts(wfc: NonNullable<CalcViewNode['windowFunctionConfig']>): Record<string, unknown> {
  return {
    ...(wfc.functions.length ? {
      functions: {
        function: wfc.functions.map(fn => ({
          '@_name': fn.name,
          ...(fn.arguments.length ? { arguments: { argument: fn.arguments } } : {}),
          resultColumn: {
            '@_datatype': fn.dataType || 'DECIMAL',
            ...(fn.length !== undefined ? { '@_length': String(fn.length) } : {}),
            ...(fn.scale !== undefined ? { '@_scale': String(fn.scale) } : {}),
            '#text': fn.resultColumn
          }
        }))
      }
    } : {}),
    ...(wfc.orderBy.length ? {
      orderAttributes: {
        orderAttribute: wfc.orderBy.map(o => ({
          '@_direction': o.direction,
          '#text': o.column
        }))
      }
    } : {}),
    ...(wfc.partitionColumns.length ? {
      partitionAttributes: {
        partitionAttribute: wfc.partitionColumns
      }
    } : {})
  }
}

function serializeAnonymizeParameters(ac: NonNullable<CalcViewNode['anonymizeConfig']>): Record<string, unknown>[] {
  const params: Record<string, unknown>[] = []
  if (ac.sequenceColumn) params.push({ '@_name': 'sequenceColumn', '@_value': ac.sequenceColumn })
  if (ac.method === 'kAnonymity' && ac.k !== undefined) params.push({ '@_name': 'k', '@_value': String(ac.k) })
  if (ac.method === 'lDiversity') {
    if (ac.k !== undefined) params.push({ '@_name': 'k', '@_value': String(ac.k) })
    if (ac.l !== undefined) params.push({ '@_name': 'l', '@_value': String(ac.l) })
    if (ac.sensitiveColumn) params.push({ '@_name': 'sensitiveColumn', '@_value': ac.sensitiveColumn })
  }
  if (ac.method === 'differentialPrivacy') {
    if (ac.epsilon !== undefined) params.push({ '@_name': 'epsilon', '@_value': String(ac.epsilon) })
    if (ac.sensitivity !== undefined) params.push({ '@_name': 'sensitivity', '@_value': String(ac.sensitivity) })
    if (ac.sensitiveColumn) params.push({ '@_name': 'sensitiveColumn', '@_value': ac.sensitiveColumn })
  }
  return params
}

function serializeCardinality(card: string): string {
  const map: Record<string, string> = {
    '1..1': 'C1_1',
    '1..N': 'C1_N',
    'N..1': 'CN_1',
    'N..M': 'CN_N'
  }
  return map[card] || 'C1_1'
}

function getXsiType(type: string): string {
  const typeMap: Record<string, string> = {
    projection: 'Calculation:ProjectionView',
    aggregation: 'Calculation:AggregationView',
    join: 'Calculation:JoinView',
    nonEquiJoin: 'Calculation:NonEquiJoinView',
    union: 'Calculation:UnionView',
    minus: 'Calculation:MinusView',
    intersect: 'Calculation:IntersectView',
    rank: 'Calculation:RankView',
    windowFunction: 'Calculation:WindowFunctionView',
    tableFunction: 'Calculation:TableFunctionView',
    hierarchyFunction: 'Calculation:HierarchyView',
    anonymize: 'Calculation:AnonymizeView'
  }
  return typeMap[type] || 'Calculation:ProjectionView'
}

function serializeMeasureConversion(conv: MeasureConversion | undefined): Record<string, unknown> | undefined {
  if (!conv) return undefined
  if (conv.type === 'unit') {
    return {
      '@_xsi:type': 'Conversion:UnitConversion',
      ...(conv.client ? { client: { '@_fixed': conv.client } } : {}),
      ...(conv.schema ? { schema: { '@_schemaName': conv.schema } } : {}),
      sourceUnit: conv.sourceUnitIsColumn
        ? { attribute: { '@_name': conv.sourceUnit } }
        : { '#text': conv.sourceUnit },
      targetUnit: conv.targetUnitIsParameter
        ? { '@_parameterName': conv.targetUnit }
        : conv.targetUnitIsColumn
          ? { attribute: { '@_name': conv.targetUnit } }
          : { '#text': conv.targetUnit },
      ...(conv.uponFailure ? { '@_errorHandling': conv.uponFailure } : {})
    }
  }
  return {
    '@_xsi:type': 'Conversion:CurrencyConversion',
    '@_rateType': conv.exchangeRateType || 'M',
    ...(conv.uponFailure ? { '@_errorHandling': conv.uponFailure } : {}),
    ...(conv.client ? { client: { '@_fixed': conv.client } } : {}),
    ...(conv.schema ? { schema: { '@_schemaName': conv.schema } } : {}),
    sourceCurrency: conv.sourceUnitIsColumn
      ? { attribute: { '@_name': conv.sourceUnit } }
      : { '#text': conv.sourceUnit },
    targetCurrency: conv.targetUnitIsParameter
      ? { '@_parameterName': conv.targetUnit }
      : conv.targetUnitIsColumn
        ? { attribute: { '@_name': conv.targetUnit } }
        : { '#text': conv.targetUnit },
    ...(conv.referenceDate ? {
      referenceDate: conv.referenceDateIsParameter
        ? { '@_parameterName': conv.referenceDate }
        : conv.referenceDateIsColumn
          ? { attribute: { '@_name': conv.referenceDate } }
          : { '@_fixed': conv.referenceDate }
    } : {})
  }
}

function serializeExceptionAggregation(ea: ExceptionAggregation | undefined): Record<string, unknown> | undefined {
  if (!ea || ea.attributeNames.length === 0) return undefined
  return {
    '@_type': ea.aggregationType,
    attribute: ea.attributeNames.map(name => ({ '@_attributeName': name }))
  }
}

function serializeLogicalModel(lm: LogicalModel, rootNodeId: string): Record<string, unknown> {
  let orderCounter = 1

  // Synthesize `$local` attributes required for StarJoin sharedDimensions if not already in attributes
  const starLocalAttrs: Record<string, unknown>[] = []
  if (lm.sharedDimensions && lm.sharedDimensions.length > 0) {
    for (const sd of lm.sharedDimensions) {
      for (const fc of sd.factColumns) {
        const localId = `${fc}$local`
        if (!starLocalAttrs.some(a => a['@_id'] === localId)) {
          starLocalAttrs.push({
            '@_id': localId,
            keyMapping: { '@_columnObjectName': rootNodeId, '@_columnName': fc }
          })
        }
      }
    }
  }

  const serializedAttrs = [
    ...lm.attributes.map((a: Column) => ({
      '@_id': a.id,
      ...(a.isKey ? { '@_key': 'true' } : {}),
      '@_order': String(a.order ?? orderCounter++),
      '@_attributeHierarchyActive': 'false',
      '@_displayAttribute': a.displayAttribute ? 'true' : 'false',
      ...(a.descriptionColumnName ? { '@_descriptionColumnName': a.descriptionColumnName } : {}),
      ...(a.semanticSubType ? { '@_semanticType': a.semanticSubType } : {}),
      ...(a.hidden ? { '@_hidden': 'true' } : {}),
      ...(a.label ? { descriptions: { '@_defaultDescription': a.label } } : {}),
      ...(a.maskingExpression ? { maskingExpression: a.maskingExpression } : {}),
      keyMapping: { '@_columnObjectName': rootNodeId, '@_columnName': a.sourceColumn || a.id }
    })),
    ...starLocalAttrs
  ]

  return {
    attributes: serializedAttrs.length > 0 ? { attribute: serializedAttrs } : '',
    calculatedAttributes: lm.calculatedAttributes.length > 0 ? {
      calculatedAttribute: lm.calculatedAttributes.map((ca: CalculatedColumn) => ({
        '@_id': ca.id,
        '@_order': String(ca.order ?? orderCounter++),
        '@_displayAttribute': 'false',
        '@_attributeHierarchyActive': 'false',
        ...(ca.hidden ? { '@_hidden': 'true' } : {}),
        ...(ca.label ? { descriptions: { '@_defaultDescription': ca.label } } : {}),
        keyCalculation: {
          '@_datatype': ca.dataType || 'NVARCHAR',
          ...(ca.length !== undefined ? { '@_length': String(ca.length) } : {}),
          ...(ca.scale !== undefined ? { '@_scale': String(ca.scale) } : {}),
          '@_expressionLanguage': ca.expressionLanguage || 'SQL',
          formula: ca.expression
        }
      }))
    } : '',
    baseMeasures: lm.baseMeasures.length > 0 ? {
      measure: lm.baseMeasures.map((m: Column) => ({
        '@_id': m.id,
        '@_order': String(m.order ?? orderCounter++),
        '@_aggregationType': m.aggregationType || 'sum',
        '@_measureType': m.measureType || (m.conversion?.type === 'currency' ? 'amountWithCurrency' : m.conversion?.type === 'unit' ? 'quantityWithUnit' : 'simple'),
        ...(m.semanticSubType ? { '@_semanticType': m.semanticSubType } : {}),
        ...(m.hidden ? { '@_hidden': 'true' } : {}),
        ...(m.exceptionAggregation ? { '@_exceptionAggregationType': m.exceptionAggregation.aggregationType } : {}),
        ...(m.label ? { descriptions: { '@_defaultDescription': m.label } } : {}),
        ...(m.maskingExpression ? { maskingExpression: m.maskingExpression } : {}),
        measureMapping: { '@_columnObjectName': rootNodeId, '@_columnName': m.sourceColumn || m.id },
        ...(m.conversion ? { measureConversion: serializeMeasureConversion(m.conversion) } : {}),
        ...(m.exceptionAggregation ? { exceptionAggregation: serializeExceptionAggregation(m.exceptionAggregation) } : {})
      }))
    } : '',
    calculatedMeasures: lm.calculatedMeasures.length > 0 ? {
      measure: lm.calculatedMeasures.map((cm: CalculatedColumn) => ({
        '@_id': cm.id,
        '@_order': String(cm.order ?? orderCounter++),
        '@_datatype': cm.dataType || 'DECIMAL',
        ...(cm.length !== undefined ? { '@_length': String(cm.length) } : {}),
        ...(cm.precision !== undefined ? { '@_precision': String(cm.precision) } : {}),
        ...(cm.scale !== undefined ? { '@_scale': String(cm.scale) } : {}),
        '@_aggregationType': cm.aggregationType || 'sum',
        '@_measureType': cm.conversion?.type === 'currency' ? 'amountWithCurrency' : cm.conversion?.type === 'unit' ? 'quantityWithUnit' : 'simple',
        ...(cm.calculatedMeasureType === 'counter' ? { '@_calculatedMeasureType': 'counter', '@_aggregatable': 'true' } : {}),
        ...(cm.hidden ? { '@_hidden': 'true' } : {}),
        '@_expressionLanguage': cm.expressionLanguage || 'SQL',
        ...(cm.label ? { descriptions: { '@_defaultDescription': cm.label } } : {}),
        formula: cm.expression,
        ...(cm.conversion ? { measureConversion: serializeMeasureConversion(cm.conversion) } : {}),
        ...(cm.exceptionAggregation ? { exceptionAggregation: serializeExceptionAggregation(cm.exceptionAggregation) } : {})
      }))
    } : '',
    restrictedMeasures: lm.restrictedMeasures.length > 0 ? {
      measure: lm.restrictedMeasures.map((rm: RestrictedMeasure) => ({
        '@_id': rm.id,
        '@_order': String(orderCounter++),
        '@_baseMeasure': rm.baseMeasure,
        '@_aggregationType': rm.aggregationType || 'sum',
        ...(rm.dataType ? { '@_datatype': rm.dataType } : {}),
        ...(rm.length !== undefined ? { '@_length': String(rm.length) } : {}),
        ...(rm.scale !== undefined ? { '@_scale': String(rm.scale) } : {}),
        ...(rm.hidden ? { '@_hidden': 'true' } : {}),
        ...(rm.restrictionExpression ? { '@_restrictionExpressionLanguage': 'SQL' } : {}),
        ...(rm.label ? { descriptions: { '@_defaultDescription': rm.label } } : {}),
        ...(rm.restrictionExpression
          ? { restrictionExpression: rm.restrictionExpression }
          : rm.restriction.length > 0 ? {
              restriction: {
                filter: rm.restriction.map(r => ({
                  '@_attributeName': r.attributeName,
                  valueFilter: r.values.map(v => ({
                    '@_operator': r.operator,
                    '@_value': v,
                    ...(r.including === false ? { '@_including': 'false' } : {})
                  }))
                }))
              }
            } : {}),
        ...(rm.exceptionAggregation ? { exceptionAggregationMetadata: serializeExceptionAggregation(rm.exceptionAggregation) } : {})
      }))
    } : '',
    localDimensions: '',
    ...(lm.sharedDimensions && lm.sharedDimensions.length > 0 ? {
      sharedDimensions: serializeSharedDimensions(lm.sharedDimensions)
    } : {})
  }
}

function serializeSharedDimensions(dims: SharedDimensionJoin[]): Record<string, unknown> {
  return {
    logicalJoin: dims.map(sd => ({
      '@_associatedObjectUri': sd.associatedObjectUri,
      attributes: {
        attributeRef: sd.factColumns.map(fc => `${fc}$local`)
      },
      associatedAttributeNames: {
        attributeName: sd.dimensionColumns
      },
      properties: {
        '@_joinType': sd.joinType || 'referential',
        '@_joinOperator': 'Equal',
        ...(sd.cardinality ? { '@_cardinality': serializeCardinality(sd.cardinality) } : {})
      },
      associatedAttributeFeatures: ''
    }))
  }
}

function serializeInlineHierarchies(hierarchies: Hierarchy[]): Record<string, unknown>[] {
  return hierarchies.map(h => {
    if (h.type === 'parentChild') {
      return {
        '@_xsi:type': 'Dimension:ParentChildHierarchy',
        '@_id': h.id,
        '@_aggregateAllNodes': h.aggregateAllNodes === false ? 'false' : 'true',
        '@_orphanedNodesHandling': h.orphanedNodesHandling || 'ROOT_NODES',
        '@_rootNodeVisibility': h.rootNodeVisibility || 'ADD_ROOT_NODE_IF_DEFINED',
        '@_cacheEnabled': 'true',
        '@_cycleHandling': h.cycleHandling || 'BREAKUP',
        '@_emptyValueIsNull': 'false',
        descriptions: { '@_defaultDescription': h.name },
        unassignedMemberProperties: { '@_mode': 'FALSE' },
        attributeParentPair: {
          '@_attribute': h.childColumn || '',
          '@_parentAttribute': h.parentColumn || ''
        }
      }
    }
    return {
      '@_xsi:type': 'Dimension:LeveledHierarchy',
      '@_id': h.id,
      '@_aggregateAllNodes': h.aggregateAllNodes === false ? 'false' : 'true',
      '@_orphanedNodesHandling': h.orphanedNodesHandling || 'ROOT_NODES',
      '@_rootNodeVisibility': h.rootNodeVisibility || 'ADD_ROOT_NODE',
      '@_withRootNode': 'true',
      '@_nodeStyle': 'NAME_PATH_ENFORCED',
      '@_cacheEnabled': 'true',
      '@_cycleHandling': h.cycleHandling || 'BREAKUP',
      '@_emptyValueIsNull': 'true',
      descriptions: { '@_defaultDescription': h.name },
      unassignedMemberProperties: { '@_mode': 'FALSE' },
      ...(h.levels && h.levels.length > 0 ? {
        levels: {
          level: h.levels.map(l => ({
            '@_name': l.name,
            '@_levelAttribute': l.column,
            '@_levelType': 'MDLEVEL_TYPE_REGULAR',
            '@_order': String(l.ordinal),
            '@_orderAttribute': l.orderAttribute || l.column,
            '@_sortDirection': l.sortDirection || 'ASC'
          }))
        }
      } : {})
    }
  })
}

function serializeLayout(model: CalcViewModel): Record<string, unknown> {
  return {
    shapes: {
      shape: model.layout.shapes.map(s => ({
        '@_expanded': s.expanded ? 'true' : 'false',
        '@_modelObjectName': s.modelObjectName,
        '@_modelObjectNameSpace': s.modelObjectNameSpace,
        upperLeftCorner: {
          '@_x': String(s.upperLeftCorner.x),
          '@_y': String(s.upperLeftCorner.y)
        }
      }))
    }
  }
}
