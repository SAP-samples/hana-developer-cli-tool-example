import type { CalcViewModel } from './types'
import { resolveRootOutputId } from './xmlSerializer'

export interface ValidationIssue {
  severity: 'error' | 'warning'
  code: string
  message: string
  nodeId?: string
  tab?: string
}

export function validateCalcView(model: CalcViewModel): ValidationIssue[] {
  const issues: ValidationIssue[] = []

  if (!model.id?.trim()) {
    issues.push({
      severity: 'error',
      code: 'MISSING_VIEW_ID',
      message: 'Calculation View ID is empty.',
      nodeId: '__semantics__',
      tab: 'Properties'
    })
  }

  if (model.calculationViews.length === 0 && model.dataSources.length === 0) {
    issues.push({
      severity: 'error',
      code: 'EMPTY_MODEL',
      message: 'Calculation View has no nodes or data sources.',
      nodeId: '__semantics__'
    })
  }

  // Check multiple disconnected root nodes
  const rootNodes = model.calculationViews.filter(
    n => !model.calculationViews.some(other => other.inputs.some(i => i.node === n.id))
  )
  if (rootNodes.length > 1) {
    issues.push({
      severity: 'error',
      code: 'MULTIPLE_ROOT_NODES',
      message: `Multiple unmerged top-level nodes (${rootNodes.map(n => n.id).join(', ')}). Connect them into a Join or Union node before Semantics.`,
      nodeId: rootNodes[0].id
    })
  }

  // Validate individual nodes
  for (const node of model.calculationViews) {
    if (node.type !== 'tableFunction' && node.inputs.length === 0) {
      issues.push({
        severity: 'error',
        code: 'NO_INPUTS',
        message: `Node "${node.id}" has no input data source or child node.`,
        nodeId: node.id,
        tab: 'Mapping'
      })
    }

    if ((node.type === 'join' || node.type === 'nonEquiJoin' || node.type === 'minus' || node.type === 'intersect') && node.inputs.length < 2) {
      issues.push({
        severity: 'error',
        code: 'INSUFFICIENT_INPUTS',
        message: `${node.id} requires 2 inputs (currently ${node.inputs.length}).`,
        nodeId: node.id,
        tab: 'Mapping'
      })
    }

    if (node.type === 'join' && (!node.joinConfig || node.joinConfig.conditions.length === 0)) {
      issues.push({
        severity: 'error',
        code: 'MISSING_JOIN_CONDITION',
        message: `Join node "${node.id}" has no join conditions defined.`,
        nodeId: node.id,
        tab: 'Mapping'
      })
    }

    if (node.type === 'nonEquiJoin' && !node.joinConfig?.joinExpression?.trim() && (!node.joinConfig?.conditions?.length)) {
      issues.push({
        severity: 'error',
        code: 'MISSING_NON_EQUI_EXPR',
        message: `Non-Equi Join node "${node.id}" requires a join condition or expression.`,
        nodeId: node.id,
        tab: 'Mapping'
      })
    }

    if (node.type === 'rank' && (!node.rankConfig || node.rankConfig.orderBy.length === 0)) {
      issues.push({
        severity: 'error',
        code: 'MISSING_RANK_ORDER',
        message: `Rank node "${node.id}" requires at least one Order By column.`,
        nodeId: node.id,
        tab: 'Rank'
      })
    }

    if (node.type === 'windowFunction' && (!node.windowFunctionConfig || node.windowFunctionConfig.functions.length === 0)) {
      issues.push({
        severity: 'error',
        code: 'MISSING_WINDOW_FUNC',
        message: `Window Function node "${node.id}" has no window functions configured.`,
        nodeId: node.id,
        tab: 'Window'
      })
    }

    if (node.type === 'tableFunction' && !node.tableFunctionConfig?.functionName?.trim()) {
      issues.push({
        severity: 'error',
        code: 'MISSING_TABLE_FUNC',
        message: `Table Function node "${node.id}" has no SQLScript function name configured.`,
        nodeId: node.id,
        tab: 'Function'
      })
    }

    if (node.outputColumns.length === 0 && node.calculatedColumns.length === 0 && node.type !== 'tableFunction') {
      issues.push({
        severity: 'warning',
        code: 'NO_OUTPUT_COLUMNS',
        message: `Node "${node.id}" has no mapped output columns.`,
        nodeId: node.id,
        tab: 'Mapping'
      })
    }

    for (const cc of node.calculatedColumns) {
      if (!cc.expression?.trim()) {
        issues.push({
          severity: 'error',
          code: 'EMPTY_CALC_EXPRESSION',
          message: `Calculated column "${cc.name}" on "${node.id}" has an empty formula.`,
          nodeId: node.id,
          tab: 'Calculated'
        })
      }
    }
  }

  // Validate Semantics
  const lm = model.logicalModel
  const totalSemanticsCols =
    lm.attributes.length +
    lm.calculatedAttributes.length +
    lm.baseMeasures.length +
    lm.calculatedMeasures.length +
    lm.restrictedMeasures.length

  if (totalSemanticsCols === 0 && (model.calculationViews.length > 0 || model.dataSources.length > 0)) {
    issues.push({
      severity: 'error',
      code: 'EMPTY_SEMANTICS',
      message: 'Semantics has no output Attributes or Measures. Use "Sync from Root" or "Propagate to Semantics".',
      nodeId: '__semantics__',
      tab: 'Columns'
    })
  }

  if (model.dataCategory === 'CUBE' && lm.baseMeasures.length === 0 && lm.calculatedMeasures.length === 0 && totalSemanticsCols > 0) {
    issues.push({
      severity: 'warning',
      code: 'CUBE_WITHOUT_MEASURES',
      message: 'Data Category is CUBE, but no Measures are defined in Semantics (HANA CUBE views normally require at least one Measure).',
      nodeId: '__semantics__',
      tab: 'Columns'
    })
  }

  if (model.dataCategory === 'DIMENSION' && (lm.baseMeasures.length > 0 || lm.calculatedMeasures.length > 0)) {
    issues.push({
      severity: 'error',
      code: 'DIMENSION_WITH_MEASURES',
      message: 'Data Category is DIMENSION, which cannot contain Measures. Convert Measures to Attributes or change Data Category to CUBE.',
      nodeId: '__semantics__',
      tab: 'Columns'
    })
  }

  if (model.dataCategory === 'DIMENSION' && lm.attributes.length > 0 && !lm.attributes.some(a => a.isKey)) {
    issues.push({
      severity: 'warning',
      code: 'DIMENSION_WITHOUT_KEY',
      message: 'DIMENSION view has no Key attribute marked. Mark at least one attribute as Key for Star Join compatibility.',
      nodeId: '__semantics__',
      tab: 'Columns'
    })
  }

  // Check root column references
  const rootId = resolveRootOutputId(model)
  const rootNode = model.calculationViews.find(n => n.id === rootId)
  if (rootNode && (rootNode.outputColumns.length > 0 || rootNode.calculatedColumns.length > 0)) {
    const rootOutIds = new Set([
      ...rootNode.outputColumns.map(c => c.id),
      ...rootNode.calculatedColumns.map(c => c.id),
      ...(rootNode.rankConfig?.rankColumnName ? [rootNode.rankConfig.rankColumnName] : []),
      ...(rootNode.windowFunctionConfig?.functions.map(f => f.resultColumn) || [])
    ])
    for (const attr of lm.attributes) {
      const src = attr.sourceColumn || attr.id
      if (!rootOutIds.has(src)) {
        issues.push({
          severity: 'warning',
          code: 'UNMAPPED_SEMANTICS_ATTR',
          message: `Semantics attribute "${attr.id}" references "${src}", which is not in root node "${rootNode.id}".`,
          nodeId: '__semantics__',
          tab: 'Columns'
        })
      }
    }
    for (const m of lm.baseMeasures) {
      const src = m.sourceColumn || m.id
      if (!rootOutIds.has(src)) {
        issues.push({
          severity: 'warning',
          code: 'UNMAPPED_SEMANTICS_MEASURE',
          message: `Semantics measure "${m.id}" references "${src}", which is not in root node "${rootNode.id}".`,
          nodeId: '__semantics__',
          tab: 'Columns'
        })
      }
    }
  }

  return issues
}
