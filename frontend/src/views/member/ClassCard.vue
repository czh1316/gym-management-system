<script setup>
import { Calendar, Location, User } from '@element-plus/icons-vue'
import { formatDate, formatTimeRange, relativeDay } from '@/utils/format'
import ClassAvailability from './ClassAvailability.vue'

defineProps({ row: { type: Object, required: true } })

const covers = {
  力量塑形: '/training.png',
  瑜伽普拉提: '/images/yoga.png',
  有氧燃脂: '/images/run.png',
  体能训练: '/training.png',
  运动康复: '/images/pilates.png',
  格斗搏击: '/images/boxing.png',
}
</script>

<template>
  <el-card class="session" shadow="never">
    <template #header>
      <div class="cover">
        <img :src="row.name.includes('普拉提') ? '/images/pilates.png' : covers[row.category] || '/images/club.png'"
          loading="lazy" alt="" />
        <span>{{ row.category }}</span>
      </div>
      <div class="session-title">
        <el-text :id="'course-' + row.id" tag="h4">{{ row.name }}</el-text>
        <ClassAvailability :row="row" />
      </div>
    </template>
    <p>
      <el-icon><Calendar /></el-icon>
      {{ formatDate(row.startTime, 'MM-DD') }} {{ relativeDay(row.startTime) }}
      {{ formatTimeRange(row.startTime, row.endTime) }}
    </p>
    <p>
      <el-icon><User /></el-icon><span class="sr-only">教练</span>{{ row.coachName }}
      <el-icon><Location /></el-icon><span class="sr-only">场地</span>{{ row.venueName || '待定' }}
    </p>
    <div class="session-footer">
      <span>余位 {{ row.availableSeats }} 个</span>
      <div class="session-actions"><slot /></div>
    </div>
  </el-card>
</template>

<style scoped>
.session.el-card { display: flex; flex-direction: column; min-width: 0; border-radius: 12px; }
.session :deep(.el-card__header) { padding: 0; border: none; }
.session :deep(.el-card__body) { flex: 1; display: flex; flex-direction: column; padding: 0 16px 16px; }
.cover { position: relative; height: clamp(112px, 9vw, 168px); background: #193b38; }
.cover img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 25%; }
.cover span {
  position: absolute;
  bottom: 10px;
  left: 14px;
  font-size: 12px;
  padding: 4px 9px;
  border-radius: 6px;
  background: #0a1f21bd;
  color: #fff;
}
.session-title, .session-footer, .session-actions, p { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.session-title, .session-footer { justify-content: space-between; }
.session-title { margin: 14px 16px 9px; }
.session-title .el-text { font-size: 16px; color: var(--ink); margin: 0; overflow-wrap: anywhere; }
p { font-size: 13px; color: #526264; line-height: 1.5; margin: 0 0 6px; overflow-wrap: anywhere; }
p .el-icon { color: var(--green); font-size: 15px; }
p .el-icon ~ .el-icon { margin-left: 6px; }
.session-footer { margin-top: auto; padding-top: 10px; color: var(--muted); font-size: 13px; }
.session-actions :deep(.el-button) { margin: 0; padding-inline: 10px; border-radius: 7px; }
</style>
