<template>
  <div class="relative">
    <div class="flex items-center gap-1.5 mb-1">
      <label class="block text-label-sm text-on-surface-variant">
        {{ label }}<span v-if="required" class="text-red-400"> *</span>
      </label>
      <button
        type="button"
        class="w-4 h-4 rounded-full border border-brand-border text-[10px] leading-none
               text-on-surface-variant hover:text-brand-accent hover:border-brand-accent/50
               flex items-center justify-center transition-colors"
        :aria-expanded="showHelp"
        :aria-label="`${label}说明`"
        @click.stop="showHelp = !showHelp"
      >?</button>
    </div>

    <div
      v-if="showHelp"
      class="absolute left-0 top-full z-20 mt-1 w-72 max-w-[calc(100vw-3rem)]
             rounded-lg border border-brand-border bg-surface-high p-3
             text-label-sm leading-relaxed text-on-surface-variant shadow-lg"
      role="tooltip"
      @click.stop
    >
      <div class="flex items-start gap-2">
        <span class="flex-1">{{ help }}</span>
        <button type="button" class="text-on-surface-variant/60 hover:text-on-surface" @click="showHelp = false">✕</button>
      </div>
    </div>

    <div v-if="presets.length" class="flex flex-wrap gap-1 mb-1.5">
      <button
        v-for="preset in presets"
        :key="preset"
        type="button"
        class="chip text-label-sm hover:bg-surface-high/50"
        @click="addPreset(preset)"
      >{{ preset }}</button>
      <span class="self-center text-[10px] text-on-surface-variant/50">可点选，也可直接手填</span>
    </div>

    <textarea
      v-if="rows > 0"
      :value="modelValue"
      :rows="rows"
      :maxlength="maxlength"
      :placeholder="placeholder"
      class="w-full resize-none rounded-lg px-3 py-2 text-body-md bg-brand-bg border border-brand-border
             text-on-surface placeholder-on-surface-variant focus:outline-none focus:border-brand-accent/50"
      @input="$emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    />
    <input
      v-else
      :value="modelValue"
      :maxlength="maxlength"
      :placeholder="placeholder"
      class="w-full rounded-lg px-3 py-2 text-body-md bg-brand-bg border border-brand-border
             text-on-surface placeholder-on-surface-variant focus:outline-none focus:border-brand-accent/50"
      @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
  </div>
</template>

<script setup lang="ts">
const props = withDefaults(defineProps<{
  modelValue: string
  label: string
  placeholder?: string
  help?: string
  presets?: string[]
  rows?: number
  maxlength?: number
  required?: boolean
}>(), {
  placeholder: '',
  help: '',
  presets: () => [],
  rows: 0,
  maxlength: undefined,
  required: false,
})

const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>()
const showHelp = ref(false)

function addPreset(preset: string) {
  if (props.modelValue.includes(preset)) return
  const current = props.modelValue.trim()
  emit('update:modelValue', current ? `${current}、${preset}` : preset)
}
</script>
