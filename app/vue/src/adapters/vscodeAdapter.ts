import type { EnvironmentAdapter } from './environment'
import { setTheme } from '@ui5/webcomponents-base/dist/config/Theme.js'

declare function acquireVsCodeApi(): {
  postMessage(msg: any): void
  getState(): any
  setState(state: any): void
}

export class VSCodeAdapter implements EnvironmentAdapter {
  private vscode = acquireVsCodeApi()
  private port: number = 0
  private theme: 'light' | 'dark' = 'light'
  private workspaceRoot: string = ''
  private lastFileMessage: any = null
  private messageHandlers: Array<(msg: any) => void> = []

  constructor() {
    this.port = (window as any).__HANA_CLI_PORT__ || 0
    this.workspaceRoot = (window as any).__HANA_CLI_WORKSPACE_ROOT__ || ''
    this.syncBodyTheme()

    const bodyObserver = new MutationObserver(() => this.syncBodyTheme())
    bodyObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] })

    window.addEventListener('message', (event) => {
      const msg = event.data
      if (!msg || typeof msg !== 'object') return
      if (msg.type === 'serverReady') this.port = msg.port
      if (msg.type === 'themeChanged') {
        this.theme = msg.theme
        setTheme(msg.theme === 'dark' ? 'sap_horizon_dark' : 'sap_horizon')
      }
      if (msg.type === 'fileContent') {
        if (msg.workspaceRoot) this.workspaceRoot = msg.workspaceRoot
        this.lastFileMessage = msg
      }
      for (const handler of [...this.messageHandlers]) handler(msg)
    })

    this.vscode.postMessage({ type: 'ready' })
  }

  private syncBodyTheme(): void {
    const cls = document.body.classList
    if (cls.contains('vscode-high-contrast')) {
      this.theme = 'dark'
      setTheme('sap_horizon_hcb')
    } else if (cls.contains('vscode-dark')) {
      this.theme = 'dark'
      setTheme('sap_horizon_dark')
    } else {
      this.theme = 'light'
      setTheme('sap_horizon')
    }
  }

  getApiBaseUrl(): string {
    return `http://127.0.0.1:${this.port}`
  }

  getWebSocketUrl(): string {
    return `ws://127.0.0.1:${this.port}/websockets`
  }

  notifyDirtyState(dirty: boolean): void {
    this.vscode.postMessage({ type: 'dirty', value: dirty })
  }

  requestSave(): void {
    this.vscode.postMessage({ type: 'requestSave' })
  }

  getTheme(): 'light' | 'dark' {
    return this.theme
  }

  getWorkspaceRoot(): string {
    return this.workspaceRoot
  }

  onMessage(handler: (msg: any) => void): () => void {
    this.messageHandlers.push(handler)
    // Replay cached initial fileContent if it arrived before the view component mounted
    if (this.lastFileMessage) {
      queueMicrotask(() => handler(this.lastFileMessage))
    }
    return () => {
      const idx = this.messageHandlers.indexOf(handler)
      if (idx >= 0) this.messageHandlers.splice(idx, 1)
    }
  }

  postMessage(msg: any): void {
    this.vscode.postMessage(msg)
  }

  isVSCode(): boolean {
    return true
  }
}
