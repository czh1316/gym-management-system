<script setup>
defineProps({
  label: { type: String, default: '' },
  value: { type: [String, Number], default: '—' },
  prefix: { type: String, default: '' },
  suffix: { type: String, default: '' },
  hint: { type: String, default: '' },
  trend: { type: Number, default: null },
  trendLabel: { type: String, default: '' },
})
</script>

<template>
  <el-card shadow="never" class="stat-card">
    <div class="stat-label">{{ label }}</div>
    <div class="stat-value">
      <span v-if="prefix">{{ prefix }}</span>{{ value }}<span v-if="suffix" class="stat-suffix">{{ suffix }}</span>
    </div>
    <div v-if="hint || trend !== null || trendLabel" class="stat-foot">
      <span v-if="trend !== null" :class="trend >= 0 ? 'trend-up' : 'trend-down'">
        {{ trend >= 0 ? '+' : '' }}{{ Number(trend).toFixed(1) }}%
      </span>
      <span v-if="trendLabel">{{ trendLabel }}</span>
      <span v-if="hint">{{ hint }}</span>
    </div>
  </el-card>
</template>

<style scoped>
.stat-card {
  height: 100%;
}
.stat-label {
  font-size: 13px;
  color: #909399;
}
.stat-value {
  margin-top: 10px;
  font-size: 26px;
  font-weight: 600;
  line-height: 1.2;
  color: #303133;
}
.stat-suffix {
  margin-left: 4px;
  font-size: 13px;
  font-weight: 400;
  color: #909399;
}
.stat-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
  font-size: 12px;
  color: #909399;
}
.trend-up {
  color: #67c23a;
}
.trend-down {
  color: #f56c6c;
}
</style>
