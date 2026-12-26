import * as vscode from 'vscode'
import * as path from 'path'
import * as fs from 'fs'
import { startServer, stopServer, scheduleShutdown, injectConnection } from './server/lifecycle.js'
import { registerToolsPanel } from './editors/toolsPanel.js'
import { CalcViewEditorProvider } from './editors/calcViewEditor.js'
import { ArtifactInspectorProvider } from './editors/artifactInspector.js'
import { resolveConnectionInDir, type HanaConnection, type ResolveResult } from './connection/resolver.js'
import { discoverConfigDirs } from './connection/discovery.js'
import { ConnectionManager } from './connection/manager.js'
import { createConnectionStatusBar, updateStatus } from './connection/statusBar.js'

let activeWebviewCount = 0
let currentConnection: HanaConnection | null = null
const outputChannel = vscode.window.createOutputChannel('hana-cli')

const SAFE_NAMESPACE = /^[A-Za-z0-9_.:-]+$/

function readNearestHdiNamespace(startDir: string): string {
  let current = path.resolve(startDir)
  for (let i = 0; i < 30; i++) {
    const candidate = path.join(current, '.hdinamespace')
    try {
      if (fs.existsSync(candidate)) {
        const obj = JSON.parse(fs.readFileSync(candidate, 'utf-8'))
        if (typeof obj.name === 'string' && obj.name.length > 0 && SAFE_NAMESPACE.test(obj.name)) {
          return obj.name
        }
        return ''
      }
    } catch {
      // ignore invalid .hdinamespace
    }
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
  }
  return ''
}

function buildNewCalcViewXml(opts: {
  scenarioId: string
  description: string
  dataCategory: 'CUBE' | 'DIMENSION' | 'DEFAULT'
  starJoin: boolean
  initialNode: string
}): string {
  const outputViewTypeAttr = opts.starJoin
    ? ''
    : opts.dataCategory === 'DIMENSION'
      ? ' outputViewType="Projection" dimensionType="STANDARD"'
      : ' outputViewType="Aggregation"'

  let calcViewsXml = ''
  let shapesXml = ''
  let rootAttr = ''

  if (opts.initialNode !== 'none') {
    const typeMap: Record<string, string> = {
      projection: 'Calculation:ProjectionView',
      aggregation: 'Calculation:AggregationView',
      join: 'Calculation:JoinView',
      union: 'Calculation:UnionView',
      rank: 'Calculation:RankView'
    }
    const xsiType = typeMap[opts.initialNode] || 'Calculation:ProjectionView'
    const nodeId = `${opts.initialNode.charAt(0).toUpperCase() + opts.initialNode.slice(1)}_1`
    const joinAttrs = opts.initialNode === 'join' ? ' cardinality="C1_1" joinType="inner"' : ''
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

  const starJoinXml = opts.starJoin ? '\n    <sharedDimensions/>' : ''
  const escapedDesc = opts.description.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

  return `<?xml version="1.0" encoding="UTF-8"?>
<Calculation:scenario xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:Calculation="http://www.sap.com/ndb/BiModelCalculation.ecore" id="${opts.scenarioId}" applyPrivilegeType="NONE" dataCategory="${opts.dataCategory}" schemaVersion="3.0"${outputViewTypeAttr} defaultClient="$$client$$" visibility="reportingEnabled" calculationScenarioType="TREE_BASED" enforceSqlExecution="false">
  <descriptions defaultDescription="${escapedDesc}"/>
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

export function activate(context: vscode.ExtensionContext) {
  try {
    context.subscriptions.push({
      dispose: () => stopServer()
    })

    const statusBar = createConnectionStatusBar()
    context.subscriptions.push(statusBar)

    const connManager = new ConnectionManager(context.secrets)

    const folders = vscode.workspace.workspaceFolders
    if (folders && folders.length > 0) {
      autoResolveConnection(folders[0]).then((result) => {
        if (result.status === 'connected') {
          currentConnection = result.connection
          injectConnection(result.connection)
        }
        updateStatus(statusBar, result)
      }).catch((err) => {
        outputChannel.appendLine(`Connection auto-resolve failed: ${err}`)
      })
    }

    context.subscriptions.push(
      vscode.commands.registerCommand('hana-cli.addConnection', async () => {
        const host = await vscode.window.showInputBox({
          prompt: 'HANA Host',
          placeHolder: 'e.g. my-hana.hanacloud.ondemand.com'
        })
        if (!host) return

        const portStr = await vscode.window.showInputBox({
          prompt: 'HANA Port',
          placeHolder: '443',
          value: '443'
        })
        if (!portStr) return

        const user = await vscode.window.showInputBox({
          prompt: 'Database User',
          placeHolder: 'e.g. DBADMIN'
        })
        if (!user) return

        const password = await vscode.window.showInputBox({
          prompt: 'Password',
          password: true
        })
        if (!password) return

        const schema = await vscode.window.showInputBox({
          prompt: 'Schema (optional)',
          placeHolder: 'Leave empty for default'
        }) ?? ''

        const conn: HanaConnection = {
          host,
          port: Number(portStr) || 443,
          user,
          password,
          useTLS: true,
          schema,
          source: 'secretStorage'
        }

        const name = `${user}@${host}:${portStr}`
        await connManager.save(name, conn)

        currentConnection = conn
        injectConnection(conn)
        updateStatus(statusBar, { status: 'connected', connection: conn })

        vscode.window.showInformationMessage(`Connected to HANA: ${name}`)
      })
    )

    context.subscriptions.push(
      vscode.commands.registerCommand('hana-cli.createCalcView', async (targetUri?: vscode.Uri) => {
        let defaultDir = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || ''
        if (targetUri) {
          try {
            const stat = await vscode.workspace.fs.stat(targetUri)
            defaultDir = (stat.type & vscode.FileType.Directory) ? targetUri.fsPath : path.dirname(targetUri.fsPath)
          } catch {
            defaultDir = path.dirname(targetUri.fsPath)
          }
        } else if (defaultDir) {
          const dbSrc = path.join(defaultDir, 'db', 'src')
          if (fs.existsSync(dbSrc)) defaultDir = dbSrc
        }

        const viewName = await vscode.window.showInputBox({
          title: 'Create SAP HANA Calculation View (1/4)',
          prompt: 'Calculation View Name',
          placeHolder: 'e.g. CV_SALES_ORDER',
          validateInput: (val) => {
            if (!val.trim()) return 'Name is required'
            if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(val.trim())) {
              return 'Use letters, digits, and underscores starting with a letter or underscore'
            }
            return null
          }
        })
        if (!viewName) return

        const categoryPick = await vscode.window.showQuickPick(
          [
            { label: 'CUBE', description: 'Measures + Dimensions (analytic queries & aggregation)', cat: 'CUBE' as const, star: false },
            { label: 'CUBE with Star Join', description: 'Fact table joined to shared Dimension Calculation Views', cat: 'CUBE' as const, star: true },
            { label: 'DIMENSION', description: 'Master data attributes & hierarchies (no measures)', cat: 'DIMENSION' as const, star: false },
            { label: 'SQL Access Only (DEFAULT)', description: 'General tabular calculation view without multidimensional reporting', cat: 'DEFAULT' as const, star: false }
          ],
          { title: 'Create SAP HANA Calculation View (2/4)', placeHolder: 'Select Data Category' }
        )
        if (!categoryPick) return

        const initialNodePick = await vscode.window.showQuickPick(
          [
            { label: 'Projection', description: 'Start with a Projection node', value: 'projection' },
            { label: 'Aggregation', description: 'Start with an Aggregation node', value: 'aggregation' },
            { label: 'Join', description: 'Start with a Join node', value: 'join' },
            { label: 'Union', description: 'Start with a Union node', value: 'union' },
            { label: 'Rank', description: 'Start with a Rank node', value: 'rank' },
            { label: 'Empty (Semantics only)', description: 'Add nodes from the palette manually', value: 'none' }
          ],
          { title: 'Create SAP HANA Calculation View (3/4)', placeHolder: 'Select Initial Node' }
        )
        if (!initialNodePick) return

        const folderInput = await vscode.window.showInputBox({
          title: 'Create SAP HANA Calculation View (4/4)',
          prompt: 'Target folder for the .hdbcalculationview file',
          value: defaultDir
        })
        if (!folderInput) return

        const cleanName = viewName.trim()
        const targetFile = path.join(folderInput, `${cleanName}.hdbcalculationview`)
        const ns = readNearestHdiNamespace(folderInput)
        const scenarioId = ns ? `${ns}::${cleanName}` : cleanName

        const xml = buildNewCalcViewXml({
          scenarioId,
          description: cleanName,
          dataCategory: categoryPick.cat,
          starJoin: categoryPick.star,
          initialNode: initialNodePick.value
        })

        const fileUri = vscode.Uri.file(targetFile)
        await vscode.workspace.fs.createDirectory(vscode.Uri.file(folderInput))
        await vscode.workspace.fs.writeFile(fileUri, Buffer.from(xml, 'utf-8'))
        await vscode.commands.executeCommand('vscode.openWith', fileUri, CalcViewEditorProvider.viewType)
      })
    )

    context.subscriptions.push(
      vscode.commands.registerCommand('hana-cli.openCalcViewXml', async (targetUri?: vscode.Uri) => {
        const uri = targetUri || vscode.window.activeTextEditor?.document.uri
        if (!uri) return
        await vscode.commands.executeCommand('vscode.openWith', uri, 'default', vscode.ViewColumn.Beside)
      })
    )

    registerToolsPanel(context)
    CalcViewEditorProvider.register(context)
    ArtifactInspectorProvider.registerAll(context)

    outputChannel.appendLine('hana-cli extension activated successfully')
  } catch (err) {
    outputChannel.appendLine(`Activation error: ${err}`)
    outputChannel.show(true)
    throw err
  }
}

export async function ensureServer(context: vscode.ExtensionContext): Promise<number> {
  return startServer(context, currentConnection ?? undefined)
}

async function autoResolveConnection(
  workspaceFolder: vscode.WorkspaceFolder
): Promise<ResolveResult> {
  const rootPath = workspaceFolder.uri.fsPath

  const override = vscode.workspace
    .getConfiguration('hana-cli')
    .get<string>('projectPath')
  if (override && override.trim()) {
    const dir = path.isAbsolute(override) ? override : path.join(rootPath, override)
    outputChannel.appendLine(`Using configured hana-cli.projectPath: ${dir}`)
    return resolveConnectionInDir(dir)
  }

  const candidates = discoverConfigDirs(rootPath)
  if (candidates.length === 0) {
    return resolveConnectionInDir(rootPath)
  }

  if (candidates.length === 1) {
    return resolveConnectionInDir(candidates[0].dir)
  }

  const picked = await vscode.window.showQuickPick(
    candidates.map((c) => {
      const rel = path.relative(rootPath, c.dir) || '.'
      return {
        label: rel,
        description: c.kinds.join(', '),
        detail: c.dir,
        dir: c.dir
      }
    }),
    {
      title: 'hana-cli: Select the project to connect',
      placeHolder: 'Multiple HANA connection configs found — pick one'
    }
  )

  if (!picked) {
    return resolveConnectionInDir(candidates[0].dir)
  }
  return resolveConnectionInDir(picked.dir)
}

export function trackWebviewOpen(): void {
  activeWebviewCount++
}

export function trackWebviewClose(): void {
  activeWebviewCount--
  if (activeWebviewCount <= 0) {
    activeWebviewCount = 0
    scheduleShutdown()
  }
}

export function deactivate() {
  return stopServer()
}
