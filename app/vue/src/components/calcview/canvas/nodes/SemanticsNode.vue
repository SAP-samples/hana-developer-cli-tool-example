<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core'
import type { DataSource } from '../../../../services/calcview/types'

defineProps<{
  id: string
  selected?: boolean
  data: {
    label: string
    viewId?: string
    dataCategory: string
    starJoin?: boolean
    sharedDimensionCount?: number
    attributeCount: number
    measureCount: number
    directDataSources?: DataSource[]
    validationSeverity?: 'error' | 'warning' | null
  }
}>()

const emit = defineEmits<{
  'add-datasource': [nodeId: string]
  'remove-datasource': [nodeId: string, dsId: string]
}>()
</script>

<template>
  <div class="semantics-node" :class="{ selected }">
    <Handle type="target" :position="Position.Bottom" />
    <div class="sem-header">
      <div class="node-icon">&#9672;</div>
      <div class="node-content">
        <div class="node-label">
          Semantics
          <span v-if="data.starJoin" class="star-badge" title="Cube with Star Join">&#9733; Star Join</span>
        </div>
        <div class="node-subtitle">
          {{ data.dataCategory }} &middot; {{ data.attributeCount }} attrs
          <template v-if="data.dataCategory !== 'DIMENSION'">&middot; {{ data.measureCount }} measures</template>
          <template v-if="data.sharedDimensionCount">&middot; {{ data.sharedDimensionCount }} dims</template>
        </div>
      </div>
      <span
        v-if="data.validationSeverity"
        class="severity-dot"
        :class="data.validationSeverity"
      />
      <button
        v-if="data.directDataSources"
        class="icon-btn"
        title="Add direct Data Source"
        @click.stop="emit('add-datasource', '__semantics__')"
      >+</button>
    </div>

    <div v-if="data.directDataSources && data.directDataSources.length > 0" class="direct-ds-list">
      <div v-for="ds in data.directDataSources" :key="ds.id" class="ds-pill">
        <span class="ds-name">{{ ds.objectName }}</span>
        <button class="ds-remove" @click.stop="emit('remove-datasource', '__semantics__', ds.id)">&times;</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.semantics-node {
  background: var(--sapTile_Background, #fff);
  border: 2px dashed var(--sapAccentColor6, #0854a0);
  border-radius: 10px;
  padding: 10px 16px;
  min-width: 205px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
  transition: box-shadow 0.15s;
}

.semantics-node.selected {
  box-shadow: 0 0 0 3px var(--sapContent_FocusColor, #0070f2), 0 4px 12px rgba(0, 0, 0, 0.16);
}

.sem-header {
  display: flex;
  align-items: center;
  gap: 8px;
}

.node-icon {
  color: var(--sapAccentColor6, #0854a0);
  font-size: 18px;
}

.node-content {
  display: flex;
  flex-direction: column;
  flex: 1;
}

.node-label {
  color: var(--sapAccentColor6, #0854a0);
  font-weight: 700;
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.star-badge {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--sapWarningBackground, #fff8d6);
  color: var(--sapCriticalTextColor, #b44f00);
}

.node-subtitle {
  color: var(--sapContent_LabelColor, #556b82);
  font-size: 10px;
  margin-top: 2px;
}

.severity-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.severity-dot.error {
  background: var(--sapNegativeColor, #bb0000);
}

.severity-dot.warning {
  background: var(--sapCriticalColor, #e76500);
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
}

.icon-btn:hover {
  background: var(--sapButton_Hover_Background, #eaecee);
}

.direct-ds-list {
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
  justify-content: space-between;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--sapButton_Lite_Background, #f5f6f7);
  font-size: 10px;
  font-family: monospace;
  color: var(--sapTextColor, #1d2d3e);
}

.ds-remove {
  border: none;
  background: transparent;
  cursor: pointer;
  color: var(--sapContent_LabelColor, #666);
}
</style>
