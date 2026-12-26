<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core'
import type { DataSource } from '../../../../services/calcview/types'

const props = defineProps<{
  id: string
  selected?: boolean
  data: {
    label: string
    nodeType?: string
    typeDef: { icon: string; themeVariable: string; label: string; maxInputs: number }
    expanded?: boolean
    columnCount: number
    calcColumnCount?: number
    inputCount: number
    hasFilter?: boolean
    badge?: string
    dataSources?: DataSource[]
    validationSeverity?: 'error' | 'warning' | null
  }
}>()

const emit = defineEmits<{
  'add-datasource': [nodeId: string]
  'remove-datasource': [nodeId: string, dsId: string]
  'toggle-expand': [nodeId: string]
}>()

const isDualInput =
  props.data.nodeType === 'join' ||
  props.data.nodeType === 'nonEquiJoin' ||
  props.data.nodeType === 'minus' ||
  props.data.nodeType === 'intersect'

function dsIcon(type: DataSource['type']): string {
  if (type === 'calculationView') return '◈'
  if (type === 'tableFunction') return 'ƒ'
  if (type === 'view') return '▤'
  return '⊞'
}
</script>

<template>
  <div
    class="cv-node"
    :class="{
      selected,
      'has-error': data.validationSeverity === 'error',
      'has-warning': data.validationSeverity === 'warning'
    }"
    :style="{ borderColor: `var(${data.typeDef.themeVariable})` }"
  >
    <Handle type="source" :position="Position.Top" />

    <template v-if="isDualInput">
      <Handle id="left" type="target" :position="Position.Bottom" :style="{ left: '30%' }" />
      <Handle id="right" type="target" :position="Position.Bottom" :style="{ left: '70%' }" />
    </template>
    <Handle v-else-if="data.typeDef.maxInputs > 0" type="target" :position="Position.Bottom" />

    <div class="node-header">
      <span class="node-icon" :style="{ color: `var(${data.typeDef.themeVariable})` }">
        {{ data.typeDef.icon }}
      </span>
      <div class="node-title-group">
        <div class="node-label" :title="data.label">{{ data.label }}</div>
        <div class="node-subtitle">
          <span>{{ data.typeDef.label }}</span>
          <span>&middot; {{ data.columnCount }} cols</span>
          <span v-if="data.calcColumnCount" class="tag-pill">+{{ data.calcColumnCount }} fx</span>
          <span v-if="data.hasFilter" class="tag-pill filter-pill" title="Filter applied">⧩</span>
        </div>
      </div>
      <div class="node-header-btns">
        <span
          v-if="data.validationSeverity"
          class="severity-dot"
          :class="data.validationSeverity"
          :title="data.validationSeverity === 'error' ? 'Validation error on node' : 'Validation warning on node'"
        />
        <button
          class="icon-btn"
          title="Add Data Source to node"
          @click.stop="emit('add-datasource', id)"
        >+</button>
        <button
          v-if="data.dataSources && data.dataSources.length > 0"
          class="icon-btn"
          :title="data.expanded === false ? 'Expand node' : 'Collapse node'"
          @click.stop="emit('toggle-expand', id)"
        >{{ data.expanded === false ? '▸' : '▾' }}</button>
      </div>
    </div>

    <div v-if="data.badge" class="node-config-badge">
      {{ data.badge }}
    </div>

    <div
      v-if="data.expanded !== false && data.dataSources && data.dataSources.length > 0"
      class="node-datasources"
    >
      <div
        v-for="ds in data.dataSources"
        :key="ds.id"
        class="ds-pill"
        :title="ds.schemaName ? `${ds.schemaName}.${ds.objectName}` : ds.objectName"
      >
        <span class="ds-icon">{{ dsIcon(ds.type) }}</span>
        <span class="ds-name">{{ ds.objectName }}</span>
        <button
          class="ds-remove"
          title="Remove Data Source"
          @click.stop="emit('remove-datasource', id, ds.id)"
        >&times;</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cv-node {
  background: var(--sapTile_Background, #fff);
  border: 2px solid;
  border-radius: 8px;
  padding: 8px 12px;
  min-width: 185px;
  max-width: 260px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  transition: box-shadow 0.15s, transform 0.1s;
}

.cv-node.selected {
  box-shadow: 0 0 0 3px var(--sapContent_FocusColor, #0070f2), 0 4px 12px rgba(0, 0, 0, 0.16);
}

.node-header {
  display: flex;
  align-items: center;
  gap: 8px;
}

.node-icon {
  font-size: 16px;
  flex-shrink: 0;
}

.node-title-group {
  flex: 1;
  min-width: 0;
}

.node-label {
  color: var(--sapTextColor, #1d2d3e);
  font-weight: 600;
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-subtitle {
  color: var(--sapContent_LabelColor, #556b82);
  font-size: 10px;
  margin-top: 2px;
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.tag-pill {
  padding: 0 4px;
  border-radius: 3px;
  background: var(--sapInformationBackground, #e5f0fa);
  color: var(--sapInformativeTextColor, #0064d9);
  font-weight: 600;
  font-size: 9px;
}

.filter-pill {
  background: var(--sapWarningBackground, #fff8d6);
  color: var(--sapCriticalTextColor, #b44f00);
}

.node-header-btns {
  display: flex;
  align-items: center;
  gap: 2px;
}

.icon-btn {
  border: 1px solid transparent;
  background: transparent;
  color: var(--sapContent_LabelColor, #556b82);
  cursor: pointer;
  border-radius: 4px;
  width: 18px;
  height: 18px;
  font-size: 12px;
  line-height: 1;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.icon-btn:hover {
  background: var(--sapButton_Hover_Background, #eaecee);
  color: var(--sapTextColor, #1d2d3e);
}

.severity-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 2px;
}

.severity-dot.error {
  background: var(--sapNegativeColor, #bb0000);
}

.severity-dot.warning {
  background: var(--sapCriticalColor, #e76500);
}

.node-config-badge {
  margin-top: 5px;
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--sapList_HeaderBackground, #f2f4f5);
  color: var(--sapContent_LabelColor, #556b82);
  font-family: monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-datasources {
  margin-top: 6px;
  padding-top: 5px;
  border-top: 1px dashed var(--sapGroup_ContentBorderColor, #d9d9d9);
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.ds-pill {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--sapButton_Lite_Background, #f5f6f7);
  border: 1px solid var(--sapList_BorderColor, #e5e5e5);
  font-size: 10px;
  color: var(--sapTextColor, #1d2d3e);
}

.ds-icon {
  color: var(--sapBrandColor, #0070f2);
  font-weight: 700;
}

.ds-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: monospace;
}

.ds-remove {
  border: none;
  background: transparent;
  color: var(--sapContent_LabelColor, #666);
  cursor: pointer;
  padding: 0 2px;
  font-size: 12px;
  line-height: 1;
}

.ds-remove:hover {
  color: var(--sapNegativeColor, #bb0000);
}
</style>
