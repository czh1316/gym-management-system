<script setup>
defineProps({
  name: { type: String, required: true },
  size: { type: Number, default: 20 },
})
</script>

<template>
  <svg class="app-icon" :width="size" :height="size" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <use :href="'/tabler.svg#' + name" />
  </svg>
</template>

<style scoped>
.app-icon { flex-shrink: 0; vertical-align: middle; }
</style>
