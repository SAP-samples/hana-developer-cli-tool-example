import * as vscode from 'vscode'
import { getWebviewContent, getWebviewOptions } from '../webview/htmlProvider.js'
import { ensureServer, trackWebviewOpen, trackWebviewClose } from '../extension.js'

/**
 * Custom document representing an .hdbcalculationview file.
 */
class CalcViewDocument implements vscode.CustomDocument {
  readonly uri: vscode.Uri
  private _content: string
  private _version = 0

  constructor(uri: vscode.Uri, content: string) {
    this.uri = uri
    this._content = content
  }

  get content(): string {
    return this._content
  }

  set content(value: string) {
    this._content = value
    this._version++
  }

  get version(): number {
    return this._version
  }

  dispose(): void {}
}

/**
 * CustomEditorProvider for .hdbcalculationview files.
 * Integrates the Vue-based Graphical Calculation View Editor with VS Code's
 * native undo/redo, dirty state, save, save-as, revert, and hot-exit backup lifecycle.
 */
export class CalcViewEditorProvider implements vscode.CustomEditorProvider<CalcViewDocument> {
  static readonly viewType = 'hana-cli.calcViewEditor'

  private readonly _context: vscode.ExtensionContext
  private readonly _webviews = new Map<string, vscode.WebviewPanel>()

  private readonly _onDidChangeCustomDocument = new vscode.EventEmitter<
    vscode.CustomDocumentEditEvent<CalcViewDocument>
  >()
  readonly onDidChangeCustomDocument = this._onDidChangeCustomDocument.event

  constructor(context: vscode.ExtensionContext) {
    this._context = context
  }

  /**
   * Register the custom editor provider with VS Code.
   */
  static register(context: vscode.ExtensionContext): void {
    const provider = new CalcViewEditorProvider(context)
    const registration = vscode.window.registerCustomEditorProvider(
      CalcViewEditorProvider.viewType,
      provider,
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false,
      }
    )
    context.subscriptions.push(registration)
  }

  // --- CustomEditorProvider implementation ---

  async openCustomDocument(
    uri: vscode.Uri,
    openContext: vscode.CustomDocumentOpenContext,
    _token: vscode.CancellationToken
  ): Promise<CalcViewDocument> {
    const readUri = openContext.backupId ? vscode.Uri.parse(openContext.backupId) : uri
    const fileData = await vscode.workspace.fs.readFile(readUri)
    const content = Buffer.from(fileData).toString('utf-8')
    return new CalcViewDocument(uri, content)
  }

  async resolveCustomEditor(
    document: CalcViewDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    const key = document.uri.toString()
    this._webviews.set(key, webviewPanel)
    trackWebviewOpen()

    webviewPanel.webview.options = {
      ...getWebviewOptions(this._context.extensionUri),
      enableScripts: true,
    }

    const port = await ensureServer(this._context)
    const wsFolder = vscode.workspace.getWorkspaceFolder(document.uri) || vscode.workspace.workspaceFolders?.[0]
    const workspaceRoot = wsFolder?.uri.fsPath || ''

    webviewPanel.webview.html = getWebviewContent(webviewPanel.webview, this._context.extensionUri, {
      route: '/calc-view-editor',
      port,
      chromeless: true,
      workspaceRoot,
    })

    const sendFileContent = (isRevert = false) => {
      webviewPanel.webview.postMessage({
        type: 'fileContent',
        xml: document.content,
        filePath: document.uri.fsPath,
        workspaceRoot,
        isRevert,
      })
    }

    const themeSub = vscode.window.onDidChangeActiveColorTheme((ct) => {
      const theme = ct.kind === vscode.ColorThemeKind.Light || ct.kind === vscode.ColorThemeKind.HighContrastLight
        ? 'light'
        : 'dark'
      webviewPanel.webview.postMessage({ type: 'themeChanged', theme })
    })

    webviewPanel.webview.onDidReceiveMessage(
      async (message: {
        type: string
        xml?: string
        previousXml?: string
        description?: string
        level?: 'info' | 'warning' | 'error'
        text?: string
        path?: string
      }) => {
        switch (message.type) {
          case 'ready':
            webviewPanel.webview.postMessage({ type: 'serverReady', port })
            sendFileContent(false)
            break

          case 'requestFileContent':
            sendFileContent(false)
            break

          case 'edit': {
            if (message.xml !== undefined && message.xml !== document.content) {
              const prevXml = message.previousXml ?? document.content
              const nextXml = message.xml
              document.content = nextXml

              this._onDidChangeCustomDocument.fire({
                document,
                label: message.description || 'Edit Calculation View',
                undo: async () => {
                  document.content = prevXml
                  const panel = this._webviews.get(key)
                  panel?.webview.postMessage({ type: 'applyUndo', xml: prevXml })
                },
                redo: async () => {
                  document.content = nextXml
                  const panel = this._webviews.get(key)
                  panel?.webview.postMessage({ type: 'applyRedo', xml: nextXml })
                },
              })
            }
            break
          }

          case 'save':
            if (message.xml !== undefined) {
              document.content = message.xml
            }
            break

          case 'requestSave':
            if (message.xml !== undefined) {
              document.content = message.xml
            }
            await vscode.commands.executeCommand('workbench.action.files.save')
            break

          case 'requestSaveAs':
            if (message.xml !== undefined) {
              document.content = message.xml
            }
            await vscode.commands.executeCommand('workbench.action.files.saveAs')
            break

          case 'triggerUndo':
            await vscode.commands.executeCommand('undo')
            break

          case 'triggerRedo':
            await vscode.commands.executeCommand('redo')
            break

          case 'openTextEditor':
            await vscode.commands.executeCommand('vscode.openWith', document.uri, 'default', vscode.ViewColumn.Beside)
            break

          case 'showMessage': {
            const text = message.text || ''
            if (message.level === 'error') vscode.window.showErrorMessage(text)
            else if (message.level === 'warning') vscode.window.showWarningMessage(text)
            else vscode.window.showInformationMessage(text)
            break
          }

          case 'openFile': {
            if (message.path) {
              const targetUri = vscode.Uri.file(message.path)
              if (message.path.endsWith('.hdbcalculationview')) {
                await vscode.commands.executeCommand('vscode.openWith', targetUri, CalcViewEditorProvider.viewType)
              } else {
                const doc = await vscode.workspace.openTextDocument(targetUri)
                await vscode.window.showTextDocument(doc)
              }
            }
            break
          }
        }
      },
      undefined,
      this._context.subscriptions
    )

    webviewPanel.onDidDispose(() => {
      themeSub.dispose()
      this._webviews.delete(key)
      trackWebviewClose()
    })
  }

  async saveCustomDocument(
    document: CalcViewDocument,
    _cancellation: vscode.CancellationToken
  ): Promise<void> {
    const data = Buffer.from(document.content, 'utf-8')
    await vscode.workspace.fs.writeFile(document.uri, data)
    const panel = this._webviews.get(document.uri.toString())
    panel?.webview.postMessage({ type: 'saved', filePath: document.uri.fsPath })
  }

  async saveCustomDocumentAs(
    document: CalcViewDocument,
    destination: vscode.Uri,
    _cancellation: vscode.CancellationToken
  ): Promise<void> {
    const data = Buffer.from(document.content, 'utf-8')
    await vscode.workspace.fs.writeFile(destination, data)
    const panel = this._webviews.get(document.uri.toString())
    panel?.webview.postMessage({ type: 'saved', filePath: destination.fsPath })
  }

  async revertCustomDocument(
    document: CalcViewDocument,
    _cancellation: vscode.CancellationToken
  ): Promise<void> {
    const fileData = await vscode.workspace.fs.readFile(document.uri)
    document.content = Buffer.from(fileData).toString('utf-8')

    const panel = this._webviews.get(document.uri.toString())
    if (panel) {
      const wsFolder = vscode.workspace.getWorkspaceFolder(document.uri) || vscode.workspace.workspaceFolders?.[0]
      panel.webview.postMessage({
        type: 'fileContent',
        xml: document.content,
        filePath: document.uri.fsPath,
        workspaceRoot: wsFolder?.uri.fsPath || '',
        isRevert: true,
      })
    }
  }

  async backupCustomDocument(
    document: CalcViewDocument,
    context: vscode.CustomDocumentBackupContext,
    _cancellation: vscode.CancellationToken
  ): Promise<vscode.CustomDocumentBackup> {
    const data = Buffer.from(document.content, 'utf-8')
    await vscode.workspace.fs.writeFile(context.destination, data)
    return {
      id: context.destination.toString(),
      delete: () => {
        vscode.workspace.fs.delete(context.destination).then(undefined, () => {})
      },
    }
  }
}
