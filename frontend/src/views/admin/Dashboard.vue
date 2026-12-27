<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import EChart from '@/components/EChart.vue'
import EmptyState from '@/components/EmptyState.vue'
import { formatCurrency, formatDateTime, formatNumber, formatTime } from '@/utils/format'
import { CHART_COLORS, categoryAxis, chartGrid, chartLegend, rankBarOption, valueAxis } from './chartOptions'

const BOOKING_TYPE_LABEL = { CLASS: '团课', COACH: '私教' }

const router = useRouter()
const loading = ref(false)
const loadError = ref(false)
const data = ref(null)

const s = computed(() => data.value?.stats || {})
const revenueTrend = computed(() => data.value?.revenueTrend || [])
const attendanceTrend = computed(() => data.value?.attendanceTrend || [])
const popularClasses = computed(() => data.value?.popularClasses || [])
const popularEquipment = computed(() => data.value?.popularEquipment || [])
const cardSales = computed(() => data.value?.cardSales || [])
const recentBookings = computed(() => data.value?.recentBookings || [])
const upcomingClasses = computed(() => data.value?.upcomingClasses || [])
const pendingPayments = computed(() => data.value?.pendingPaymentList || [])

const expenseRatio = computed(() => {
  const income = Number(s.value.monthRevenue || 0)
  if (!income) return '—'
  return `${((Number(s.value.monthExpense || 0) / income) * 100).toFixed(1)}%`
})

async function load() {
  loading.value = true
  loadError.value = false
  try {
    data.value = await http.get('/api/admin/dashboard')
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

async function refresh() {
  await load()
  if (!loadError.value) ElMessage.success('数据已刷新')
}

function goPayment(row) {
  router.push({ path: '/admin/payments', query: { keyword: row.orderNo } })
}

onMounted(load)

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
      { name: '收入', type: 'bar', barMaxWidth: 22, data: rows.map((row) => row.income) },
      { name: '支出', type: 'bar', barMaxWidth: 22, data: rows.map((row) => row.expense) },
      { name: '利润', type: 'line', symbol: 'circle', symbolSize: 6, data: rows.map((row) => row.profit) },
    ],
  }
})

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
      { name: '打卡人次', type: 'bar', barMaxWidth: 24, data: rows.map((row) => row.checkins) },
      {
        name: '出勤率',
        type: 'line',
        yAxisIndex: 1,
        symbol: 'circle',
        symbolSize: 6,
        data: rows.map((row) => row.attendanceRate),
      },
    ],
  }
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
    <PageHeader title="运营总览" subtitle="健身房经营、出勤与会员卡销售概览">
      <template #actions>
        <el-button type="primary" :loading="loading" @click="refresh">刷新数据</el-button>
      </template>
    </PageHeader>

    <div v-loading="loading" class="page-body">
      <el-alert
        v-if="loadError"
        class="mb-16"
        type="error"
        :closable="false"
        show-icon
        title="运营数据加载失败，请检查网络后重试"
      >
        <el-button link type="primary" @click="load">重新加载</el-button>
      </el-alert>

      <template v-if="data">
        <el-row :gutter="16" class="mb-16">
          <el-col :span="4">
            <StatCard
              label="会员总数"
              :value="formatNumber(s.totalMembers)"
              suffix="人"
              :hint="`活跃 ${s.activeMembers} 人 · 本月新增 ${s.newMembersThisMonth} 人 · 生效卡 ${s.activeCards} 张`"
            />
          </el-col>
          <el-col :span="4">
            <StatCard
              label="本月收入"
              prefix="¥"
              :value="formatNumber(s.monthRevenue)"
              :trend="s.revenueGrowth ?? null"
              trend-label="较上月"
              :hint="`上月 ${formatCurrency(s.lastMonthRevenue)}`"
            />
          </el-col>
          <el-col :span="4">
            <StatCard
              label="本月支出"
              prefix="¥"
              :value="formatNumber(s.monthExpense)"
              :hint="`占本月收入 ${expenseRatio}`"
            />
          </el-col>
          <el-col :span="4">
            <StatCard
              label="本月利润"
              prefix="¥"
              :value="formatNumber(s.monthProfit)"
              hint="本月收入 − 本月支出"
            />
          </el-col>
          <el-col :span="4">
            <StatCard
              label="今日打卡"
              :value="formatNumber(s.todayCheckins)"
              suffix="次"
              :hint="`本月新增预约 ${s.monthBookings} 次`"
            />
          </el-col>
          <el-col :span="4">
            <StatCard
              label="待处理缴费"
              :value="formatNumber(s.pendingPayments)"
              suffix="笔"
              :hint="`待收金额 ${formatCurrency(s.pendingPaymentAmount)}`"
            />
          </el-col>
        </el-row>

        <el-row :gutter="16" class="mb-16">
          <el-col :span="14">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">收支趋势（近 6 个月）</span>
                  <span class="card-sub">单位：元</span>
                </div>
              </template>
              <EChart v-if="revenueTrend.length" :option="revenueOption" :height="300" />
              <EmptyState v-else title="暂无收支数据" />
            </el-card>
          </el-col>
          <el-col :span="10">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">近 7 日出勤</span>
                  <span class="card-sub">打卡人次 / 出勤率</span>
                </div>
              </template>
              <EChart v-if="attendanceTrend.length" :option="attendanceOption" :height="300" />
              <EmptyState v-else title="暂无出勤数据" />
            </el-card>
          </el-col>
        </el-row>

        <el-row :gutter="16" class="mb-16">
          <el-col :span="12">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">热门课程排行</span>
                  <span class="card-sub">按有效预约量</span>
                </div>
              </template>
              <el-table :data="popularClasses" border stripe size="small" empty-text="暂无课程数据">
                <el-table-column type="index" label="#" width="48" />
                <el-table-column prop="name" label="课程" min-width="110" show-overflow-tooltip />
                <el-table-column prop="category" label="分类" min-width="94" show-overflow-tooltip />
                <el-table-column prop="coachName" label="教练" width="78" />
                <el-table-column label="已约 / 容量" width="96">
                  <template #default="{ row }">{{ row.bookings }} / {{ row.capacity }}</template>
                </el-table-column>
                <el-table-column label="上座率" width="78">
                  <template #default="{ row }">{{ row.fillRate }}%</template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>
          <el-col :span="12">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">热门器械排行</span>
                  <span class="card-sub">正常 {{ s.equipmentNormal }} / 共 {{ s.equipmentTotal }} 台</span>
                </div>
              </template>
              <el-table :data="popularEquipment" border stripe size="small" empty-text="暂无器械使用数据">
                <el-table-column type="index" label="#" width="48" />
                <el-table-column prop="name" label="器械" min-width="110" show-overflow-tooltip />
                <el-table-column prop="category" label="分类" min-width="94" show-overflow-tooltip />
                <el-table-column prop="usageCount" label="使用次数" width="84" />
                <el-table-column prop="usageHours" label="使用时长（小时）" width="128" />
              </el-table>
            </el-card>
          </el-col>
        </el-row>

        <el-row :gutter="16" class="mb-16">
          <el-col :span="10">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">会员卡销售</span>
                  <span class="card-sub">累计售出数量</span>
                </div>
              </template>
              <EChart v-if="cardSales.length" :option="cardSalesOption" :height="280" />
              <EmptyState v-else title="暂无会员卡销售数据" />
            </el-card>
          </el-col>
          <el-col :span="14">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">即将开课</span>
                  <el-button link type="primary" @click="router.push('/admin/classes')">查看全部</el-button>
                </div>
              </template>
              <el-table :data="upcomingClasses" border stripe size="small" empty-text="暂无即将开课的课程">
                <el-table-column prop="name" label="课程" min-width="110" show-overflow-tooltip />
                <el-table-column prop="coachName" label="教练" width="76" />
                <el-table-column prop="venueName" label="场地" min-width="96" show-overflow-tooltip />
                <el-table-column label="上课时间" width="146">
                  <template #default="{ row }">
                    {{ formatDateTime(row.startTime) }} - {{ formatTime(row.endTime) }}
                  </template>
                </el-table-column>
                <el-table-column label="已约 / 容量" width="94">
                  <template #default="{ row }">{{ row.bookedCount }} / {{ row.capacity }}</template>
                </el-table-column>
                <el-table-column label="状态" width="78">
                  <template #default="{ row }"><StatusBadge :status="row.status" kind="class" /></template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>
        </el-row>

        <el-row :gutter="16">
          <el-col :span="14">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">最近预约</span>
                  <el-button link type="primary" @click="router.push('/admin/bookings')">查看全部</el-button>
                </div>
              </template>
              <el-table :data="recentBookings" border stripe size="small" empty-text="暂无预约记录">
                <el-table-column prop="bookingNo" label="预约号" min-width="160" show-overflow-tooltip />
                <el-table-column prop="memberName" label="会员" min-width="82" show-overflow-tooltip />
                <el-table-column prop="itemName" label="项目" min-width="110" show-overflow-tooltip />
                <el-table-column label="类型" width="76">
                  <template #default="{ row }">
                    <el-tag size="small" :type="row.type === 'CLASS' ? 'primary' : 'info'" disable-transitions>
                      {{ BOOKING_TYPE_LABEL[row.type] || row.type }}
                    </el-tag>
                  </template>
                </el-table-column>
                <el-table-column label="开始时间" width="104">
                  <template #default="{ row }">{{ formatDateTime(row.startTime) }}</template>
                </el-table-column>
                <el-table-column label="状态" width="78">
                  <template #default="{ row }"><StatusBadge :status="row.status" kind="booking" /></template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>
          <el-col :span="10">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">待处理缴费</span>
                  <el-button link type="primary" @click="router.push('/admin/payments')">查看全部</el-button>
                </div>
              </template>
              <el-table :data="pendingPayments" border stripe size="small" empty-text="暂无待处理缴费">
                <el-table-column prop="orderNo" label="订单号" min-width="128" show-overflow-tooltip />
                <el-table-column prop="memberName" label="会员" min-width="62" show-overflow-tooltip />
                <el-table-column prop="planName" label="套餐" min-width="82" show-overflow-tooltip />
                <el-table-column label="金额" width="80">
                  <template #default="{ row }">{{ formatCurrency(row.amount, 2) }}</template>
                </el-table-column>
                <el-table-column label="操作" width="58">
                  <template #default="{ row }">
                    <el-button link type="primary" size="small" @click="goPayment(row)">处理</el-button>
                  </template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>
        </el-row>
      </template>

      <EmptyState
        v-else-if="!loading && !loadError"
        title="暂无运营数据"
        description="暂无可展示的运营数据，请稍后重试"
      >
        <el-button type="primary" @click="load">刷新数据</el-button>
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
