// @ts-check
/**
 * @module calcView - Routes for calculation view project file & metadata operations
 * Provides endpoints for listing, reading, and writing .hdbcalculationview files,
 * discovering local design-time HANA artifacts (.hdbtable, .hdbview, .hdbfunction, .hdbcalculationview),
 * and inspecting live HANA data source columns and runtime calculation views.
 */

import path from 'path'
import fs from 'fs/promises'
import fsSync from 'fs'
import express from 'express'
import { glob } from 'glob'

const jsonParser = express.json({ limit: '10mb' })

const SAFE_NAMESPACE = /^[A-Za-z0-9_.:-]+$/

/**
 * Walk up from `dir` looking for a `.hdinamespace` file with a non-empty `name`.
 * @param {string} dir
 * @param {string} stopAt
 * @returns {string}
 */
function resolveHdiNamespace(dir, stopAt) {
  let current = path.resolve(dir)
  const root = path.resolve(stopAt)
  for (let i = 0; i < 30; i++) {
    const candidate = path.join(current, '.hdinamespace')
    try {
      if (fsSync.existsSync(candidate)) {
        const parsed = JSON.parse(fsSync.readFileSync(candidate, 'utf-8'))
        if (typeof parsed.name === 'string' && parsed.name.length > 0 && SAFE_NAMESPACE.test(parsed.name)) {
          return parsed.name
        }
        return ''
      }
    } catch {
      // ignore malformed .hdinamespace
    }
    if (current === root) break
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
  }
  return ''
}

/**
 * Strip SQL comments (`-- ...` and block comments) for lightweight DDL parsing.
 * @param {string} sql
 * @returns {string}
 */
function stripSqlComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
}

/**
 * Split a parenthesized SQL column/parameter list on top-level commas.
 * @param {string} body
 * @returns {string[]}
 */
function splitTopLevelCommas(body) {
  /** @type {string[]} */
  const parts = []
  let depth = 0
  let inSingle = false
  let inDouble = false
  let start = 0
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]
    if (ch === "'" && !inDouble) inSingle = !inSingle
    else if (ch === '"' && !inSingle) inDouble = !inDouble
    else if (!inSingle && !inDouble) {
      if (ch === '(') depth++
      else if (ch === ')') depth = Math.max(0, depth - 1)
      else if (ch === ',' && depth === 0) {
        parts.push(body.slice(start, i).trim())
        start = i + 1
      }
    }
  }
  const tail = body.slice(start).trim()
  if (tail) parts.push(tail)
  return parts
}

/**
 * Extract content inside the first balanced `(...)` starting at or after `startIndex`.
 * @param {string} text
 * @param {number} startIndex
 * @returns {{ content: string, endIndex: number } | null}
 */
function extractBalancedParens(text, startIndex) {
  const openIdx = text.indexOf('(', startIndex)
  if (openIdx === -1) return null
  let depth = 0
  let inSingle = false
  let inDouble = false
  for (let i = openIdx; i < text.length; i++) {
    const ch = text[i]
    if (ch === "'" && !inDouble) inSingle = !inSingle
    else if (ch === '"' && !inSingle) inDouble = !inDouble
    else if (!inSingle && !inDouble) {
      if (ch === '(') depth++
      else if (ch === ')') {
        depth--
        if (depth === 0) {
          return { content: text.slice(openIdx + 1, i), endIndex: i }
        }
      }
    }
  }
  return null
}

/**
 * Parse SQL column definitions from inside `TABLE ... ( ... )` or `RETURNS TABLE ( ... )`.
 * @param {string} parenBody
 */
function parseDdlColumns(parenBody) {
  const entries = splitTopLevelCommas(parenBody)
  /** @type {Array<{ name: string, dataType: string, length?: number, scale?: number, isKey?: boolean }>} */
  const columns = []
  /** @type {Set<string>} */
  const pkSet = new Set()

  for (const entry of entries) {
    if (!entry) continue
    const pkMatch = entry.match(/^(?:CONSTRAINT\s+\S+\s+)?PRIMARY\s+KEY\s*\(([^)]+)\)/i)
    if (pkMatch) {
      for (const k of pkMatch[1].split(',')) {
        const clean = k.trim().replace(/^"(.*)"$/, '$1')
        if (clean) pkSet.add(clean)
      }
      continue
    }
    if (/^(?:UNIQUE|FOREIGN\s+KEY|CHECK|CONSTRAINT)\b/i.test(entry)) continue

    const colMatch = entry.match(/^("([^"]+)"|[A-Za-z_][A-Za-z0-9_.$]*)\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*\(\s*(\d+)(?:\s*,\s*(\d+))?\s*\))?([\s\S]*)$/i)
    if (!colMatch) continue
    const rawIdent = colMatch[1]
    const colName = colMatch[2] ? colMatch[2] : rawIdent.toUpperCase()
    const dataType = colMatch[3].toUpperCase()
    const len = colMatch[4] ? parseInt(colMatch[4], 10) : undefined
    const scale = colMatch[5] ? parseInt(colMatch[5], 10) : undefined
    const rest = colMatch[6] || ''
    const isKey = /\bPRIMARY\s+KEY\b/i.test(rest)
    columns.push({
      name: colName,
      dataType,
      ...(len !== undefined ? { length: len } : {}),
      ...(scale !== undefined ? { scale } : {}),
      ...(isKey ? { isKey: true } : {})
    })
  }

  for (const col of columns) {
    if (pkSet.has(col.name)) col.isKey = true
  }
  return columns
}

/**
 * Parse a design-time HANA artifact file into metadata + columns + parameters.
 * @param {string} filePath
 * @param {string} baseDir
 */
async function parseArtifactFile(filePath, baseDir) {
  const ext = path.extname(filePath).toLowerCase()
  const content = await fs.readFile(filePath, 'utf-8')
  const ns = resolveHdiNamespace(path.dirname(filePath), baseDir)
  const stem = path.basename(filePath, path.extname(filePath))

  if (ext === '.hdbtable' || ext === '.hdbmigrationtable') {
    const clean = stripSqlComments(content)
    const headerMatch = clean.match(/\bTABLE\s+("([^"]+)"|[A-Za-z0-9_.:]+)/i)
    let objectName = ns ? `${ns}::${stem}` : stem
    if (headerMatch) {
      objectName = headerMatch[2] || headerMatch[1]
    }
    const parens = headerMatch ? extractBalancedParens(clean, (headerMatch.index || 0) + headerMatch[0].length) : extractBalancedParens(clean, 0)
    const columns = parens ? parseDdlColumns(parens.content) : []
    return {
      id: objectName,
      objectName,
      type: 'table',
      filePath,
      columns,
      parameters: []
    }
  }

  if (ext === '.hdbview') {
    const clean = stripSqlComments(content)
    const headerMatch = clean.match(/\bVIEW\s+("([^"]+)"|[A-Za-z0-9_.:]+)/i)
    const objectName = headerMatch ? (headerMatch[2] || headerMatch[1]) : (ns ? `${ns}::${stem}` : stem)
    /** @type {Array<{ name: string, dataType: string }>} */
    const columns = []
    // Optional explicit view column list: VIEW MyView (COL1, COL2) AS SELECT ...
    if (headerMatch) {
      const afterName = clean.slice((headerMatch.index || 0) + headerMatch[0].length).trimStart()
      if (afterName.startsWith('(')) {
        const parens = extractBalancedParens(afterName, 0)
        if (parens) {
          for (const item of splitTopLevelCommas(parens.content)) {
            const name = item.replace(/^"(.*)"$/, '$1').trim()
            if (name) columns.push({ name, dataType: 'NVARCHAR' })
          }
        }
      }
    }
    return {
      id: objectName,
      objectName,
      type: 'view',
      filePath,
      columns,
      parameters: []
    }
  }

  if (ext === '.hdbfunction') {
    const clean = stripSqlComments(content)
    const fnMatch = clean.match(/\bFUNCTION\s+("([^"]+)"|[A-Za-z0-9_.:]+)/i)
    const objectName = fnMatch ? (fnMatch[2] || fnMatch[1]) : (ns ? `${ns}::${stem}` : stem)
    /** @type {Array<{ name: string, dataType: string }>} */
    const parameters = []
    /** @type {Array<{ name: string, dataType: string, length?: number, scale?: number }>} */
    let columns = []

    if (fnMatch) {
      const paramParens = extractBalancedParens(clean, (fnMatch.index || 0) + fnMatch[0].length)
      if (paramParens) {
        for (const p of splitTopLevelCommas(paramParens.content)) {
          const pm = p.match(/^(?:IN\s+)?("([^"]+)"|[A-Za-z_][A-Za-z0-9_]*)\s+([A-Za-z_][A-Za-z0-9_]*)/i)
          if (pm) {
            const pName = pm[2] || pm[1].toUpperCase()
            const pType = pm[3].toUpperCase()
            if (pType !== 'TABLE') {
              parameters.push({ name: pName, dataType: pType })
            }
          }
        }
        const afterParams = clean.slice(paramParens.endIndex + 1)
        const retMatch = afterParams.match(/\bRETURNS\s+TABLE\b/i)
        if (retMatch) {
          const retParens = extractBalancedParens(afterParams, (retMatch.index || 0) + retMatch[0].length)
          if (retParens) {
            columns = parseDdlColumns(retParens.content)
          }
        }
      }
    }

    return {
      id: objectName,
      objectName,
      type: 'tableFunction',
      filePath,
      columns,
      parameters
    }
  }

  if (ext === '.hdbsynonym') {
    try {
      const parsed = JSON.parse(content)
      const keys = Object.keys(parsed)
      const synName = keys[0] || stem
      const target = parsed[synName]?.target || {}
      return {
        id: synName,
        objectName: synName,
        schemaName: target.schema,
        type: 'table',
        filePath,
        columns: [],
        parameters: []
      }
    } catch {
      return null
    }
  }

  if (ext === '.hdbcalculationview') {
    const idMatch = content.match(/<Calculation:scenario\b[^>]*\bid="([^"]+)"/)
    const objectName = idMatch ? idMatch[1] : (ns ? `${ns}::${stem}` : stem)
    /** @type {Array<{ name: string, dataType: string, isKey?: boolean }>} */
    const columns = []
    /** @type {Array<{ name: string, dataType: string }>} */
    const parameters = []

    const logicalBlockMatch = content.match(/<logicalModel\b[\s\S]*?<\/logicalModel>/)
    const logicalXml = logicalBlockMatch ? logicalBlockMatch[0] : content

    for (const m of logicalXml.matchAll(/<attribute\b([^>]*?)(?:\/>|>)/g)) {
      const attrs = m[1]
      const idAttr = attrs.match(/\bid="([^"]+)"/)
      if (idAttr && !idAttr[1].endsWith('$local')) {
        columns.push({
          name: idAttr[1],
          dataType: 'NVARCHAR',
          ...(attrs.includes('key="true"') ? { isKey: true } : {})
        })
      }
    }
    for (const m of logicalXml.matchAll(/<calculatedAttribute\b([^>]*?)(?:\/>|>)/g)) {
      const idAttr = m[1].match(/\bid="([^"]+)"/)
      const dtAttr = m[1].match(/\bdatatype="([^"]+)"/)
      if (idAttr) columns.push({ name: idAttr[1], dataType: dtAttr ? dtAttr[1] : 'NVARCHAR' })
    }
    for (const m of logicalXml.matchAll(/<(?:measure|calculatedMeasure|restrictedMeasure)\b([^>]*?)(?:\/>|>)/g)) {
      const idAttr = m[1].match(/\bid="([^"]+)"/)
      const dtAttr = m[1].match(/\bdatatype="([^"]+)"/)
      if (idAttr) columns.push({ name: idAttr[1], dataType: dtAttr ? dtAttr[1] : 'DECIMAL' })
    }
    for (const vm of content.matchAll(/<variable\b[^>]*\bid="([^"]+)"[\s\S]*?<\/variable>/g)) {
      const dtMatch = vm[0].match(/\bdatatype="([^"]+)"/)
      parameters.push({ name: vm[1], dataType: dtMatch ? dtMatch[1] : 'NVARCHAR' })
    }

    return {
      id: objectName,
      objectName,
      type: 'calculationView',
      filePath,
      columns,
      parameters
    }
  }

  return null
}

/**
 * @param {import('express').Application} app - Express application instance
 */
export function route(app) {

  /**
   * @swagger
   * /hana/calcview/project/list:
   *   get:
   *     tags: [Calculation Views]
   *     summary: List .hdbcalculationview files in a directory
   */
  app.get('/hana/calcview/project/list', async (req, res, next) => {
    try {
      const dirPath = req.query.path
      if (!dirPath) {
        return res.status(400).json({ error: 'path parameter is required' })
      }

      const pattern = path.posix.join(String(dirPath).replace(/\\/g, '/'), '**', '*.hdbcalculationview')
      const files = await glob(pattern, { ignore: ['**/node_modules/**', '**/.git/**'] })

      const results = await Promise.all(files.map(async (filePath) => {
        const stat = await fs.stat(filePath)
        const fileName = path.basename(filePath)
        const name = fileName.replace('.hdbcalculationview', '')
        let dataCategory = ''
        let description = ''
        let nodeCount = 0
        try {
          const snippet = await fs.readFile(filePath, 'utf-8')
          const catMatch = snippet.match(/\bdataCategory="([^"]+)"/)
          const descMatch = snippet.match(/<descriptions\s+defaultDescription="([^"]*)"/)
          const nodes = snippet.match(/<calculationView\b/g)
          if (catMatch) dataCategory = catMatch[1]
          if (descMatch) description = descMatch[1]
          if (nodes) nodeCount = nodes.length
        } catch {
          // ignore metadata sniff errors
        }
        return {
          name,
          fileName,
          filePath,
          dataCategory,
          description,
          nodeCount,
          lastModified: stat.mtime.toISOString(),
          size: stat.size
        }
      }))

      res.status(200).json(results)
    } catch (error) {
      next(error)
    }
  })

  /**
   * @swagger
   * /hana/calcview/project/artifacts:
   *   get:
   *     tags: [Calculation Views]
   *     summary: List local HANA design-time artifacts (.hdbtable, .hdbview, .hdbfunction, .hdbcalculationview, .hdbsynonym) with parsed columns
   */
  app.get('/hana/calcview/project/artifacts', async (req, res, next) => {
    try {
      const dirPath = req.query.path
      if (!dirPath) {
        return res.status(400).json({ error: 'path parameter is required' })
      }
      const normalizedDir = path.resolve(String(dirPath))
      const posixDir = normalizedDir.replace(/\\/g, '/')
      const pattern = `${posixDir}/**/*.{hdbtable,hdbmigrationtable,hdbview,hdbfunction,hdbcalculationview,hdbsynonym}`
      const files = await glob(pattern, { ignore: ['**/node_modules/**', '**/.git/**'] })

      const parsed = await Promise.all(files.map(f => parseArtifactFile(f, normalizedDir).catch(() => null)))
      res.status(200).json(parsed.filter(Boolean))
    } catch (error) {
      next(error)
    }
  })

  /**
   * @swagger
   * /hana/calcview/project/read:
   *   get:
   *     tags: [Calculation Views]
   *     summary: Read a .hdbcalculationview file
   */
  app.get('/hana/calcview/project/read', async (req, res, next) => {
    try {
      const filePath = req.query.file
      const basePath = req.query.base
      if (!filePath) {
        return res.status(400).json({ error: 'file parameter is required' })
      }

      const resolved = path.resolve(String(filePath))
      if (!resolved.endsWith('.hdbcalculationview')) {
        return res.status(403).json({ error: 'Only .hdbcalculationview files can be read' })
      }

      // Path traversal protection: resolved path must be within base directory
      if (basePath) {
        const normalizedBase = path.resolve(String(basePath))
        if (!resolved.startsWith(normalizedBase + path.sep) && resolved !== normalizedBase) {
          return res.status(403).json({ error: 'Access denied: path outside project root' })
        }
      }

      try {
        await fs.access(resolved)
      } catch {
        return res.status(404).json({ error: 'File not found' })
      }

      const xml = await fs.readFile(resolved, 'utf-8')
      res.status(200).json({ xml, filePath: resolved })
    } catch (error) {
      next(error)
    }
  })

  /**
   * @swagger
   * /hana/calcview/project/write:
   *   post:
   *     tags: [Calculation Views]
   *     summary: Write XML to a .hdbcalculationview file
   */
  app.post('/hana/calcview/project/write', jsonParser, async (req, res, next) => {
    try {
      const { file, xml, base } = req.body || {}
      if (!file || !xml) {
        return res.status(400).json({ error: 'file and xml are required' })
      }

      const resolved = path.resolve(file)
      if (!resolved.endsWith('.hdbcalculationview')) {
        return res.status(403).json({ error: 'Only .hdbcalculationview files can be written' })
      }

      // Path traversal protection: resolved path must be within base directory
      if (base) {
        const normalizedBase = path.resolve(base)
        if (!resolved.startsWith(normalizedBase + path.sep) && resolved !== normalizedBase) {
          return res.status(403).json({ error: 'Access denied: path outside project root' })
        }
      }

      await fs.mkdir(path.dirname(resolved), { recursive: true })
      await fs.writeFile(resolved, xml, 'utf-8')
      res.status(200).json({ success: true, filePath: resolved })
    } catch (error) {
      next(error)
    }
  })

  /**
   * @swagger
   * /hana/calcview/datasources/columns:
   *   get:
   *     tags: [Calculation Views]
   *     summary: Inspect column & parameter metadata for a HANA table, view, calculation view, or table function
   */
  app.get('/hana/calcview/datasources/columns', async (req, res) => {
    const base = await import('../utils/base.js')
    try {
      const objectName = String(req.query.name || '').trim()
      const rawSchema = String(req.query.schema || '').trim()
      const sourceType = String(req.query.type || 'table').trim()

      if (!objectName) {
        return res.status(400).json({ error: 'name parameter is required' })
      }

      await base.clearConnection()
      const db = await base.createDBConnection()
      const schema = rawSchema || (await base.dbClass.schemaCalc({ schema: '**CURRENT_SCHEMA**' }, db))

      if (sourceType === 'tableFunction') {
        const stmt = await db.preparePromisified(`
          SELECT PARAMETER_NAME, DATA_TYPE_NAME, LENGTH, SCALE, PARAMETER_TYPE, POSITION
          FROM SYS.FUNCTION_PARAMETERS
          WHERE SCHEMA_NAME = ? AND FUNCTION_NAME = ?
          ORDER BY POSITION
        `)
        const rows = await db.statementExecPromisified(stmt, [schema, objectName])
        const parameters = rows
          .filter((r) => r.PARAMETER_TYPE === 'IN' && r.DATA_TYPE_NAME !== 'TABLE_TYPE')
          .map((r) => ({ name: r.PARAMETER_NAME, dataType: r.DATA_TYPE_NAME, length: r.LENGTH, scale: r.SCALE }))

        // For RETURN table parameters on HANA table functions, inspect SYS.FUNCTION_PARAMETER_COLUMNS if available
        let columns = []
        try {
          const colStmt = await db.preparePromisified(`
            SELECT COLUMN_NAME, DATA_TYPE_NAME, LENGTH, SCALE, POSITION
            FROM SYS.FUNCTION_PARAMETER_COLUMNS
            WHERE SCHEMA_NAME = ? AND FUNCTION_NAME = ?
            ORDER BY POSITION
          `)
          const colRows = await db.statementExecPromisified(colStmt, [schema, objectName])
          columns = colRows.map((c) => ({
            name: c.COLUMN_NAME,
            dataType: c.DATA_TYPE_NAME,
            length: c.LENGTH,
            scale: c.SCALE
          }))
        } catch {
          columns = rows
            .filter((r) => r.PARAMETER_TYPE === 'RETURN')
            .map((r) => ({ name: r.PARAMETER_NAME, dataType: r.DATA_TYPE_NAME, length: r.LENGTH, scale: r.SCALE }))
        }
        base.end()
        return res.status(200).json({ columns, parameters })
      }

      // Query TABLE_COLUMNS first, then VIEW_COLUMNS (handles synonyms/views/calcviews transparently)
      const tblStmt = await db.preparePromisified(`
        SELECT COLUMN_NAME, DATA_TYPE_NAME, LENGTH, SCALE, INDEX_TYPE, POSITION
        FROM SYS.TABLE_COLUMNS
        WHERE SCHEMA_NAME = ? AND TABLE_NAME = ?
        ORDER BY POSITION
      `)
      let rows = await db.statementExecPromisified(tblStmt, [schema, objectName])

      if (!rows || rows.length === 0) {
        const viewStmt = await db.preparePromisified(`
          SELECT COLUMN_NAME, DATA_TYPE_NAME, LENGTH, SCALE, POSITION
          FROM SYS.VIEW_COLUMNS
          WHERE SCHEMA_NAME = ? AND VIEW_NAME = ?
          ORDER BY POSITION
        `)
        rows = await db.statementExecPromisified(viewStmt, [schema, objectName])
      }

      // Check BIMC_VARIABLE for Calculation View input parameters if present
      /** @type {Array<{ name: string, dataType: string }>} */
      let parameters = []
      if (sourceType === 'calculationView' || sourceType === 'view') {
        try {
          const paramStmt = await db.preparePromisified(`
            SELECT VARIABLE_NAME, VALUE_TYPE
            FROM _SYS_BI.BIMC_VARIABLE
            WHERE CUBE_NAME = ?
          `)
          const pRows = await db.statementExecPromisified(paramStmt, [objectName])
          parameters = pRows.map((p) => ({ name: p.VARIABLE_NAME, dataType: p.VALUE_TYPE || 'NVARCHAR' }))
        } catch {
          // _SYS_BI may not be accessible for all users
        }
      }

      base.end()
      return res.status(200).json({
        columns: (rows || []).map((r) => ({
          name: r.COLUMN_NAME,
          dataType: r.DATA_TYPE_NAME,
          length: r.LENGTH ?? undefined,
          scale: r.SCALE ?? undefined,
          isKey: r.INDEX_TYPE === 'FULL'
        })),
        parameters
      })
    } catch (error) {
      return res.status(200).json({ columns: [], parameters: [], warning: error?.message || String(error) })
    }
  })

  /**
   * @swagger
   * /hana/calcview/runtime/list:
   *   get:
   *     tags: [Calculation Views]
   *     summary: List deployed calculation views in HANA
   */
  app.get('/hana/calcview/runtime/list', async (req, res, next) => {
    const base = await import('../utils/base.js')
    try {
      await base.clearConnection()
      const db = await base.createDBConnection()
      const rawSchema = String(req.query.schema || '').trim()
      const schema = rawSchema || (await base.dbClass.schemaCalc({ schema: '**CURRENT_SCHEMA**' }, db))
      const stmt = await db.preparePromisified(`
        SELECT SCHEMA_NAME, VIEW_NAME, COMMENTS, IS_VALID, CREATE_TIME
        FROM SYS.VIEWS
        WHERE SCHEMA_NAME LIKE ? AND VIEW_TYPE = 'CALC'
        ORDER BY SCHEMA_NAME, VIEW_NAME
        LIMIT 200
      `)
      const rows = await db.statementExecPromisified(stmt, [schema])
      base.end()
      res.status(200).json(rows)
    } catch (error) {
      next(error)
    }
  })

  /**
   * @swagger
   * /hana/calcview/runtime/read:
   *   get:
   *     tags: [Calculation Views]
   *     summary: Read XML definition of a deployed HANA Calculation View where accessible
   */
  app.get('/hana/calcview/runtime/read', async (req, res, next) => {
    const base = await import('../utils/base.js')
    try {
      const viewName = String(req.query.name || '').trim()
      const rawSchema = String(req.query.schema || '').trim()
      if (!viewName) {
        return res.status(400).json({ error: 'name parameter is required' })
      }
      await base.clearConnection()
      const db = await base.createDBConnection()
      const schema = rawSchema || (await base.dbClass.schemaCalc({ schema: '**CURRENT_SCHEMA**' }, db))

      // Attempt SYS.VIEWS DEFINITION (CREATE CALCULATION SCENARIO ... WITH PARAMETERS ('REGISTERVIEWAPSLAYER'..., XML))
      const stmt = await db.preparePromisified(`
        SELECT DEFINITION FROM SYS.VIEWS
        WHERE SCHEMA_NAME = ? AND VIEW_NAME = ? AND VIEW_TYPE = 'CALC'
      `)
      const rows = await db.statementExecPromisified(stmt, [schema, viewName])
      let xml = ''
      if (rows && rows.length > 0 && rows[0].DEFINITION) {
        const def = String(rows[0].DEFINITION)
        const xmlStart = def.indexOf('<?xml')
        const scenStart = def.indexOf('<Calculation:scenario')
        if (xmlStart !== -1) {
          const endIdx = def.lastIndexOf('</Calculation:scenario>')
          if (endIdx !== -1) xml = def.slice(xmlStart, endIdx + '</Calculation:scenario>'.length)
        } else if (scenStart !== -1) {
          const endIdx = def.lastIndexOf('</Calculation:scenario>')
          if (endIdx !== -1) xml = `<?xml version="1.0" encoding="UTF-8"?>\n${def.slice(scenStart, endIdx + '</Calculation:scenario>'.length)}`
        }
      }

      // If DEFINITION does not expose raw XML (standard HDI behavior), synthesize a read-only view from SYS.VIEW_COLUMNS
      if (!xml) {
        const colStmt = await db.preparePromisified(`
          SELECT COLUMN_NAME, DATA_TYPE_NAME, LENGTH, SCALE
          FROM SYS.VIEW_COLUMNS
          WHERE SCHEMA_NAME = ? AND VIEW_NAME = ?
          ORDER BY POSITION
        `)
        const cols = await db.statementExecPromisified(colStmt, [schema, viewName])
        base.end()
        if (!cols || cols.length === 0) {
          return res.status(404).json({ error: `Calculation View ${schema}.${viewName} not found` })
        }
        const attrsXml = cols
          .filter((c) => !['DECIMAL', 'DOUBLE', 'REAL', 'INTEGER', 'BIGINT', 'SMALLINT'].includes(c.DATA_TYPE_NAME))
          .map((c, idx) => `    <attribute id="${c.COLUMN_NAME}" order="${idx + 1}" displayAttribute="false" attributeHierarchyActive="false"><descriptions defaultDescription="${c.COLUMN_NAME}"/><keyMapping columnObjectName="Projection_1" columnName="${c.COLUMN_NAME}"/></attribute>`)
          .join('\n')
        const measuresXml = cols
          .filter((c) => ['DECIMAL', 'DOUBLE', 'REAL', 'INTEGER', 'BIGINT', 'SMALLINT'].includes(c.DATA_TYPE_NAME))
          .map((c, idx) => `    <measure id="${c.COLUMN_NAME}" order="${idx + 100}" aggregationType="sum" measureType="simple"><descriptions defaultDescription="${c.COLUMN_NAME}"/><measureMapping columnObjectName="Projection_1" columnName="${c.COLUMN_NAME}"/></measure>`)
          .join('\n')
        const viewAttrsXml = cols.map((c) => `        <viewAttribute id="${c.COLUMN_NAME}"/>`).join('\n')
        const mappingsXml = cols.map((c) => `        <mapping xsi:type="Calculation:AttributeMapping" target="${c.COLUMN_NAME}" source="${c.COLUMN_NAME}"/>`).join('\n')

        xml = `<?xml version="1.0" encoding="UTF-8"?>
<Calculation:scenario xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:Calculation="http://www.sap.com/ndb/BiModelCalculation.ecore" id="${viewName}" applyPrivilegeType="NONE" dataCategory="${measuresXml ? 'CUBE' : 'DIMENSION'}" schemaVersion="3.0" outputViewType="${measuresXml ? 'Aggregation' : 'Projection'}">
  <descriptions defaultDescription="Runtime View (${schema}.${viewName})"/>
  <localVariables/>
  <variableMappings/>
  <dataSources>
    <DataSource id="${viewName}" schemaName="${schema}" type="CALCULATION_VIEW">
      <resourceUri>${viewName}</resourceUri>
    </DataSource>
  </dataSources>
  <calculationViews>
    <calculationView xsi:type="Calculation:ProjectionView" id="Projection_1">
      <viewAttributes>
${viewAttrsXml}
      </viewAttributes>
      <input node="${viewName}">
${mappingsXml}
      </input>
    </calculationView>
  </calculationViews>
  <logicalModel id="Projection_1">
    <attributes>
${attrsXml}
    </attributes>
    <calculatedAttributes/>
    <baseMeasures>
${measuresXml}
    </baseMeasures>
    <calculatedMeasures/>
    <restrictedMeasures/>
  </logicalModel>
  <layout>
    <shapes>
      <shape expanded="true" modelObjectName="Output" modelObjectNameSpace="MeasureGroup">
        <upperLeftCorner x="200" y="60"/>
      </shape>
      <shape expanded="true" modelObjectName="Projection_1" modelObjectNameSpace="CalculationView">
        <upperLeftCorner x="200" y="220"/>
      </shape>
    </shapes>
  </layout>
</Calculation:scenario>`
        return res.status(200).json({ xml, synthesized: true, schema, viewName })
      }

      base.end()
      res.status(200).json({ xml, synthesized: false, schema, viewName })
    } catch (error) {
      next(error)
    }
  })
}
