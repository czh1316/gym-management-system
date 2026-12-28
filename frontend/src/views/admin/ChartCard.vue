<script setup>
import { computed } from 'vue'
import EChart from '@/components/EChart.vue'
import EmptyState from '@/components/EmptyState.vue'

const props = defineProps({
  title: { type: String, required: true },
  subtitle: String,
  rows: { type: Array, default: () => [] },
  build: { type: Function, required: true },
  height: { type: Number, default: 300 },
})
const option = computed(() => props.build(props.rows))
</script>

<template>
  <el-card shadow="never" class="chart-card">
    <template #header>
      <div class="card-head">
        <span class="card-title">{{ title }}</span>
        <span class="card-sub">{{ subtitle }}</span>
      </div>
    </template>
    <EChart v-if="rows?.length" :option="option" :height="height" />
    <EmptyState v-else :title="'暂无' + title + '数据'" />
  </el-card>
</template>

<style scoped>
.chart-card {
  height: 100%;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.card-title {
  font-size: 14px;
  font-weight: 600;
  color: #303133;
}
.card-sub {
  font-size: 12px;
  color: #909399;
}
</style>
