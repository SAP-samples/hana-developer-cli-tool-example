<script setup lang="ts">
import { computed } from 'vue'
import type { CalcViewNode, CalcViewModel, AnonymizeConfig } from '../../../services/calcview/types'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/Option.js'

const props = defineProps<{
  node: CalcViewNode
  model: CalcViewModel
}>()

const emit = defineEmits<{
  'mutate': [description: string, fn: (draft: CalcViewModel) => void]
}>()

const ac = computed<AnonymizeConfig>(() => props.node.anonymizeConfig || {
  method: 'kAnonymity',
  k: 5
})

function updateAnon(updater: (cfg: AnonymizeConfig) => void) {
  emit('mutate', 'Update Anonymization settings', (draft) => {
    const n = draft.calculationViews.find(x => x.id === props.node.id)
    if (!n) return
    if (!n.anonymizeConfig) n.anonymizeConfig = { method: 'kAnonymity', k: 5 }
    updater(n.anonymizeConfig)
  })
}
</script>

<template>
  <div class="anon-tab">
    <div class="field">
      <label>Anonymization Method</label>
      <ui5-select @change="(e: any) => updateAnon(c => c.method = e.detail.selectedOption.value)">
        <ui5-option value="kAnonymity" :selected="ac.method === 'kAnonymity'">k-Anonymity</ui5-option>
        <ui5-option value="lDiversity" :selected="ac.method === 'lDiversity'">l-Diversity</ui5-option>
        <ui5-option value="differentialPrivacy" :selected="ac.method === 'differentialPrivacy'">Differential Privacy</ui5-option>
      </ui5-select>
    </div>

    <div class="field">
      <label>Sequence / Key Column (Required by HANA Anonymization)</label>
      <ui5-input
        :value="ac.sequenceColumn || ''"
        placeholder="e.g. ID"
        @change="(e: any) => updateAnon(c => c.sequenceColumn = e.target.value.trim() || undefined)"
      />
    </div>

    <template v-if="ac.method === 'kAnonymity' || ac.method === 'lDiversity'">
      <div class="field">
        <label>k (Minimum Equivalence Group Size)</label>
        <ui5-input
          type="Number"
          :value="String(ac.k ?? 5)"
          @change="(e: any) => updateAnon(c => c.k = Number(e.target.value) || 2)"
        />
      </div>
    </template>

    <template v-if="ac.method === 'lDiversity'">
      <div class="field">
        <label>l (Distinct Sensitive Values)</label>
        <ui5-input
          type="Number"
          :value="String(ac.l ?? 2)"
          @change="(e: any) => updateAnon(c => c.l = Number(e.target.value) || 2)"
        />
      </div>
      <div class="field">
        <label>Sensitive Column</label>
        <ui5-input
          :value="ac.sensitiveColumn || ''"
          placeholder="e.g. SALARY"
          @change="(e: any) => updateAnon(c => c.sensitiveColumn = e.target.value.trim() || undefined)"
        />
      </div>
    </template>

    <template v-if="ac.method === 'differentialPrivacy'">
      <div class="field">
        <label>Epsilon (&epsilon; Privacy Loss Budget)</label>
        <ui5-input
          type="Number"
          :value="String(ac.epsilon ?? 0.1)"
          @change="(e: any) => updateAnon(c => c.epsilon = Number(e.target.value) || 0.1)"
        />
      </div>
      <div class="field">
        <label>Sensitivity (Max Single-Record Impact)</label>
        <ui5-input
          type="Number"
          :value="String(ac.sensitivity ?? 1)"
          @change="(e: any) => updateAnon(c => c.sensitivity = Number(e.target.value) || 1)"
        />
      </div>
      <div class="field">
        <label>Noisy / Numeric Column</label>
        <ui5-input
          :value="ac.sensitiveColumn || ''"
          placeholder="e.g. SALARY"
          @change="(e: any) => updateAnon(c => c.sensitiveColumn = e.target.value.trim() || undefined)"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.anon-tab { padding: 12px; display: flex; flex-direction: column; gap: 10px; font-size: 11px; }
.field { display: flex; flex-direction: column; gap: 3px; }
.field label { font-size: 10px; font-weight: 600; color: var(--sapContent_LabelColor, #666); }
.field ui5-input, .field ui5-select { width: 100%; }
</style>
