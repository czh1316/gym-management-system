<script setup>
// Based on TailAdmin Vue MetricCard. Keep the existing API for all three roles.
import AppIcon from './AppIcon.vue'

defineProps({
  label: { type: String, required: true },
  value: { type: [String, Number], default: '—' },
  prefix: { type: String, default: '' },
  suffix: { type: String, default: '' },
  hint: { type: String, default: '' },
  trend: { type: Number, default: null },
  trendLabel: { type: String, default: '' },
  icon: String,
  to: [String, Object],
})
</script>

<template>
  <el-card shadow="never" class="stat-card" :class="{ interactive: to }">
    <div class="stat-label">
      <span v-if="icon || $slots.icon" class="stat-icon"><slot name="icon"><AppIcon :name="icon" /></slot></span>
      {{ label }}
      <AppIcon v-if="to" class="stat-go" name="arrow-up-right" :size="17" />
    </div>
    <div class="stat-value">
      <span v-if="prefix" class="stat-prefix">{{ prefix }}</span>{{ value }}<span v-if="suffix" class="stat-suffix">{{ suffix }}</span>
    </div>
    <div v-if="hint || trend !== null || trendLabel" class="stat-foot">
      <slot name="badge">
        <span v-if="trend !== null" class="change" :class="{ down: trend < 0 }">
          <AppIcon :name="trend < 0 ? 'arrow-down-right' : 'arrow-up-right'" :size="14" />
          {{ Math.abs(trend).toFixed(1) }}%
        </span>
      </slot>
      <span v-if="trendLabel && trend !== null">{{ trendLabel }}</span>
      <span v-if="hint">{{ hint }}</span>
    </div>
    <router-link v-if="to" class="stat-link" :aria-label="'查看' + label" :to="to" />
  </el-card>
</template>

<style scoped>
.stat-card { height:100%; position:relative; --accent:#087660; --soft:#e1f5ed; }
.el-col:nth-child(4n+2) .stat-card { --accent:#5d58bf; --soft:#eeedff; }
.el-col:nth-child(4n+3) .stat-card { --accent:#a4580b; --soft:#fff0da; }
.el-col:nth-child(4n+4) .stat-card { --accent:#2463a6; --soft:#e6f1ff; }
.stat-label { display:flex; align-items:center; gap:9px; color:#465651; font-size:14px; font-weight:550; }
.stat-icon { height:34px; width:34px; background:var(--soft); color:var(--accent); display:grid; place-items:center; border-radius:10px; flex-shrink:0; }
.stat-value { margin-top:10px; font:700 30px/1.15 'Segoe UI',Arial,sans-serif; letter-spacing:-.8px; color:var(--ink); overflow-wrap:anywhere; }
.stat-suffix,.stat-prefix { font-family:var(--el-font-family); letter-spacing:0; }
.stat-prefix { font-size:.74em; margin-right:2px; }
.stat-suffix { margin-left:6px; font-size:13px; font-weight:500; color:var(--muted); }
.stat-foot { display:flex; align-items:center; flex-wrap:wrap; gap:6px; margin-top:9px; font-size:12px; line-height:1.6; color:var(--muted); }
.change { display:inline-flex; align-items:center; padding:1px 6px; color:#09734b; background:#e0f7ea; border-radius:6px; font-weight:650; }
.change.down { color:#ae3540; background:#ffedee; }
.stat-link { position:absolute; inset:0; border-radius:inherit; }
.stat-link:focus-visible { outline-offset:-3px; }
.stat-go { margin-left:auto; color:#82958f; }
.interactive:hover { border-color:#8fc2b5; }
.interactive:hover .stat-go { color:var(--green); }
@container (max-width: 224px) {
  .stat-card :deep(.el-card__body) { padding:15px; }
  .stat-label { gap:6px; font-size:13px; }
  .stat-value { font-size:25px; }
  .stat-icon { width:28px; height:28px; border-radius:8px; }
  .stat-icon svg { width:18px; }
}
@container (max-width: 180px) {
  .stat-card :deep(.el-card__body) { padding:12px; }
  .stat-go { display:none; }
  .stat-value { font-size:23px; }
  .stat-foot { gap:3px; }
}
</style>
