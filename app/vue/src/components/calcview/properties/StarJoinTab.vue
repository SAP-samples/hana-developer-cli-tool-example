<script setup lang="ts">
import { ref, computed } from 'vue'
import type { CalcViewModel, SharedDimensionJoin } from '../../../services/calcview/types'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/Option.js'

const props = defineProps<{
  model: CalcViewModel
}>()

const emit = defineEmits<{
  'mutate': [description: string, fn: (draft: CalcViewModel) => void]
}>()

const dimUri = ref('')
const factCol = ref('')
const dimCol = ref('')
const joinType = ref<'referential' | 'leftOuter' | 'inner'>('referential')

const sharedDims = computed(() => props.model.logicalModel.sharedDimensions || [])
const factAttributes = computed(() => props.model.logicalModel.attributes.map(a => a.id))

function addStarDimension() {
  const uri = dimUri.value.trim()
  const fc = factCol.value.trim()
  const dc = dimCol.value.trim() || fc
  if (!uri || !fc) return
  emit('mutate', `Join Dimension ${uri}`, (draft) => {
    draft.starJoin = true
    if (!draft.logicalModel.sharedDimensions) draft.logicalModel.sharedDimensions = []
    draft.logicalModel.sharedDimensions.push({
      id: `star_${Date.now()}`,
      associatedObjectUri: uri,
      factColumns: [fc],
      dimensionColumns: [dc],
      joinType: joinType.value,
      cardinality: 'N..1'
    })
  })
  dimUri.value = ''
  factCol.value = ''
  dimCol.value = ''
}

function removeStarDimension(idx: number) {
  emit('mutate', 'Remove Star Join Dimension', (draft) => {
    draft.logicalModel.sharedDimensions?.splice(idx, 1)
  })
}
</script>

<template>
  <div class="star-join-tab">
    <div class="hdr">
      <span>Shared Dimension Views ({{ sharedDims.length }})</span>
    </div>

    <div v-for="(sd, idx) in sharedDims" :key="sd.id" class="dim-card">
      <div class="dim-top">
        <span class="dim-uri">{{ sd.associatedObjectUri }}</span>
        <span class="jt-badge">{{ sd.joinType }}</span>
        <button class="rm-btn" @click="removeStarDimension(idx)">&times;</button>
      </div>
      <div class="dim-map">
        Fact <code>{{ sd.factColumns.join(', ') }}</code> = Dim <code>{{ sd.dimensionColumns.join(', ') }}</code>
      </div>
    </div>

    <div v-if="sharedDims.length === 0" class="empty">
      Link DIMENSION Calculation Views to your CUBE fact output via Star Join.
    </div>

    <div class="add-box">
      <div class="box-title">+ Join Dimension Calculation View</div>
      <ui5-input
        :value="dimUri"
        placeholder="Dimension View ID (e.g. my.ns::DIM_PRODUCT)"
        @input="(e: any) => dimUri = e.target.value"
      />
      <div class="row-2">
        <ui5-select v-if="factAttributes.length > 0" @change="(e: any) => factCol = e.detail.selectedOption.value">
          <ui5-option value="">Fact key column...</ui5-option>
          <ui5-option v-for="col in factAttributes" :key="col" :value="col">{{ col }}</ui5-option>
        </ui5-select>
        <ui5-input v-else :value="factCol" placeholder="Fact key column..." @input="(e: any) => factCol = e.target.value" />

        <ui5-input
          :value="dimCol"
          placeholder="Dimension key (default same)"
          @input="(e: any) => dimCol = e.target.value"
        />
      </div>
      <div class="row-2">
        <ui5-select @change="(e: any) => joinType = e.detail.selectedOption.value">
          <ui5-option value="referential" selected>Referential</ui5-option>
          <ui5-option value="leftOuter">Left Outer</ui5-option>
          <ui5-option value="inner">Inner</ui5-option>
        </ui5-select>
        <ui5-button design="Emphasized" @click="addStarDimension">Link Dimension</ui5-button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.star-join-tab { padding: 12px; display: flex; flex-direction: column; gap: 10px; font-size: 11px; }
.hdr { font-weight: 600; }
.dim-card { border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); border-radius: 6px; padding: 8px; display: flex; flex-direction: column; gap: 4px; }
.dim-top { display: flex; align-items: center; gap: 6px; }
.dim-uri { font-weight: 600; font-family: monospace; flex: 1; overflow: hidden; text-overflow: ellipsis; }
.jt-badge { font-size: 9px; padding: 1px 5px; border-radius: 3px; background: var(--sapInformationBackground, #e5f0fa); }
.dim-map { font-size: 10px; color: var(--sapContent_LabelColor, #666); }
.empty { color: var(--sapContent_LabelColor, #666); text-align: center; padding: 8px; }
.add-box { border: 1px solid var(--sapGroup_ContentBorderColor, #d9d9d9); border-radius: 6px; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.box-title { font-size: 10px; font-weight: 700; text-transform: uppercase; color: var(--sapContent_LabelColor, #666); }
.add-box ui5-input { width: 100%; }
.row-2 { display: flex; gap: 6px; align-items: center; }
.row-2 ui5-input, .row-2 ui5-select { flex: 1; min-width: 80px; }
.rm-btn { border: none; background: transparent; cursor: pointer; }
</style>
