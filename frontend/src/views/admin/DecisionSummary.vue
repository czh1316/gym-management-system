<script setup>
import { computed } from 'vue'
import { ArrowRight } from '@element-plus/icons-vue'

const props = defineProps({ report: { type: Object, required: true } })
const metrics = [
  ['实收收入', 'income'], ['经营支出', 'expense'], ['收支结余', 'profit'], ['新增会员', 'newMembers'],
  ['到店人数', 'uniqueAttendees'], ['打卡次数', 'checkins'], ['团课预约', 'classBookings'], ['私教预约', 'coachBookings'],
]
const number = value => value.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
const rows = computed(() => metrics.map(([label, key], index) => {
  const prefix = index < 3 ? '¥' : ''
  return {
    label,
    current: prefix + number(props.report.current[key]),
    previous: prefix + number(props.report.previous[key]),
  }
}))
</script>

<template>
  <div class="summary">
    <el-table :data="rows" border>
      <el-table-column prop="label" label="指标" width="90" />
      <el-table-column v-for="(title, key) in { current: '本期', previous: '上期' }" :key="key"
        :prop="key" align="right" min-width="99" show-overflow-tooltip>
        <template #header>
          <el-tooltip :content="report[key].start + ' 至 ' + report[key].end" placement="top" :trigger="['hover', 'focus']">
            <button type="button" class="period-title" :aria-label="title + '，查看日期范围'">{{ title }}</button>
          </el-tooltip>
        </template>
      </el-table-column>
    </el-table>
    <el-descriptions title="本期打卡次数" :column="7" direction="vertical">
      <el-descriptions-item v-for="day in report.weekdayCheckins" :key="day.weekday" :label="day.weekday" align="center">
        {{ day.count }}
      </el-descriptions-item>
    </el-descriptions>
    <router-link to="/admin/payments?status=PENDING">
      待收款 {{ report.pendingPayments }} 笔（¥{{ number(report.pendingAmount) }}）
      <el-icon><ArrowRight /></el-icon>
    </router-link>
    <router-link to="/admin/cards?status=EXPIRING">
      7 天内到期 {{ report.expiringCards }} 张卡
      <el-icon><ArrowRight /></el-icon>
    </router-link>
  </div>
</template>

<style scoped>
.summary { margin-top:16px; }
.summary :deep(.el-table .cell) { padding-inline:8px; }
.period-title { padding:0; border:0; background:none; color:inherit; font:inherit; cursor:help; }
.period-title:focus-visible { outline:2px solid var(--green); outline-offset:2px; }
.el-descriptions { margin:18px 0 10px; }
.el-descriptions :deep(.el-descriptions__title) { font-size:14px; font-weight:600; }
.el-descriptions :deep(.el-descriptions__header) { margin-bottom:8px; }
.el-descriptions :deep(.el-descriptions__cell) { padding:2px 0; }
a { padding:9px 0; display:flex; align-items:center; justify-content:space-between; color:var(--el-color-primary); }
a:hover { text-decoration:underline; }
</style>
