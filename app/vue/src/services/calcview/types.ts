export type DataCategory = 'CUBE' | 'DIMENSION' | 'DEFAULT'

export type NodeType =
  | 'join' | 'nonEquiJoin' | 'projection' | 'aggregation'
  | 'union' | 'minus' | 'intersect' | 'rank'
  | 'windowFunction' | 'tableFunction' | 'hierarchyFunction' | 'anonymize'

export type JoinType =
  | 'inner' | 'leftOuter' | 'rightOuter' | 'fullOuter'
  | 'textJoin' | 'referential' | 'semi' | 'anti'

export type JoinCardinality = '1..1' | '1..N' | 'N..1' | 'N..M'

export type ExpressionLanguage = 'SQL' | 'COLUMN_ENGINE'

export interface CalcViewModel {
  id: string
  description: string
  dataCategory: DataCategory
  applyPrivilegeType: string
  schemaVersion?: string
  outputViewType?: 'Aggregation' | 'Projection'
  dimensionType?: 'STANDARD' | 'TIME' | ''
  defaultClient?: string
  defaultLanguage?: string
  visibility?: 'reportingEnabled' | 'internal'
  cacheInvalidationPeriod?: 'NONE' | 'HOURLY' | 'DAILY'
  enforceSqlExecution?: boolean
  hierarchyGeneration?: 'SQL' | 'NONE'
  maskMode?: 'DEFAULT' | 'SESSIONUSER'
  pruningTable?: string
  deprecated?: boolean
  deprecationOption?: 'DeprecateOnly' | 'DeprecateAndBlockQueries'
  deprecationNote?: string
  starJoin?: boolean
  dataSources: DataSource[]
  calculationViews: CalcViewNode[]
  logicalModel: LogicalModel
  localVariables: Variable[]
  variableMappings: VariableMapping[]
  layout: LayoutInfo
  _unknownElements: unknown[]
  _rawScenarioAttrs?: Record<string, string>
  outputNodeId?: string
}

export interface CalcViewNode {
  id: string
  description?: string
  type: NodeType
  inputs: NodeInput[]
  outputColumns: Column[]
  calculatedColumns: CalculatedColumn[]
  filterExpression?: string
  filterExpressionLanguage?: ExpressionLanguage
  keepFlag?: boolean
  joinConfig?: JoinConfig
  rankConfig?: RankConfig
  windowFunctionConfig?: WindowFunctionConfig
  unionConfig?: UnionConfig
  tableFunctionConfig?: TableFunctionConfig
  hierarchyFunctionConfig?: HierarchyFunctionConfig
  anonymizeConfig?: AnonymizeConfig
}

export interface ColumnMapping {
  type: 'attribute' | 'constant'
  target: string
  source?: string
  constantValue?: string
  isNull?: boolean
}

export interface NodeInput {
  name: string
  node: string
  mappings?: ColumnMapping[]
  emptyUnionBehavior?: 'NO_ROW' | 'ROW'
  tableParameterName?: string
}

export interface JoinConfig {
  joinType: JoinType
  cardinality: JoinCardinality
  conditions: JoinCondition[]
  dynamic?: boolean
  languageColumn?: string
  optimizeJoinColumns?: boolean
  joinExpression?: string
}

export interface JoinCondition {
  leftColumn: string
  rightColumn: string
  operator: '=' | '<' | '>' | '<=' | '>=' | '!='
}

export interface RankConfig {
  rankType?: 'RANK' | 'DENSE_RANK' | 'ROW_NUMBER' | 'SUM' | 'PERCENT'
  orderBy: { column: string; direction: 'ASC' | 'DESC' }[]
  thresholdType: 'top' | 'bottom'
  count: number
  variableName?: string
  allValues?: boolean
  offset?: number
  partitionColumns?: string[]
  dynamicPartitionAttributes?: boolean
  rankColumnName?: string
}

export interface WindowFunctionDef {
  id: string
  name:
    | 'LAG' | 'LEAD' | 'ROW_NUMBER' | 'RANK' | 'DENSE_RANK' | 'NTILE'
    | 'FIRST_VALUE' | 'LAST_VALUE' | 'PERCENT_RANK' | 'CUME_DIST'
    | 'SUM' | 'AVG' | 'MIN' | 'MAX' | 'COUNT'
  arguments: string[]
  resultColumn: string
  dataType: string
  length?: number
  scale?: number
}

export interface WindowFrameConfig {
  frameType: 'ROWS' | 'RANGE'
  startType: 'UNBOUNDED_PRECEDING' | 'CURRENT_ROW' | 'PRECEDING' | 'FOLLOWING'
  startOffset?: string
  endType: 'UNBOUNDED_FOLLOWING' | 'CURRENT_ROW' | 'PRECEDING' | 'FOLLOWING'
  endOffset?: string
}

export interface WindowFunctionConfig {
  functions: WindowFunctionDef[]
  partitionColumns: string[]
  orderBy: { column: string; direction: 'ASC' | 'DESC' }[]
  frame?: WindowFrameConfig
}

export interface UnionConfig {
  pruningType?: 'NONE' | 'REMOVE_EMPTY' | 'CONFIG_TABLE'
}

export interface TableFunctionConfig {
  schemaName: string
  functionName: string
  parameterMappings: { paramName: string; value: string; isVariable?: boolean }[]
}

export interface HierarchyFunctionConfig {
  hierarchyType: 'leveled' | 'parentChild'
  sourceNode: string
  parentColumn?: string
  childColumn?: string
  startRankColumn?: string
  depth?: number
  orphanHandling?: 'ROOT_NODES' | 'ERROR' | 'IGNORE' | 'STEPPARENT'
  cycleHandling?: 'BREAKUP' | 'ERROR'
  levels?: { name: string; column: string }[]
}

export interface AnonymizeConfig {
  method: 'kAnonymity' | 'differentialPrivacy' | 'lDiversity'
  k?: number
  l?: number
  epsilon?: number
  sensitivity?: number
  sequenceColumn?: string
  sensitiveColumn?: string
  quasiIdentifiers?: { column: string; hierarchyView?: string }[]
}

export interface DataSource {
  id: string
  type: 'table' | 'view' | 'calculationView' | 'tableFunction'
  schemaName?: string
  objectName: string
  columns: ColumnInfo[]
  temporalSource?: boolean
  systemTime1?: string
  systemTime2?: string
}

export interface ColumnInfo {
  name: string
  dataType: string
  length?: number
  precision?: number
  scale?: number
  isKey?: boolean
}

export interface MeasureConversion {
  type: 'currency' | 'unit'
  client?: string
  schema?: string
  sourceUnit: string
  sourceUnitIsColumn?: boolean
  targetUnit: string
  targetUnitIsParameter?: boolean
  targetUnitIsColumn?: boolean
  referenceDate?: string
  referenceDateIsColumn?: boolean
  referenceDateIsParameter?: boolean
  exchangeRateType?: string
  uponFailure?: 'FAIL' | 'IGNORE' | 'SET_TO_NULL'
}

export interface ExceptionAggregation {
  aggregationType: 'COUNT_DISTINCT' | 'SUM' | 'MIN' | 'MAX' | 'AVG' | 'FIRST' | 'LAST'
  attributeNames: string[]
}

export interface Column {
  id: string
  name: string
  sourceColumn?: string
  sourceNode?: string
  dataType: string
  length?: number
  precision?: number
  scale?: number
  order?: number
  isKey?: boolean
  keepFlag?: boolean
  transparentFilter?: boolean
  displayAttribute?: boolean
  descriptionColumnName?: string
  semanticType?: 'attribute' | 'measure'
  semanticSubType?: string
  aggregationType?: string
  measureType?: 'simple' | 'amountWithCurrency' | 'quantityWithUnit'
  label?: string
  hidden?: boolean
  maskingExpression?: string
  conversion?: MeasureConversion
  exceptionAggregation?: ExceptionAggregation
}

export interface CalculatedColumn {
  id: string
  name: string
  dataType: string
  length?: number
  precision?: number
  scale?: number
  expression: string
  expressionLanguage?: ExpressionLanguage
  aggregationType?: string
  calculatedMeasureType?: 'regular' | 'counter'
  label?: string
  hidden?: boolean
  order?: number
  conversion?: MeasureConversion
  exceptionAggregation?: ExceptionAggregation
}

export interface SharedDimensionJoin {
  id: string
  associatedObjectUri: string
  factColumns: string[]
  dimensionColumns: string[]
  joinType: 'referential' | 'leftOuter' | 'inner'
  cardinality?: JoinCardinality
}

export interface LogicalModel {
  attributes: Column[]
  calculatedAttributes: CalculatedColumn[]
  baseMeasures: Column[]
  calculatedMeasures: CalculatedColumn[]
  restrictedMeasures: RestrictedMeasure[]
  hierarchies: Hierarchy[]
  sharedDimensions?: SharedDimensionJoin[]
}

export interface RestrictedMeasure {
  id: string
  name: string
  baseMeasure: string
  aggregationType?: string
  dataType?: string
  length?: number
  scale?: number
  restriction: RestrictionFilter[]
  restrictionExpression?: string
  label?: string
  hidden?: boolean
  exceptionAggregation?: ExceptionAggregation
}

export interface RestrictionFilter {
  attributeName: string
  operator: '=' | '!=' | 'IN' | 'BETWEEN'
  values: string[]
  including?: boolean
}

export interface Hierarchy {
  id: string
  name: string
  type: 'leveled' | 'parentChild'
  levels?: HierarchyLevel[]
  parentColumn?: string
  childColumn?: string
  rootNodeVisibility?: 'ADD_ROOT_NODE_IF_DEFINED' | 'ADD_ROOT_NODE' | 'DO_NOT_ADD_ROOT_NODE'
  orphanedNodesHandling?: 'ROOT_NODES' | 'ERROR' | 'IGNORE' | 'STEPPARENT_NODE'
  cycleHandling?: 'BREAKUP' | 'ERROR'
  aggregateAllNodes?: boolean
}

export interface HierarchyLevel {
  name: string
  column: string
  ordinal: number
  orderAttribute?: string
  sortDirection?: 'ASC' | 'DESC'
}

export interface Variable {
  id: string
  name: string
  isParameter?: boolean
  dataType: string
  length?: number
  scale?: number
  defaultValue?: string
  isExpression?: boolean
  selectionType?: 'single' | 'interval' | 'range'
  multiLine?: boolean
  mandatory?: boolean
  description?: string
  valueDomain?: 'empty' | 'Currency' | 'UnitOfMeasure' | 'Date' | 'AttributeValue' | 'StaticList'
  referenceColumn?: string
  staticEntries?: { id: string; description?: string }[]
}

export interface VariableMapping {
  sourceVariable: string
  targetVariable: string
  nodeId: string
  resourceUri?: string
  isConstant?: boolean
}

export interface LayoutInfo {
  shapes: NodeShape[]
}

export interface NodeShape {
  modelObjectName: string
  modelObjectNameSpace: string
  modelObjectType?: string
  expanded: boolean
  upperLeftCorner: { x: number; y: number }
  size?: { width?: number; height?: number }
}
