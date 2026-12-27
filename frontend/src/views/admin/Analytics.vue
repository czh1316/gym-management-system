<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import EChart from '@/components/EChart.vue'
import EmptyState from '@/components/EmptyState.vue'
import { formatCurrency, formatNumber } from '@/utils/format'
import { CHART_COLORS, categoryAxis, chartGrid, chartLegend, rankBarOption, valueAxis } from './chartOptions'

const DAY_OPTIONS = [7, 30, 90]

const days = ref(30)
const loading = ref(false)
const loadError = ref(false)
const data = ref(null)
let requestSeq = 0

const overview = computed(() => data.value?.overview || {})
const range = computed(() => data.value?.range || null)
const attendanceTrend = computed(() => data.value?.attendanceTrend || [])
const revenueTrend = computed(() => data.value?.revenueTrend || [])
const popularClasses = computed(() => data.value?.popularClasses || [])
const popularEquipment = computed(() => data.value?.popularEquipment || [])
const memberGrowth = computed(() => data.value?.memberGrowth || [])
const cardSales = computed(() => data.value?.cardSales || [])
const weekdayDistribution = computed(() => data.value?.weekdayDistribution || [])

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

async function load() {
  const seq = ++requestSeq
  loading.value = true
  loadError.value = false
  try {
    const res = await http.get('/api/admin/analytics', { params: { days: days.value } })
    if (seq !== requestSeq) return
    data.value = res
  } catch {
    if (seq === requestSeq) loadError.value = true
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

async function refresh() {
  await load()
  if (!loadError.value) ElMessage.success('数据已刷新')
}

onMounted(load)

const attendanceOption = computed(() => {
  const rows = attendanceTrend.value
  return {
    color: CHART_COLORS,
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { ...chartLegend, data: ['打卡人次', '出勤率'] },
    grid: chartGrid({ right: 28 }),
    xAxis: categoryAxis(rows.map((row) => row.label)),
    yAxis: [
      valueAxis({ name: '人次', minInterval: 1 }),
      valueAxis({
        name: '出勤率（%）',
        position: 'right',
        min: 0,
        max: 100,
        splitLine: { show: false },
        axisLabel: { color: '#606266', formatter: '{value}%' },
      }),
    ],
    series: [
      { name: '打卡人次', type: 'bar', barMaxWidth: 16, data: rows.map((row) => row.checkins) },
      {
        name: '出勤率',
        type: 'line',
        yAxisIndex: 1,
        symbol: 'circle',
        symbolSize: 5,
        data: rows.map((row) => row.attendanceRate),
      },
    ],
  }
})

const weekdayOption = computed(() => {
  const rows = weekdayDistribution.value
  return {
    color: [CHART_COLORS[0]],
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: chartGrid({ top: 28 }),
    xAxis: categoryAxis(rows.map((row) => row.weekday)),
    yAxis: valueAxis({ minInterval: 1 }),
    series: [
      {
        name: '打卡次数',
        type: 'bar',
        barMaxWidth: 26,
        data: rows.map((row) => row.count),
        label: { show: true, position: 'top', color: '#606266', fontSize: 12 },
      },
    ],
  }
})

const revenueOption = computed(() => {
  const rows = revenueTrend.value
  return {
    color: CHART_COLORS,
    tooltip: { trigger: 'axis', valueFormatter: (value) => formatCurrency(value) },
    legend: { ...chartLegend, data: ['收入', '支出', '利润'] },
    grid: chartGrid(),
    xAxis: categoryAxis(rows.map((row) => row.label)),
    yAxis: valueAxis(),
    series: [
      { name: '收入', type: 'bar', barMaxWidth: 18, data: rows.map((row) => row.income) },
      { name: '支出', type: 'bar', barMaxWidth: 18, data: rows.map((row) => row.expense) },
      { name: '利润', type: 'line', symbol: 'circle', symbolSize: 6, data: rows.map((row) => row.profit) },
    ],
  }
})

const growthOption = computed(() => {
  const rows = memberGrowth.value
  return {
    color: CHART_COLORS,
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { ...chartLegend, data: ['新增会员', '累计会员'] },
    grid: chartGrid(),
    xAxis: categoryAxis(rows.map((row) => row.label)),
    yAxis: valueAxis({ minInterval: 1 }),
    series: [
      { name: '新增会员', type: 'bar', barMaxWidth: 24, data: rows.map((row) => row.newMembers) },
      {
        name: '累计会员',
        type: 'line',
        symbol: 'circle',
        symbolSize: 6,
        data: rows.map((row) => row.totalMembers),
      },
    ],
  }
})

const classesOption = computed(() => {
  const rows = popularClasses.value
  return rankBarOption({
    names: rows.map((row) => row.name),
    values: rows.map((row) => row.bookings),
    name: '有效预约',
    tooltipFormatter: (params) => {
      const row = rows[params[0]?.dataIndex]
      if (!row) return ''
      return `${row.name}<br/>分类：${row.category}<br/>教练：${row.coachName}<br/>有效预约：${row.bookings} / 容量 ${row.capacity}<br/>上座率：${row.fillRate}%`
    },
  })
})

const equipmentOption = computed(() => {
  const rows = popularEquipment.value
  return rankBarOption({
    names: rows.map((row) => row.name),
    values: rows.map((row) => row.usageCount),
    name: '使用次数',
    tooltipFormatter: (params) => {
      const row = rows[params[0]?.dataIndex]
      if (!row) return ''
      return `${row.name}<br/>分类：${row.category}<br/>使用次数：${row.usageCount} 次<br/>使用时长：${row.usageHours} 小时`
    },
  })
})

const cardSalesOption = computed(() => {
  const rows = cardSales.value
  return rankBarOption({
    names: rows.map((row) => row.name),
    values: rows.map((row) => row.value),
    name: '售出数量',
    tooltipFormatter: (params) => {
      const row = rows[params[0]?.dataIndex]
      if (!row) return ''
      return `${row.name}<br/>售出数量：${row.value} 张<br/>销售额：${formatCurrency(row.amount)}`
    },
  })
})
</script>

<template>
  <div class="page">
    <PageHeader title="数据洞察" :subtitle="headerSubtitle">
      <template #actions>
        <el-radio-group v-model="days" @change="load">
          <el-radio-button v-for="d in DAY_OPTIONS" :key="d" :value="d">近 {{ d }} 天</el-radio-button>
        </el-radio-group>
        <el-button :loading="loading" @click="refresh">刷新</el-button>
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
        <el-button link type="primary" @click="load">重新加载</el-button>
      </el-alert>

      <template v-if="data">
        <el-row :gutter="16" class="mb-16">
          <el-col :span="6">
            <StatCard
              label="总会员数"
              :value="formatNumber(overview.totalMembers)"
              suffix="人"
              :hint="`活跃会员 ${overview.activeMembers} 人`"
            />
          </el-col>
          <el-col :span="6">
            <StatCard
              label="新增会员"
              :value="formatNumber(overview.newMembers)"
              suffix="人"
              hint="统计区间内新增会员"
            />
          </el-col>
          <el-col :span="6">
            <StatCard
              label="总打卡次数"
              :value="formatNumber(overview.totalCheckins)"
              suffix="次"
              :hint="`平均时长 ${overview.avgDuration} 分钟`"
            />
          </el-col>
          <el-col :span="6">
            <StatCard
              label="平均出勤率"
              :value="Number(overview.attendanceRate ?? 0).toFixed(1)"
              suffix="%"
              :hint="`去重打卡会员 ${overview.uniqueAttendees} 人`"
            />
          </el-col>
        </el-row>

        <el-row :gutter="16" class="mb-16">
          <el-col :span="6">
            <StatCard
              label="有效预约"
              :value="formatNumber(overview.totalBookings)"
              suffix="次"
              :hint="`团课 ${overview.classBookings} 次 · 私教 ${overview.coachBookings} 次`"
            />
          </el-col>
          <el-col :span="6">
            <StatCard
              label="区间收入"
              prefix="¥"
              :value="formatNumber(overview.income)"
              hint="区间内已支付订单金额"
            />
          </el-col>
          <el-col :span="6">
            <StatCard
              label="区间支出"
              prefix="¥"
              :value="formatNumber(overview.expense)"
              hint="区间内支出记录合计"
            />
          </el-col>
          <el-col :span="6">
            <StatCard
              label="区间利润"
              prefix="¥"
              :value="formatNumber(overview.profit)"
              :hint="`利润率 ${profitMargin}`"
            />
          </el-col>
        </el-row>

        <el-row :gutter="16" class="mb-16">
          <el-col :span="16">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">出勤趋势</span>
                  <span class="card-sub">打卡人次 / 出勤率</span>
                </div>
              </template>
              <EChart v-if="attendanceTrend.length" :option="attendanceOption" :height="320" />
              <EmptyState v-else title="暂无出勤数据" />
            </el-card>
          </el-col>
          <el-col :span="8">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">星期分布</span>
                  <span class="card-sub">打卡次数</span>
                </div>
              </template>
              <EChart v-if="weekdayDistribution.length" :option="weekdayOption" :height="320" />
              <EmptyState v-else title="暂无星期分布数据" />
            </el-card>
          </el-col>
        </el-row>

        <el-row :gutter="16" class="mb-16">
          <el-col :span="12">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">收支趋势</span>
                  <span class="card-sub">近 6 个月 · 单位：元</span>
                </div>
              </template>
              <EChart v-if="revenueTrend.length" :option="revenueOption" :height="300" />
              <EmptyState v-else title="暂无收支数据" />
            </el-card>
          </el-col>
          <el-col :span="12">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">会员增长</span>
                  <span class="card-sub">近 6 个月 · 新增 / 累计</span>
                </div>
              </template>
              <EChart v-if="memberGrowth.length" :option="growthOption" :height="300" />
              <EmptyState v-else title="暂无会员增长数据" />
            </el-card>
          </el-col>
        </el-row>

        <el-row :gutter="16">
          <el-col :span="8">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">热门课程</span>
                  <span class="card-sub">按有效预约量</span>
                </div>
              </template>
              <EChart v-if="popularClasses.length" :option="classesOption" :height="300" />
              <EmptyState v-else title="暂无课程数据" />
            </el-card>
          </el-col>
          <el-col :span="8">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">热门器械</span>
                  <span class="card-sub">按累计使用次数</span>
                </div>
              </template>
              <EChart v-if="popularEquipment.length" :option="equipmentOption" :height="300" />
              <EmptyState v-else title="暂无器械数据" />
            </el-card>
          </el-col>
          <el-col :span="8">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">卡种销售</span>
                  <span class="card-sub">按累计售出数量</span>
                </div>
              </template>
              <EChart v-if="cardSales.length" :option="cardSalesOption" :height="300" />
              <EmptyState v-else title="暂无卡种销售数据" />
            </el-card>
          </el-col>
        </el-row>
      </template>

      <EmptyState
        v-else-if="!loading && !loadError"
        title="暂无分析数据"
        description="暂无可展示的数据，请稍后重试"
      >
        <el-button type="primary" @click="load">重新加载</el-button>
      </EmptyState>
    </div>
  </div>
</template>

<style scoped>
.page-body {
  min-height: 280px;
}
.fill-card {
  height: 100%;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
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
