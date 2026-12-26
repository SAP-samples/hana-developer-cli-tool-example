<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { VueMonacoEditor } from '@guolao/vue-monaco-editor'
import { getAdapter } from '../../../adapters/environment'

const props = withDefaults(defineProps<{
  modelValue: string
  language?: string
  height?: string
  lineNumbers?: 'on' | 'off'
  readOnly?: boolean
  placeholder?: string
}>(), {
  language: 'sql',
  height: '120px',
  lineNumbers: 'off',
  readOnly: false,
  placeholder: ''
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const monacoMounted = ref(false)
const useFallback = ref(false)
const editorInstance = ref<any>(null)
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const isDark = ref(false)

let fallbackTimer: ReturnType<typeof setTimeout> | null = null
let unsubAdapter: (() => void) | null = null

function refreshTheme() {
  try {
    isDark.value = getAdapter().getTheme() === 'dark' || document.body.classList.contains('vscode-dark')
  } catch {
    isDark.value = false
  }
}

onMounted(() => {
  refreshTheme()
  try {
    unsubAdapter = getAdapter().onMessage((msg) => {
      if (msg?.type === 'themeChanged') refreshTheme()
    }) || null
  } catch {
    // ignore in unit test env
  }
  fallbackTimer = setTimeout(() => {
    if (!monacoMounted.value) {
      useFallback.value = true
    }
  }, 2200)
})

onUnmounted(() => {
  if (fallbackTimer) clearTimeout(fallbackTimer)
  unsubAdapter?.()
})

const monacoTheme = computed(() => (isDark.value ? 'vs-dark' : 'vs'))

const monacoOptions = computed(() => ({
  minimap: { enabled: false },
  lineNumbers: props.lineNumbers,
  fontSize: 12,
  scrollBeyondLastLine: false,
  wordWrap: 'on' as const,
  automaticLayout: true,
  readOnly: props.readOnly,
  tabSize: 2
}))

function handleMount(editor: any) {
  monacoMounted.value = true
  useFallback.value = false
  editorInstance.value = editor
  if (fallbackTimer) clearTimeout(fallbackTimer)
}

function handleChange(val: string | undefined) {
  emit('update:modelValue', val ?? '')
}

function handleTextareaInput(e: Event) {
  emit('update:modelValue', (e.target as HTMLTextAreaElement).value)
}

function insertText(snippet: string) {
  if (editorInstance.value && !useFallback.value) {
    const ed = editorInstance.value
    const pos = ed.getPosition()
    if (pos) {
      ed.executeEdits('calcview-chip', [{
        range: {
          startLineNumber: pos.lineNumber,
          startColumn: pos.column,
          endLineNumber: pos.lineNumber,
          endColumn: pos.column
        },
        text: snippet
      }])
      ed.focus()
      return
    }
  }
  if (textareaRef.value) {
    const el = textareaRef.value
    const start = el.selectionStart ?? props.modelValue.length
    const end = el.selectionEnd ?? props.modelValue.length
    const next = props.modelValue.slice(0, start) + snippet + props.modelValue.slice(end)
    emit('update:modelValue', next)
    queueMicrotask(() => {
      el.focus()
      el.setSelectionRange(start + snippet.length, start + snippet.length)
    })
    return
  }
  emit('update:modelValue', (props.modelValue ? `${props.modelValue} ` : '') + snippet)
}

defineExpose({ insertText })
</script>

<template>
  <div class="code-expr-editor" :style="{ height }">
    <textarea
      v-if="useFallback"
      ref="textareaRef"
      class="fallback-textarea"
      :value="modelValue"
      :readonly="readOnly"
      :placeholder="placeholder"
      spellcheck="false"
      @input="handleTextareaInput"
    />
    <VueMonacoEditor
      v-else
      :value="modelValue"
      :language="language"
      :theme="monacoTheme"
      :options="monacoOptions"
      :height="height"
      @mount="handleMount"
      @change="handleChange"
    />
  </div>
</template>

<style scoped>
.code-expr-editor {
  width: 100%;
  border: 1px solid var(--sapField_BorderColor, #89919a);
  border-radius: 4px;
  overflow: hidden;
  background: var(--sapField_Background, #fff);
}

.fallback-textarea {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  border: none;
  outline: none;
  resize: none;
  padding: 8px;
  font-family: 'Consolas', 'Courier New', monospace;
  font-size: 12px;
  line-height: 1.45;
  color: var(--sapField_TextColor, var(--sapTextColor, #1d2d3e));
  background: var(--sapField_Background, #fff);
}
</style>
