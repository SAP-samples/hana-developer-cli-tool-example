<script setup lang="ts">
import GenericNode from './GenericNode.vue'

defineProps<{
  id: string
  selected?: boolean
  data: any
}>()

const emit = defineEmits<{
  'add-datasource': [nodeId: string]
  'remove-datasource': [nodeId: string, dsId: string]
  'toggle-expand': [nodeId: string]
}>()
</script>

<template>
  <GenericNode
    :id="id"
    :selected="selected"
    :data="data"
    @add-datasource="(nid) => emit('add-datasource', nid)"
    @remove-datasource="(nid, dsid) => emit('remove-datasource', nid, dsid)"
    @toggle-expand="(nid) => emit('toggle-expand', nid)"
  />
</template>
