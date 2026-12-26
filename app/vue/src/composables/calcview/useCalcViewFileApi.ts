import { useHanaApi } from '../useHanaApi'
import { getAdapter } from '../../adapters/environment'
import type { ColumnInfo } from '../../services/calcview/types'

export interface CalcViewFileInfo {
  name: string
  fileName: string
  filePath: string
  dataCategory?: string
  description?: string
  nodeCount?: number
  lastModified: string
  size: number
}

export interface ProjectArtifactInfo {
  id: string
  objectName: string
  schemaName?: string
  type: 'table' | 'view' | 'calculationView' | 'tableFunction'
  filePath: string
  columns: ColumnInfo[]
  parameters: { name: string; dataType: string }[]
}

function apiBaseUrl(): string {
  try {
    return getAdapter().getApiBaseUrl()
  } catch {
    return ''
  }
}

export function useCalcViewFileApi() {
  const { fetchDirect, execute } = useHanaApi()

  async function listProjectFiles(dirPath: string): Promise<CalcViewFileInfo[]> {
    const encoded = encodeURIComponent(dirPath)
    return fetchDirect<CalcViewFileInfo[]>(`/hana/calcview/project/list?path=${encoded}`)
  }

  async function listProjectArtifacts(dirPath: string): Promise<ProjectArtifactInfo[]> {
    if (!dirPath) return []
    const encoded = encodeURIComponent(dirPath)
    return fetchDirect<ProjectArtifactInfo[]>(`/hana/calcview/project/artifacts?path=${encoded}`)
  }

  async function readProjectFile(filePath: string, basePath?: string): Promise<{ xml: string; filePath: string }> {
    let url = `/hana/calcview/project/read?file=${encodeURIComponent(filePath)}`
    if (basePath) url += `&base=${encodeURIComponent(basePath)}`
    return fetchDirect<{ xml: string; filePath: string }>(url)
  }

  async function writeProjectFile(filePath: string, xml: string, basePath?: string): Promise<{ success: boolean; filePath: string }> {
    const res = await fetch(`${apiBaseUrl()}/hana/calcview/project/write`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: filePath, xml, base: basePath })
    })
    if (!res.ok) {
      const detail = await res.json().catch(() => ({ error: res.statusText }))
      throw new Error(detail.error || `${res.status} ${res.statusText}`)
    }
    return res.json()
  }

  async function getDataSourceColumns(params: {
    name: string
    schema?: string
    type?: string
  }): Promise<{ columns: ColumnInfo[]; parameters: { name: string; dataType: string }[] }> {
    const qs = new URLSearchParams({ name: params.name })
    if (params.schema) qs.set('schema', params.schema)
    if (params.type) qs.set('type', params.type)
    try {
      return await fetchDirect(`/hana/calcview/datasources/columns?${qs.toString()}`)
    } catch {
      return { columns: [], parameters: [] }
    }
  }

  async function listRuntimeViews(schema?: string): Promise<any[]> {
    try {
      const qs = schema ? `?schema=${encodeURIComponent(schema)}` : ''
      return await fetchDirect<any[]>(`/hana/calcview/runtime/list${qs}`)
    } catch {
      try {
        return await execute<any[]>('calcViewAnalyzer', { view: '*', limit: 200 })
      } catch {
        return []
      }
    }
  }

  async function readRuntimeView(name: string, schema?: string): Promise<{ xml: string; synthesized?: boolean }> {
    const qs = new URLSearchParams({ name })
    if (schema) qs.set('schema', schema)
    return fetchDirect(`/hana/calcview/runtime/read?${qs.toString()}`)
  }

  return {
    listProjectFiles,
    listProjectArtifacts,
    readProjectFile,
    writeProjectFile,
    getDataSourceColumns,
    listRuntimeViews,
    readRuntimeView
  }
}

export function generateSkeletonXml(config: {
  name: string
  dataCategory: string
  description: string
  initialNode: string
  starJoin?: boolean
}): string {
  const { name, dataCategory, description, initialNode, starJoin } = config
  const outputViewType = starJoin
    ? ''
    : dataCategory === 'DIMENSION'
      ? ' outputViewType="Projection" dimensionType="STANDARD"'
      : ' outputViewType="Aggregation"'

  let calcViewsXml = ''
  let shapesXml = ''
  let rootAttr = ''

  if (initialNode !== 'none') {
    const typeMap: Record<string, string> = {
      projection: 'Calculation:ProjectionView',
      aggregation: 'Calculation:AggregationView',
      join: 'Calculation:JoinView',
      union: 'Calculation:UnionView',
      rank: 'Calculation:RankView',
      tableFunction: 'Calculation:TableFunctionView'
    }
    const xsiType = typeMap[initialNode] || 'Calculation:ProjectionView'
    const nodeId = `${initialNode.charAt(0).toUpperCase() + initialNode.slice(1)}_1`
    const joinAttrs = initialNode === 'join' ? ' cardinality="C1_1" joinType="inner"' : ''
    rootAttr = ` id="${nodeId}"`

    calcViewsXml = `
    <calculationView xsi:type="${xsiType}" id="${nodeId}"${joinAttrs}>
      <viewAttributes/>
      <calculatedViewAttributes/>
    </calculationView>`

    shapesXml = `
      <shape expanded="true" modelObjectName="${nodeId}" modelObjectNameSpace="CalculationView">
        <upperLeftCorner x="220" y="250"/>
      </shape>`
  }

  const starJoinXml = starJoin ? '\n    <sharedDimensions/>' : ''

  return `<?xml version="1.0" encoding="UTF-8"?>
<Calculation:scenario xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:Calculation="http://www.sap.com/ndb/BiModelCalculation.ecore" id="${name}" applyPrivilegeType="NONE" dataCategory="${dataCategory}" schemaVersion="3.0"${outputViewType} defaultClient="$$client$$" visibility="reportingEnabled" calculationScenarioType="TREE_BASED" enforceSqlExecution="false">
  <descriptions defaultDescription="${description || name}"/>
  <localVariables/>
  <variableMappings/>
  <dataSources/>
  <calculationViews>${calcViewsXml}
  </calculationViews>
  <logicalModel${rootAttr}>
    <attributes/>
    <calculatedAttributes/>
    <baseMeasures/>
    <calculatedMeasures/>
    <restrictedMeasures/>
    <localDimensions/>${starJoinXml}
  </logicalModel>
  <layout>
    <shapes>
      <shape expanded="true" modelObjectName="Output" modelObjectNameSpace="MeasureGroup">
        <upperLeftCorner x="220" y="60"/>
      </shape>${shapesXml}
    </shapes>
  </layout>
</Calculation:scenario>
`
}
