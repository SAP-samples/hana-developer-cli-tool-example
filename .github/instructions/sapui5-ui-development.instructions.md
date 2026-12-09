---
description: "Legacy notice: SAPUI5 UI in app/resources/ has been replaced by the Vue 3 + UI5 Web Components SPA in app/vue/. Refer to vue-ui-development.instructions.md."
applyTo: "app/vue/**"
---

# UI Development Guidelines (Migrated to Vue 3)

The legacy SAPUI5 application formerly under `app/resources/` has been replaced by the **Vue 3.5 + `@ui5/webcomponents` 2.7** single-page application in `app/vue/`.

For all web UI and VS Code webview development, follow:
- **[`vue-ui-development.instructions.md`](./vue-ui-development.instructions.md)** — Vue 3 Composition API, `@ui5/webcomponents`, `useHanaApi()`, dual browser/VS Code adapter architecture, and Vitest testing.
- **[`vscode-extension.instructions.md`](./vscode-extension.instructions.md)** — VS Code custom editors and webview integration in `vscode-extension/`.
