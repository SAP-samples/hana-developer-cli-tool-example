---
description: "Use when creating or updating the Vue 3 web UI in app/vue/. Enforces Vue 3 Composition API (<script setup lang='ts'>), UI5 Web Components usage, dual-target environment adapter patterns (browser Express server + VS Code webviews), and Vitest unit testing."
applyTo: "app/vue/**"
---

# Vue 3 Web UI Development Guidelines (`app/vue/`)

The `hana-cli` web UI in `app/vue/` is a Vue 3.5 + TypeScript + Vite 8 single-page application styled with `@ui5/webcomponents` 2.7 (`sap_horizon` / `sap_horizon_dark` / `sap_horizon_hcb` themes).

It is **dual-targeted**:
1. **Browser Mode** (`hana-cli ui`, `hana-cli tablesUI`, etc.): Built via `npm run build:vue` (`vite.config.ts`) and served by Express (`routes/`).
2. **VS Code Webview Mode** (`vscode-extension/`): Built via `cd app/vue && npm run build:vscode` (`vite.config.vscode.ts` -> `vscode-extension/webview-dist/`) and embedded inside VS Code custom editors and panels.

## Directory Layout

```text
app/vue/src/
├── adapters/
│   ├── environment.ts        # EnvironmentAdapter interface + getAdapter()/setAdapter()
│   ├── browserAdapter.ts     # Relative URLs (''), window WebSocket, OS theme
│   └── vscodeAdapter.ts      # Injected local Express server URL, acquireVsCodeApi() messaging
├── components/               # Reusable UI components (SmartTable, VirtualTable, SqlEditor, PlanTree, etc.)
│   ├── analytics/            # ECharts dashboard & chart widgets
│   └── calcview/             # Vue Flow Calculation View graphical editor nodes/panels
├── composables/              # Shared stateful logic (useHanaApi, useSuggestions, useToast, etc.)
│   └── __tests__/            # Vitest unit tests
├── model/
│   └── navigation.ts         # Side navigation groups and route items
├── services/                 # Non-reactive services (sqlCompletionProvider, calcview XML parser/serializer)
├── views/                    # 36 route-level views (Tables.vue, InspectTable.vue, QuerySimple.vue, etc.)
├── App.vue                   # ShellBar + SideNavigation + router-view + global dialogs
├── router.ts                 # vue-router 5 route definitions
└── main.ts                   # App bootstrap and adapter initialization
```

## Critical Rules

### 1. Always Use `getAdapter().getApiBaseUrl()` or `useHanaApi()` for HTTP Requests
**Never use bare relative `fetch('/hana/...')` directly in components or composables.**
In VS Code webviews, the document origin is `vscode-webview://...`, so relative paths fail. Always route API calls through `useHanaApi()` (`execute`, `fetchDirect`) or prefix with `getAdapter().getApiBaseUrl()`:

```typescript
import { useHanaApi } from '../composables/useHanaApi'

const { execute, fetchDirect } = useHanaApi()
// Updates session prompts via PUT / then calls GET /hana/tables
const rows = await execute('tables', { schema: 'SYSTEM' })
```

### 2. Component & UI5 Web Components Conventions
- Use `<script setup lang="ts">` for all Vue components.
- Explicitly import every `@ui5/webcomponents` or `@ui5/webcomponents-fiori` element used in `<template>`:
  ```typescript
  import '@ui5/webcomponents/dist/Button.js'
  import '@ui5/webcomponents/dist/Input.js'
  ```
- Use Horizon CSS custom properties (`var(--sapBackgroundColor)`, `var(--sapTextColor)`, `var(--sapContent_LabelColor)`, etc.) so light, dark, and high-contrast themes work automatically.
- Use `toast` from `src/composables/useToast.ts` for user feedback and `extractErrorMessage` (built into `useHanaApi`) to surface backend error messages cleanly.

### 3. Adding a New View
1. Create `app/vue/src/views/<Feature>.vue` using `<script setup lang="ts">`.
2. Register the route in `app/vue/src/router.ts`.
3. Add the navigation entry in `app/vue/src/model/navigation.ts`.
4. Ensure the corresponding backend route exists in `routes/`.

## Commands & Verification

```bash
# Type-check and build for Express browser UI
npm run build:vue

# Run Vitest unit tests
npm test --prefix app/vue

# Build for VS Code extension webview
npm --prefix app/vue run build:vscode
```
