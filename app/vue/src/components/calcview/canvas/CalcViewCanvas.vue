<script setup lang="ts">
import { ref } from 'vue'
import { VueFlow, useVueFlow } from '@vue-flow/core'
import { MiniMap } from '@vue-flow/minimap'
import { Controls } from '@vue-flow/controls'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'
import '@vue-flow/minimap/dist/style.css'
import '@vue-flow/controls/dist/style.css'

import SemanticsNode from './nodes/SemanticsNode.vue'
import ProjectionNode from './nodes/ProjectionNode.vue'
import GenericNode from './nodes/GenericNode.vue'
import JoinNode from './nodes/JoinNode.vue'
import DataFlowEdge from './edges/DataFlowEdge.vue'

import type { Node, Edge, NodeMouseEvent, Connection } from '@vue-flow/core'
import type { NodeType } from '../../../services/calcview/types'

const props = defineProps<{
  nodes: Node[]
  edges: Edge[]
}>()

const emit = defineEmits<{
  'node-click': [node: Node]
  'pane-click': []
  'connect': [connection: Connection]
  'edge-remove': [edge: Edge]
  'node-drag-stop': [nodeId: string, position: { x: number; y: number }]
  'drop-node': [type: NodeType, position: { x: number; y: number }]
  'add-datasource': [nodeId: string]
  'remove-datasource': [nodeId: string, dsId: string]
  'toggle-expand': [nodeId: string]
  'node-action': [action: 'propagate' | 'duplicate' | 'removeKeepFlow' | 'delete' | 'preview', nodeId: string]
}>()

const { screenToFlowCoordinate } = useVueFlow()

const contextMenu = ref<{ visible: boolean; x: number; y: number; nodeId: string }>({
  visible: false,
  x: 0,
  y: 0,
  nodeId: ''
})

function onNodeClick(event: NodeMouseEvent) {
  contextMenu.value.visible = false
  emit('node-click', event.node)
}

function onNodeContextMenu(event: NodeMouseEvent) {
  event.event.preventDefault()
  emit('node-click', event.node)
  const mouse = event.event as MouseEvent
  contextMenu.value = {
    visible: true,
    x: mouse.clientX,
    y: mouse.clientY,
    nodeId: event.node.id
  }
}

function closeContextMenu() {
  contextMenu.value.visible = false
}

function triggerMenuAction(action: 'addDs' | 'propagate' | 'duplicate' | 'removeKeepFlow' | 'delete' | 'preview') {
  const nid = contextMenu.value.nodeId
  contextMenu.value.visible = false
  if (!nid) return
  if (action === 'addDs') {
    emit('add-datasource', nid)
  } else {
    emit('node-action', action, nid)
  }
}

function onConnect(connection: Connection) {
  emit('connect', connection)
}

function onEdgeDoubleClick(event: any) {
  emit('edge-remove', event.edge)
}

function handleNodeDragStop(event: any) {
  if (event.node) {
    emit('node-drag-stop', event.node.id, {
      x: Math.round(event.node.position.x),
      y: Math.round(event.node.position.y)
    })
  }
}

function onDragOver(event: DragEvent) {
  if (event.dataTransfer?.types.includes('application/calcview-node-type')) {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }
}

function onDrop(event: DragEvent) {
  const rawType = event.dataTransfer?.getData('application/calcview-node-type') as NodeType | undefined
  if (!rawType) return
  event.preventDefault()
  const flowPos = screenToFlowCoordinate({ x: event.clientX, y: event.clientY })
  emit('drop-node', rawType, {
    x: Math.round(flowPos.x - 90),
    y: Math.round(flowPos.y - 25)
  })
}
</script>

<template>
  <div
    class="canvas-container"
    @dragover="onDragOver"
    @drop="onDrop"
    @click="closeContextMenu"
  >
    <VueFlow
      :nodes="props.nodes"
      :edges="props.edges"
      :default-viewport="{ zoom: 1, x: 0, y: 0 }"
      fit-view-on-init
      @node-click="onNodeClick"
      @node-context-menu="onNodeContextMenu"
      @pane-click="emit('pane-click')"
      @connect="onConnect"
      @edge-double-click="onEdgeDoubleClick"
      @node-drag-stop="handleNodeDragStop"
    >
      <template #node-semantics="nodeProps">
        <SemanticsNode
          v-bind="nodeProps"
          @add-datasource="(nid) => emit('add-datasource', nid)"
          @remove-datasource="(nid, dsid) => emit('remove-datasource', nid, dsid)"
        />
      </template>
      <template #node-projection="nodeProps">
        <ProjectionNode
          v-bind="nodeProps"
          @add-datasource="(nid) => emit('add-datasource', nid)"
          @remove-datasource="(nid, dsid) => emit('remove-datasource', nid, dsid)"
          @toggle-expand="(nid) => emit('toggle-expand', nid)"
        />
      </template>
      <template #node-join="nodeProps">
        <JoinNode
          v-bind="nodeProps"
          @add-datasource="(nid) => emit('add-datasource', nid)"
          @remove-datasource="(nid, dsid) => emit('remove-datasource', nid, dsid)"
          @toggle-expand="(nid) => emit('toggle-expand', nid)"
        />
      </template>
      <template #node-nonEquiJoin="nodeProps">
        <JoinNode
          v-bind="nodeProps"
          @add-datasource="(nid) => emit('add-datasource', nid)"
          @remove-datasource="(nid, dsid) => emit('remove-datasource', nid, dsid)"
          @toggle-expand="(nid) => emit('toggle-expand', nid)"
        />
      </template>
      <template
        v-for="customType in ['aggregation', 'union', 'minus', 'intersect', 'rank', 'windowFunction', 'tableFunction', 'hierarchyFunction', 'anonymize']"
        :key="customType"
        #[`node-${customType}`]="nodeProps"
      >
        <GenericNode
          v-bind="nodeProps"
          @add-datasource="(nid) => emit('add-datasource', nid)"
          @remove-datasource="(nid, dsid) => emit('remove-datasource', nid, dsid)"
          @toggle-expand="(nid) => emit('toggle-expand', nid)"
        />
      </template>
      <template #edge-dataFlow="edgeProps">
        <DataFlowEdge v-bind="edgeProps" />
      </template>
      <MiniMap />
      <Controls />
    </VueFlow>

    <div
      v-if="contextMenu.visible"
      class="node-context-menu"
      :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }"
      @click.stop
    >
      <template v-if="contextMenu.nodeId !== '__semantics__'">
        <button class="ctx-item" @click="triggerMenuAction('addDs')">+ Add Data Source...</button>
        <button class="ctx-item" @click="triggerMenuAction('propagate')">&#8593; Propagate Columns to Semantics</button>
        <button class="ctx-item" @click="triggerMenuAction('duplicate')">Duplicate Node</button>
        <button class="ctx-item" @click="triggerMenuAction('preview')">Data Preview</button>
        <div class="ctx-sep" />
        <button class="ctx-item" @click="triggerMenuAction('removeKeepFlow')">Remove (Keep Data Flow)</button>
        <button class="ctx-item danger" @click="triggerMenuAction('delete')">Delete Node</button>
      </template>
      <template v-else>
        <button class="ctx-item" @click="triggerMenuAction('propagate')">Sync Columns from Root Node</button>
        <button class="ctx-item" @click="triggerMenuAction('preview')">Data Preview</button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.canvas-container {
  width: 100%;
  height: 100%;
  position: relative;
  background: var(--sapBackgroundColor, #f5f6f7);
}

.node-context-menu {
  position: fixed;
  z-index: 9999;
  min-width: 210px;
  background: var(--sapGroup_ContentBackground, #fff);
  border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9);
  border-radius: 6px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
  padding: 4px 0;
  display: flex;
  flex-direction: column;
}

.ctx-item {
  border: none;
  background: transparent;
  text-align: left;
  padding: 7px 14px;
  font-size: 12px;
  color: var(--sapTextColor, #1d2d3e);
  cursor: pointer;
}

.ctx-item:hover {
  background: var(--sapList_Hover_Background, #e8f0fe);
}

.ctx-item.danger {
  color: var(--sapNegativeColor, #bb0000);
}

.ctx-sep {
  height: 1px;
  background: var(--sapList_BorderColor, #e5e5e5);
  margin: 4px 0;
}
</style>
