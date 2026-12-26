// Messages from extension to webview
export type ExtToWebviewMessage =
  | { type: 'serverReady'; port: number }
  | { type: 'themeChanged'; theme: 'light' | 'dark' }
  | { type: 'fileContent'; xml: string; filePath?: string; workspaceRoot?: string; isRevert?: boolean }
  | { type: 'applyUndo'; xml: string }
  | { type: 'applyRedo'; xml: string }
  | { type: 'saved'; filePath?: string }
  | { type: 'requestSave' }
  | { type: 'openArtifact'; kind: string; name: string; schema: string }
  | { type: 'navigate'; route: string }

// Messages from webview to extension
export type WebviewToExtMessage =
  | { type: 'dirty'; value: boolean }
  | { type: 'edit'; previousXml: string; xml: string; description?: string }
  | { type: 'save'; xml: string }
  | { type: 'requestSave'; xml?: string }
  | { type: 'requestSaveAs'; xml?: string }
  | { type: 'triggerUndo' }
  | { type: 'triggerRedo' }
  | { type: 'openTextEditor' }
  | { type: 'requestFileContent' }
  | { type: 'showMessage'; level: 'info' | 'warning' | 'error'; text: string }
  | { type: 'openFile'; path: string }
  | { type: 'ready' }
