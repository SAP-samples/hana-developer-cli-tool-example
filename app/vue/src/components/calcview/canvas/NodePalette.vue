<script setup lang="ts">
import { NODE_TYPE_DEFINITIONS } from '../../../services/calcview/nodeTypes'
import type { NodeType } from '../../../services/calcview/types'

const emit = defineEmits<{
  'add-node': [type: NodeType]
}>()

const groups: Array<{ title: string; types: NodeType[] }> = [
  { title: 'Core', types: ['projection', 'aggregation', 'join', 'nonEquiJoin'] },
  { title: 'Set Operations', types: ['union', 'minus', 'intersect'] },
  { title: 'Analytical & Functions', types: ['rank', 'windowFunction', 'tableFunction', 'hierarchyFunction', 'anonymize'] }
]

function onDragStart(event: DragEvent, type: NodeType) {
  if (event.dataTransfer) {
    event.dataTransfer.setData('application/calcview-node-type', type)
    event.dataTransfer.effectAllowed = 'move'
  }
}
</script>

<template>
  <div class="node-palette">
    <div v-for="group in groups" :key="group.title" class="palette-group">
      <div class="palette-header">{{ group.title }}</div>
      <div class="palette-items">
        <div
          v-for="type in group.types"
          :key="type"
          class="palette-item"
          draggable="true"
          :title="NODE_TYPE_DEFINITIONS[type].description"
          @dragstart="onDragStart($event, type)"
          @click="emit('add-node', type)"
        >
          <span class="palette-icon" :style="{ color: `var(${NODE_TYPE_DEFINITIONS[type].themeVariable})` }">
            {{ NODE_TYPE_DEFINITIONS[type].icon }}
          </span>
          <span class="palette-label">{{ NODE_TYPE_DEFINITIONS[type].label }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.node-palette {
  height: 100%;
  background: var(--sapGroup_ContentBackground, #fff);
  border-right: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  padding: 10px 8px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.palette-header {
  color: var(--sapContent_LabelColor, #666);
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.8px;
  margin-bottom: 4px;
  padding: 0 6px;
}

.palette-items {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.palette-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 5px;
  cursor: grab;
  border: 1px solid transparent;
  font-size: 12px;
  transition: background 0.15s;
}

.palette-item:hover {
  background: var(--sapList_Hover_Background, #e5e5e5);
  border-color: var(--sapList_BorderColor, #e5e5e5);
}

.palette-item:active {
  cursor: grabbing;
}

.palette-icon {
  font-size: 15px;
  width: 18px;
  text-align: center;
  flex-shrink: 0;
}

.palette-label {
  color: var(--sapTextColor, #333);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
