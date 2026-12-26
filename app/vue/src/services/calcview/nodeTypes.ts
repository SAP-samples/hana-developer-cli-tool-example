import type { NodeType } from './types'

export interface NodeTypeDefinition {
  type: NodeType
  label: string
  icon: string
  themeVariable: string
  maxInputs: number
  canBeLeaf: boolean
  description: string
}

export const NODE_TYPE_DEFINITIONS: Record<NodeType, NodeTypeDefinition> = {
  projection: {
    type: 'projection',
    label: 'Projection',
    icon: '▦',
    themeVariable: '--sapChart_OrderedColor_6',
    maxInputs: 1,
    canBeLeaf: true,
    description: 'Select, rename, filter, and compute columns from a single source'
  },
  aggregation: {
    type: 'aggregation',
    label: 'Aggregation',
    icon: 'Σ',
    themeVariable: '--sapChart_OrderedColor_7',
    maxInputs: 1,
    canBeLeaf: true,
    description: 'Group attributes and aggregate measures (SUM, MIN, MAX, COUNT, AVG)'
  },
  join: {
    type: 'join',
    label: 'Join',
    icon: '⊕',
    themeVariable: '--sapChart_OrderedColor_1',
    maxInputs: 2,
    canBeLeaf: true,
    description: 'Combine two inputs using equi, outer, referential, text, semi, or anti joins'
  },
  nonEquiJoin: {
    type: 'nonEquiJoin',
    label: 'Non Equi Join',
    icon: '⊗',
    themeVariable: '--sapChart_OrderedColor_2',
    maxInputs: 2,
    canBeLeaf: true,
    description: 'Combine two inputs using inequality or complex SQL join expressions'
  },
  union: {
    type: 'union',
    label: 'Union',
    icon: '⊎',
    themeVariable: '--sapChart_OrderedColor_3',
    maxInputs: Infinity,
    canBeLeaf: true,
    description: 'Combine multiple inputs vertically with column & constant mappings'
  },
  minus: {
    type: 'minus',
    label: 'Minus',
    icon: '⊖',
    themeVariable: '--sapChart_OrderedColor_4',
    maxInputs: 2,
    canBeLeaf: true,
    description: 'Return rows from Input 1 that do not appear in Input 2'
  },
  intersect: {
    type: 'intersect',
    label: 'Intersect',
    icon: '⊓',
    themeVariable: '--sapChart_OrderedColor_5',
    maxInputs: 2,
    canBeLeaf: true,
    description: 'Return rows common to both Input 1 and Input 2'
  },
  rank: {
    type: 'rank',
    label: 'Rank',
    icon: '⧗',
    themeVariable: '--sapChart_OrderedColor_8',
    maxInputs: 1,
    canBeLeaf: true,
    description: 'Partition and rank rows (Top/Bottom N, RANK, DENSE_RANK, ROW_NUMBER, SUM)'
  },
  windowFunction: {
    type: 'windowFunction',
    label: 'Window Function',
    icon: '⊞',
    themeVariable: '--sapChart_OrderedColor_11',
    maxInputs: 1,
    canBeLeaf: true,
    description: 'Compute window functions (LAG, LEAD, NTILE, FIRST/LAST_VALUE, moving aggregates)'
  },
  tableFunction: {
    type: 'tableFunction',
    label: 'Table Function',
    icon: 'ƒ',
    themeVariable: '--sapChart_OrderedColor_9',
    maxInputs: Infinity,
    canBeLeaf: true,
    description: 'Wrap a SQLScript Table Function (.hdbfunction) with scalar & table parameters'
  },
  hierarchyFunction: {
    type: 'hierarchyFunction',
    label: 'Hierarchy Function',
    icon: '⊹',
    themeVariable: '--sapChart_OrderedColor_10',
    maxInputs: 1,
    canBeLeaf: true,
    description: 'Generate or navigate SQL hierarchies (parent-child or leveled)'
  },
  anonymize: {
    type: 'anonymize',
    label: 'Anonymization',
    icon: '⊘',
    themeVariable: '--sapAccentColor8',
    maxInputs: 1,
    canBeLeaf: true,
    description: 'Protect data privacy with k-Anonymity, Differential Privacy, or l-Diversity'
  }
}

export const SEMANTICS_THEME_VARIABLE = '--sapAccentColor6'

export const HANA_DATA_TYPES = [
  'NVARCHAR', 'VARCHAR', 'NCLOB',
  'INTEGER', 'BIGINT', 'SMALLINT', 'TINYINT',
  'DECIMAL', 'DOUBLE', 'REAL',
  'BOOLEAN',
  'DATE', 'TIME', 'SECONDDATE', 'TIMESTAMP',
  'VARBINARY', 'BLOB',
  'REAL_VECTOR', 'HALF_VECTOR', 'ST_GEOMETRY', 'ST_POINT'
] as const

export const AGGREGATION_TYPES = [
  'sum', 'count', 'min', 'max', 'avg', 'var', 'stddev', 'median', 'none'
] as const

export function isNumericDataType(dt: string): boolean {
  const upper = (dt || '').toUpperCase()
  return (
    upper.startsWith('DECIMAL') ||
    upper === 'INTEGER' ||
    upper === 'INT' ||
    upper === 'BIGINT' ||
    upper === 'SMALLINT' ||
    upper === 'TINYINT' ||
    upper === 'DOUBLE' ||
    upper === 'REAL' ||
    upper === 'FLOAT' ||
    upper.startsWith('SMALLDECIMAL')
  )
}
