import { ref, shallowRef, computed } from 'vue'

export interface Command {
  type: string
  description: string
  execute(): void
  undo(): void
}

export type UndoRedoHook = (event: {
  action: 'beforePush' | 'afterPush' | 'undo' | 'redo' | 'reset'
  command?: Command
}) => void

export function createUndoRedoStack() {
  const commands = shallowRef<Command[]>([])
  const pointer = ref(-1)
  const savedPointer = ref(-1)
  const hooks: UndoRedoHook[] = []

  const canUndo = computed(() => pointer.value >= 0)
  const canRedo = computed(() => pointer.value < commands.value.length - 1)
  const isDirty = computed(() => pointer.value !== savedPointer.value)

  function emitHook(event: Parameters<UndoRedoHook>[0]) {
    for (const h of hooks) h(event)
  }

  function onEvent(hook: UndoRedoHook): () => void {
    hooks.push(hook)
    return () => {
      const idx = hooks.indexOf(hook)
      if (idx >= 0) hooks.splice(idx, 1)
    }
  }

  function push(cmd: Command) {
    emitHook({ action: 'beforePush', command: cmd })
    const next = commands.value.slice(0, pointer.value + 1)
    next.push(cmd)
    commands.value = next
    pointer.value++
    cmd.execute()
    emitHook({ action: 'afterPush', command: cmd })
  }

  function undo() {
    if (!canUndo.value) return
    const cmd = commands.value[pointer.value]
    cmd.undo()
    pointer.value--
    emitHook({ action: 'undo', command: cmd })
  }

  function redo() {
    if (!canRedo.value) return
    pointer.value++
    const cmd = commands.value[pointer.value]
    cmd.execute()
    emitHook({ action: 'redo', command: cmd })
  }

  function markSaved() {
    savedPointer.value = pointer.value
  }

  function reset() {
    commands.value = []
    pointer.value = -1
    savedPointer.value = -1
    emitHook({ action: 'reset' })
  }

  return { commands, pointer, savedPointer, canUndo, canRedo, isDirty, push, undo, redo, markSaved, reset, onEvent }
}

export function useCalcViewUndoRedo() {
  return createUndoRedoStack()
}
