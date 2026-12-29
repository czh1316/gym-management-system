<script setup>
import { Bicycle } from '@element-plus/icons-vue'
defineProps({ compact: Boolean })
</script>

<template>
  <div class="club-brand" aria-label="跃动健身">
    <el-icon :size="32" color="var(--el-color-primary)"><Bicycle /></el-icon>
    <span v-if="!compact">跃动健身</span>
  </div>
</template>

<style scoped>
.club-brand { display:flex; align-items:center; gap:10px; white-space:nowrap; font-size:20px; font-weight:700; letter-spacing:1px; }
</style>
