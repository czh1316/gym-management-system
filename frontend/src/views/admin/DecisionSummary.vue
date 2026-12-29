<script setup>
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'

const props = defineProps({ report: { type: Object, required: true } })
const metrics = [
  ['实收收入', 'income'], ['经营支出', 'expense'], ['收支结余', 'profit'], ['新增会员', 'newMembers'],
  ['到店人数', 'uniqueAttendees'], ['打卡次数', 'checkins'], ['团课预约', 'classBookings'], ['私教预约', 'coachBookings'],
]
const peak = computed(() => Math.max(1, ...props.report.weekdayCheckins.map(day => day.count)))
const number = value => value.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
</script>

<template>
  <div class="summary">
    <div class="dates">{{ report.current.start }} 至 {{ report.current.end }} · 含今天</div>
    <table>
      <thead><tr><th>指标</th><th>本期</th><th>上期</th></tr></thead>
      <tbody>
        <tr v-for="([label, key], i) in metrics" :key="key">
          <td>{{ label }}</td>
          <td>{{ i < 3 ? '¥' : '' }}{{ number(report.current[key]) }}</td>
          <td>{{ i < 3 ? '¥' : '' }}{{ number(report.previous[key]) }}</td>
        </tr>
      </tbody>
    </table>
    <div class="dates">上期为 {{ report.previous.start }} 至 {{ report.previous.end }}</div>
    <h4>本期打卡分布</h4>
    <div class="bars">
      <div v-for="day in report.weekdayCheckins" :key="day.weekday">
        {{ day.count }}
        <i :class="{ peak: day.count === peak }" :style="{ height: day.count / peak * 40 + 'px' }"></i>
        {{ day.weekday }}
      </div>
    </div>
    <h4>当前待办</h4>
    <router-link to="/admin/payments?status=PENDING">待收款 {{ report.pendingPayments }} 笔 · ¥{{ number(report.pendingAmount) }} <AppIcon name="chevron-right" :size="16" /></router-link>
    <router-link to="/admin/cards?status=EXPIRING">7 天内到期 {{ report.expiringCards }} 张卡 <AppIcon name="chevron-right" :size="16" /></router-link>
  </div>
</template>

<style scoped>
.summary { font-size:13px; font-variant-numeric:tabular-nums; }
.dates { color:var(--muted); font-size:12px; margin-top:10px; }
table { border-collapse:collapse; width:100%; margin-top:12px; text-align:right; }
th,td { font-weight:400; padding:5px 0; color:var(--muted); }
th:first-child,td:first-child { text-align:left; }
td:nth-child(2) { font-weight:650; color:var(--ink); }
tr:nth-child(3) td { background:#eaf6ef; color:var(--green); }
h4 { margin:16px 0 9px; padding-top:14px; border-top:1px solid var(--rule); font-size:14px; }
.bars { display:flex; align-items:flex-end; justify-content:space-around; font-size:12px; color:var(--muted); text-align:center; }
i { display:block; width:17px; margin:4px auto; background:#9bd5ba; border-radius:4px 4px 0 0; }
i.peak { background:var(--green); }
a { padding:5px 0; display:flex; align-items:center; justify-content:space-between; color:var(--green); }
</style>
