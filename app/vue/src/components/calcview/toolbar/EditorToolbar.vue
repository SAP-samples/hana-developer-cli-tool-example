<script setup lang="ts">
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/SegmentedButton.js'
import '@ui5/webcomponents/dist/SegmentedButtonItem.js'

defineProps<{
  canUndo: boolean
  canRedo: boolean
  filePath?: string
  paletteVisible: boolean
  viewMode: 'graphical' | 'split' | 'xml'
  selectedNodeId: string | null
  errorCount: number
  warningCount: number
  isVSCode: boolean
}>()

const emit = defineEmits<{
  'undo': []
  'redo': []
  'auto-layout': []
  'expand-all': []
  'collapse-all': []
  'save': []
  'save-as': []
  'toggle-palette': []
  'change-view-mode': [mode: 'graphical' | 'split' | 'xml']
  'open-text-editor': []
  'toggle-validation': []
  'toggle-preview': []
  'propagate': []
  'duplicate-selected': []
  'delete-selected': []
}>()

function onModeSelect(e: any) {
  const item = e.detail?.selectedItems?.[0]
  const mode = item?.dataset?.mode as 'graphical' | 'split' | 'xml' | undefined
  if (mode) emit('change-view-mode', mode)
}
</script>

<template>
  <div class="editor-toolbar">
    <ui5-button
      design="Transparent"
      :icon="paletteVisible ? 'close-command-field' : 'open-command-field'"
      :tooltip="paletteVisible ? 'Hide Node Palette' : 'Show Node Palette'"
      @click="emit('toggle-palette')"
    />
    <div class="separator" />
    <ui5-button design="Transparent" icon="undo" :disabled="!canUndo" tooltip="Undo (Ctrl+Z)" @click="emit('undo')" />
    <ui5-button design="Transparent" icon="redo" :disabled="!canRedo" tooltip="Redo (Ctrl+Y)" @click="emit('redo')" />
    <div class="separator" />
    <ui5-button design="Transparent" icon="save" tooltip="Save (Ctrl+S)" @click="emit('save')" />
    <ui5-button design="Transparent" icon="save" tooltip="Save As..." @click="emit('save-as')">Save As</ui5-button>
    <div class="separator" />
    <ui5-button design="Transparent" icon="org-chart" tooltip="Auto Layout (ELK)" @click="emit('auto-layout')">Layout</ui5-button>
    <ui5-button design="Transparent" icon="expand-group" tooltip="Expand All Nodes" @click="emit('expand-all')" />
    <ui5-button design="Transparent" icon="collapse-group" tooltip="Collapse All Nodes" @click="emit('collapse-all')" />

    <template v-if="selectedNodeId && selectedNodeId !== '__semantics__'">
      <div class="separator" />
      <ui5-button design="Transparent" icon="journey-arrive" tooltip="Propagate Columns to Semantics" @click="emit('propagate')">Propagate</ui5-button>
      <ui5-button design="Transparent" icon="copy" tooltip="Duplicate Selected Node" @click="emit('duplicate-selected')" />
      <ui5-button design="Transparent" icon="delete" tooltip="Delete Selected Node (Del)" @click="emit('delete-selected')" />
    </template>

    <div class="spacer" />

    <ui5-button design="Transparent" icon="table-view" tooltip="Live HANA Data Preview" @click="emit('toggle-preview')">
      Data Preview
    </ui5-button>

    <button
      class="validation-btn"
      :class="{
        'has-errors': errorCount > 0,
        'has-warnings': errorCount === 0 && warningCount > 0,
        'is-valid': errorCount === 0 && warningCount === 0
      }"
      title="Toggle Model Validation Panel"
      @click="emit('toggle-validation')"
    >
      <template v-if="errorCount > 0">&#9888; {{ errorCount }} err<template v-if="warningCount > 0">, {{ warningCount }} warn</template></template>
      <template v-else-if="warningCount > 0">&#9888; {{ warningCount }} warn</template>
      <template v-else>&#10003; Valid</template>
    </button>

    <div class="separator" />

    <ui5-segmented-button @selection-change="onModeSelect">
      <ui5-segmented-button-item data-mode="graphical" :selected="viewMode === 'graphical'">Graphical</ui5-segmented-button-item>
      <ui5-segmented-button-item data-mode="split" :selected="viewMode === 'split'">Split</ui5-segmented-button-item>
      <ui5-segmented-button-item data-mode="xml" :selected="viewMode === 'xml'">XML</ui5-segmented-button-item>
    </ui5-segmented-button>

    <ui5-button
      v-if="isVSCode"
      design="Transparent"
      icon="source-code"
      tooltip="Open XML Text Editor Beside"
      @click="emit('open-text-editor')"
    />
  </div>
</template>

<style scoped>
.editor-toolbar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-bottom: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  background: var(--sapPageHeader_Background, #fff);
  flex-shrink: 0;
  flex-wrap: wrap;
}

.separator {
  width: 1px;
  height: 20px;
  background: var(--sapGroup_ContentBorderColor, #d9d9d9);
  margin: 0 3px;
}

.spacer {
  flex: 1;
}

.validation-btn {
  border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  border-radius: 12px;
  padding: 3px 10px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  background: var(--sapSuccessBackground, #e5f5ea);
  color: var(--sapPositiveTextColor, #188918);
}

.validation-btn.has-warnings {
  background: var(--sapWarningBackground, #fff8d6);
  color: var(--sapCriticalTextColor, #b44f00);
  border-color: var(--sapCriticalBorderColor, #e76500);
}

.validation-btn.has-errors {
  background: var(--sapErrorBackground, #ffeaf4);
  color: var(--sapNegativeTextColor, #bb0000);
  border-color: var(--sapErrorBorderColor, #e00);
}
</style>
