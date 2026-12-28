<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts'

const props = defineProps({
  option: { type: Object, default: () => ({}) },
  height: { type: [Number, String], default: 300 },
})

const el = ref(null)
let chart = null
let observer = null

function render() {
  if (chart) chart.setOption({
    animationDuration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450,
    textStyle: { fontFamily: '"Segoe UI", "Microsoft YaHei", sans-serif' },
    ...props.option,
  }, true)
}

onMounted(async () => {
  await nextTick()
  if (!el.value) return
  chart = echarts.init(el.value)
  render()
  observer = new ResizeObserver(() => chart?.resize())
  observer.observe(el.value)
})

watch(() => props.option, () => render(), { deep: true })

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  chart?.dispose()
  chart = null
})
</script>

<template>
  <div
    ref="el"
    :style="{ width: '100%', height: typeof height === 'number' ? `${height}px` : height }"
  ></div>
</template>
