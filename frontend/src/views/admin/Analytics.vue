<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import ChartCard from './ChartCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import { formatNumber } from '@/utils/format'
import { attendanceOption, weekdayOption, revenueOption, growthOption, classesOption, equipmentOption, cardSalesOption } from './chartOptions'

const DAY_OPTIONS = [7, 30, 90]

const days = ref(30)
const loading = ref(false)
const loadError = ref(false)
const data = ref(null)
let requestSeq = 0

const overview = computed(() => data.value?.overview || {})
const range = computed(() => data.value?.range || null)

const headerSubtitle = computed(() =>
  range.value
    ? `统计区间：${range.value.startDate} 至 ${range.value.endDate}（近 ${range.value.days} 天）`
    : '按 7 / 30 / 90 天查看经营、出勤与会员数据',
)

const profitMargin = computed(() => {
  const income = Number(overview.value.income || 0)
  if (!income) return '—'
  return `${((Number(overview.value.profit || 0) / income) * 100).toFixed(1)}%`
})

async function load(force = false) {
  const seq = ++requestSeq
  loading.value = true
  loadError.value = false
  try {
    const res = await http.get('/api/admin/analytics', { params: { days: days.value, refresh: force || undefined } })
    if (seq !== requestSeq) return
    data.value = res
    if (force) ElMessage.success('数据已刷新')
  } catch {
    if (seq === requestSeq) {
      loadError.value = true
      data.value = null
    }
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader title="数据洞察" :subtitle="headerSubtitle">
      <template #actions>
        <el-radio-group v-model="days" @change="load()">
          <el-radio-button v-for="d in DAY_OPTIONS" :key="d" :value="d">近 {{ d }} 天</el-radio-button>
        </el-radio-group>
        <el-button :loading="loading" @click="load(true)">刷新</el-button>
        <el-button type="primary" @click="$router.push({ path: '/admin/assistant', query: { days } })">AI 分析本期</el-button>
      </template>
    </PageHeader>

    <div v-loading="loading" class="page-body">
      <el-alert
        v-if="loadError"
        class="mb-16"
        type="error"
        :closable="false"
        show-icon
        title="分析数据加载失败，请检查网络后重试"
      >
        <el-button link type="primary" @click="load()">重新加载</el-button>
      </el-alert>

      <template v-if="data">
        <el-row :gutter="16" style="row-gap: 16px" class="mb-16">
          <el-col :xs="12" :sm="12" :lg="6">
            <StatCard
              label="当前会员数" icon="users"
              :value="formatNumber(overview.totalMembers)"
              suffix="人"
              :hint="`活跃会员 ${overview.activeMembers} 人`"
            />
          </el-col>
          <el-col :xs="12" :sm="12" :lg="6">
            <StatCard
              label="新增会员" icon="user"
              :value="formatNumber(overview.newMembers)"
              suffix="人"
              hint="按入会日期统计"
            />
          </el-col>
          <el-col :xs="12" :sm="12" :lg="6">
            <StatCard
              label="打卡人次" icon="fingerprint"
              :value="formatNumber(overview.totalCheckins)"
              suffix="人次"
              :hint="`平均时长 ${overview.avgDuration} 分钟`"
            />
          </el-col>
          <el-col :xs="12" :sm="12" :lg="6">
            <StatCard
              label="区间出勤率" icon="activity"
              :value="Number(overview.attendanceRate ?? 0).toFixed(1)"
              suffix="%"
              :hint="`到店 ${overview.uniqueAttendees} 人 / 活跃 ${overview.activeMembers} 人`"
            />
          </el-col>
        </el-row>

        <el-row :gutter="16" style="row-gap: 16px" class="mb-16">
          <el-col :xs="12" :sm="12" :lg="6">
            <StatCard
              label="有效预约" icon="calendar-check"
              :value="formatNumber(overview.totalBookings)"
              suffix="次"
              :hint="`团课 ${overview.classBookings} 次 · 私教 ${overview.coachBookings} 次`"
            />
          </el-col>
          <el-col :xs="12" :sm="12" :lg="6">
            <StatCard
              label="区间收入" icon="wallet"
              prefix="¥"
              :value="formatNumber(overview.income)"
              hint="区间内已支付订单金额"
            />
          </el-col>
          <el-col :xs="12" :sm="12" :lg="6">
            <StatCard
              label="区间支出" icon="receipt-2"
              prefix="¥"
              :value="formatNumber(overview.expense)"
              hint="区间内支出记录合计"
            />
          </el-col>
          <el-col :xs="12" :sm="12" :lg="6">
            <StatCard
              label="区间利润" icon="trending-up"
              prefix="¥"
              :value="formatNumber(overview.profit)"
              :hint="`利润率 ${profitMargin}`"
            />
          </el-col>
        </el-row>

        <el-row :gutter="16" style="row-gap: 16px" class="mb-16">
          <el-col :xs="24" :sm="24" :lg="16">
            <ChartCard
              title="出勤趋势" subtitle="每日打卡人次与出勤率"
              :rows="data.attendanceTrend" :build="attendanceOption" :height="320"
            />
          </el-col>
          <el-col :xs="24" :sm="24" :lg="8">
            <ChartCard
              title="星期分布" :subtitle="`近 ${range.days} 天 · 打卡人次`"
              :rows="data.weekdayDistribution" :build="weekdayOption" :height="320"
            />
          </el-col>
        </el-row>

        <el-row :gutter="16" style="row-gap: 16px" class="mb-16">
          <el-col :xs="24" :sm="24" :lg="8">
            <ChartCard
              title="热门课程" :subtitle="`近 ${range.days} 天 · 有效预约人次`"
              :rows="data.popularClasses" :build="classesOption"
            />
          </el-col>
          <el-col :xs="24" :sm="24" :lg="8">
            <ChartCard
              title="热门器械" :subtitle="`近 ${range.days} 天 · 登记次数`"
              :rows="data.popularEquipment" :build="equipmentOption"
            />
          </el-col>
          <el-col :xs="24" :sm="24" :lg="8">
            <ChartCard
              title="卡种销售" :subtitle="`近 ${range.days} 天 · 售出张数，不含退款`"
              :rows="data.cardSales" :build="cardSalesOption"
            />
          </el-col>
        </el-row>

        <el-row :gutter="16" style="row-gap: 16px">
          <el-col :xs="24" :sm="24" :lg="12">
            <ChartCard
              title="收支趋势" subtitle="近 6 个月 · 元"
              :rows="data.revenueTrend" :build="revenueOption"
            />
          </el-col>
          <el-col :xs="24" :sm="24" :lg="12">
            <ChartCard
              title="会员增长" subtitle="近 6 个月 · 人"
              :rows="data.memberGrowth" :build="growthOption"
            />
          </el-col>
        </el-row>
      </template>

      <EmptyState
        v-else-if="!loading && !loadError"
        title="暂无分析数据"
        description="暂无可展示的数据，请稍后重试"
      >
        <el-button type="primary" @click="load()">重新加载</el-button>
      </EmptyState>
    </div>
  </div>
</template>

<style scoped>
.page-body {
  min-height: 280px;
}
</style>
