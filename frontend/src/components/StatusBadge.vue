<script setup>
import { computed } from 'vue'
import { STATUS_MAPS } from '@/utils/constants'

const props = defineProps({
  status: { type: String, default: '' },
  kind: { type: String, default: '' },
  label: { type: String, default: '' },
})

const TAG_TYPES = {
  green: 'success',
  orange: 'warning',
  red: 'danger',
  gray: 'info',
  blue: 'primary',
  purple: 'primary',
  lime: 'success',
  neutral: 'info',
}

const info = computed(() => {
  const map = STATUS_MAPS[props.kind] || {}
  const raw = map[props.status]
  if (raw && typeof raw === 'object') {
    return { label: props.label || raw.label, tag: TAG_TYPES[raw.tone] || 'info' }
  }
  return { label: props.label || props.status || '—', tag: 'info' }
})
</script>

<template>
  <el-tag :type="info.tag" size="small" disable-transitions>{{ info.label }}</el-tag>
</template>
