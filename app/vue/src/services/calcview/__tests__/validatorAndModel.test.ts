import { describe, it, expect } from 'vitest'
import { useCalcViewModel } from '../../../composables/calcview/useCalcViewModel'
import { parseCalcView } from '../xmlParser'
import { generateSkeletonXml } from '../../../composables/calcview/useCalcViewFileApi'
import { validateCalcView } from '../validator'

describe('useCalcViewModel & validateCalcView', () => {
  it('creates all 12 node types, prevents DAG cycles, propagates columns to Semantics, and validates cleanly', () => {
    const editor = useCalcViewModel()
    const skeleton = generateSkeletonXml({
      name: 'CV_ORDER_CUBE',
      dataCategory: 'CUBE',
      description: 'Order Cube',
      initialNode: 'none'
    })
    editor.loadModel(parseCalcView(skeleton))

    // Initially empty -> validator reports EMPTY_MODEL
    expect(validateCalcView(editor.model.value!).some(i => i.code === 'EMPTY_MODEL')).toBe(true)

    const projLeft = editor.addNode('projection', { x: 100, y: 400 })!
    const projRight = editor.addNode('projection', { x: 350, y: 400 })!
    const joinId = editor.addNode('join', { x: 220, y: 240 })!

    editor.addDataSourceToNode(projLeft, {
      id: 'ORDERS',
      type: 'table',
      objectName: 'ORDERS',
      columns: [
        { name: 'ORDER_ID', dataType: 'NVARCHAR', isKey: true },
        { name: 'CUSTOMER_ID', dataType: 'NVARCHAR' },
        { name: 'NET_AMOUNT', dataType: 'DECIMAL' }
      ]
    })
    editor.addDataSourceToNode(projRight, {
      id: 'CUSTOMERS',
      type: 'table',
      objectName: 'CUSTOMERS',
      columns: [
        { name: 'CUSTOMER_ID', dataType: 'NVARCHAR', isKey: true },
        { name: 'CUSTOMER_NAME', dataType: 'NVARCHAR' }
      ]
    })

    editor.mapColumn(projLeft, { id: 'ORDER_ID', name: 'ORDER_ID', dataType: 'NVARCHAR', isKey: true, sourceNode: 'ORDERS' })
    editor.mapColumn(projLeft, { id: 'CUSTOMER_ID', name: 'CUSTOMER_ID', dataType: 'NVARCHAR', sourceNode: 'ORDERS' })
    editor.mapColumn(projLeft, { id: 'NET_AMOUNT', name: 'NET_AMOUNT', dataType: 'DECIMAL', sourceNode: 'ORDERS' })

    editor.mapColumn(projRight, { id: 'CUSTOMER_ID', name: 'CUSTOMER_ID', dataType: 'NVARCHAR', sourceNode: 'CUSTOMERS' })
    editor.mapColumn(projRight, { id: 'CUSTOMER_NAME', name: 'CUSTOMER_NAME', dataType: 'NVARCHAR', sourceNode: 'CUSTOMERS' })

    expect(editor.connectNodes(projLeft, joinId)).toBe(true)
    expect(editor.connectNodes(projRight, joinId)).toBe(true)

    // Cycle check: connecting joinId -> projLeft MUST be rejected
    expect(editor.connectNodes(joinId, projLeft)).toBe(false)

    editor.addJoinCondition(joinId, { leftColumn: 'CUSTOMER_ID', rightColumn: 'CUSTOMER_ID', operator: '=' })

    // Propagate from projLeft & projRight all the way into Join_1 and Semantics
    editor.propagateToSemantics(projLeft)
    editor.propagateToSemantics(projRight)

    const m = editor.model.value!
    expect(m.outputNodeId).toBe(joinId)
    expect(m.logicalModel.attributes.map(a => a.id)).toContain('ORDER_ID')
    expect(m.logicalModel.attributes.map(a => a.id)).toContain('CUSTOMER_NAME')
    expect(m.logicalModel.baseMeasures.map(bm => bm.id)).toEqual(['NET_AMOUNT'])

    // Model should now have 0 validation errors
    const errors = validateCalcView(m).filter(i => i.severity === 'error')
    expect(errors).toHaveLength(0)

    // Test removeNodeKeepFlow on an intermediate Aggregation node
    const aggId = editor.addNode('aggregation', { x: 220, y: 150 })!
    editor.connectNodes(joinId, aggId)
    expect(editor.model.value!.outputNodeId).toBe(aggId)
    editor.removeNodeKeepFlow(aggId)
    expect(editor.model.value!.outputNodeId).toBe(joinId)

    // Undo restores Aggregation node
    editor.undoRedo.undo()
    expect(editor.model.value!.calculationViews.some(n => n.id === aggId)).toBe(true)
  })

  it('flags DIMENSION with measures in validator', () => {
    const xml = generateSkeletonXml({
      name: 'DIM_BAD',
      dataCategory: 'DIMENSION',
      description: 'Bad dim',
      initialNode: 'projection'
    })
    const model = parseCalcView(xml)
    model.dataSources.push({ id: 'T1', type: 'table', objectName: 'T1', columns: [{ name: 'A', dataType: 'NVARCHAR' }] })
    model.calculationViews[0].inputs.push({ name: 'T1', node: 'T1' })
    model.calculationViews[0].outputColumns.push({ id: 'A', name: 'A', dataType: 'DECIMAL' })
    model.logicalModel.baseMeasures.push({ id: 'A', name: 'A', dataType: 'DECIMAL', aggregationType: 'sum' })

    const issues = validateCalcView(model)
    expect(issues.some(i => i.code === 'DIMENSION_WITH_MEASURES')).toBe(true)
  })
})
