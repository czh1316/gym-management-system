<script setup>
import AppIcon from './AppIcon.vue'

defineProps({
  label: { type: String, required: true },
  value: { type: [String, Number], default: '—' },
  prefix: String,
  suffix: String,
  icon: String,
  to: [String, Object],
})
</script>

<template>
  <el-card shadow="never" class="stat-card">
    <el-statistic :value="typeof value === 'number' ? value : undefined" :formatter="() => value"
      :prefix="prefix" :suffix="suffix">
      <template #title>
        <div class="stat-label">
          <AppIcon v-if="icon" :name="icon" />
          {{ label }}
          <AppIcon v-if="to" name="chevron-right" :size="14" class="stat-go" />
        </div>
      </template>
    </el-statistic>
    <router-link v-if="to" class="stat-link" :aria-label="'查看' + label" :to="to" />
  </el-card>
</template>

<style scoped>
.stat-card { height:100%; position:relative; }
.stat-card:has(.stat-link):hover { border-color:var(--el-color-primary-light-5); }
.stat-label { display:flex; align-items:center; gap:8px; font-size:14px; color:var(--el-text-color-regular); margin-bottom:6px; }
.stat-label .app-icon { color:var(--el-color-primary); }
.stat-label .stat-go { margin-left:auto; color:var(--el-text-color-secondary); }
.stat-card :deep(.el-statistic__content) { font-size:24px; font-weight:600; overflow-wrap:anywhere; }
.stat-card :deep(.el-statistic__suffix) { font-size:14px; color:var(--el-text-color-secondary); font-weight:400; }
.stat-link { position:absolute; inset:0; }
.stat-link:focus-visible { outline-offset:-3px; }
@container (max-width: 200px) {
  .stat-card :deep(.el-card__body) { padding:12px; }
  .stat-card :deep(.el-statistic__content) { font-size:20px; }
  .stat-label { gap:5px; }
  .stat-go { display:none; }
}
</style>
