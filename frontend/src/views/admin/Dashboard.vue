<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import EChart from '@/components/EChart.vue'
import AppIcon from '@/components/AppIcon.vue'
import { courseIcons } from '@/utils/constants'
import EmptyState from '@/components/EmptyState.vue'
import { formatCurrency, formatDateTime, formatNumber, formatTime } from '@/utils/format'
import { cashflowOption, weeklyOption, salesMixOption, CHART_COLORS } from './chartOptions'

const BOOKING_TYPE_LABEL = { CLASS: '团课', COACH: '私教' }

const router = useRouter()
const loading = ref(false)
const loadError = ref(false)
const data = ref(null)

const s = computed(() => data.value?.stats || {})
const popularClasses = computed(() => data.value?.popularClasses || [])
const popularEquipment = computed(() => data.value?.popularEquipment || [])
const recentBookings = computed(() => data.value?.recentBookings || [])
const upcomingClasses = computed(() => data.value?.upcomingClasses || [])
const pendingPayments = computed(() => data.value?.pendingPaymentList || [])

const chartModes = [
  { name: 'chart-line', title: '折线图', bars: false },
  { name: 'chart-bar', title: '柱状图', bars: true },
]
const bars = ref(false)
const rate = ref(false)
const attendance = computed(() => data.value?.attendanceTrend || [])
const visits = computed(() => attendance.value.reduce((sum, row) => sum + Number(row.checkins), 0))
const cashflow = computed(() => cashflowOption(data.value?.revenueTrend || [], bars.value))
const weekly = computed(() => weeklyOption(attendance.value, rate.value))
const salesMix = computed(() => salesMixOption(data.value?.cardSales || []))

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
</script>

<template>
  <div class="page">
    <PageHeader title="运营总览" subtitle="查看会员动态、场馆出勤和本月经营情况">
      <template #actions>
        <el-button @click="router.push('/admin/assistant')"><AppIcon name="trending-up" :size="18" />AI 经营决策</el-button>
        <el-button :loading="loading" @click="refresh">
          <AppIcon v-if="!loading" name="refresh" :size="17" />刷新数据
        </el-button>
        <el-button type="primary" @click="router.push({ path: '/admin/members', query: { action: 'new' } })">
          <AppIcon name="plus" :size="18" />新增会员
        </el-button>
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
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard label="会员总数" icon="users" to="/admin/members" :value="formatNumber(s.totalMembers)"
              suffix="人" :hint="`活跃 ${s.activeMembers} 人 · 本月新增 ${s.newMembersThisMonth} 人`" />
          </el-col>
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard label="今日打卡" icon="activity" to="/admin/checkins" :value="formatNumber(s.todayCheckins)"
              suffix="次" :hint="`本月新增预约 ${s.monthBookings} 次`" />
          </el-col>
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard label="本月收入" icon="wallet" to="/admin/finance" prefix="¥" :value="formatNumber(s.monthRevenue)"
              :trend="s.revenueGrowth ?? null" trend-label="较上月" :title="'上月收入 ' + formatCurrency(s.lastMonthRevenue, 2)" />
          </el-col>
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard label="待处理缴费" icon="receipt-2" :to="{ path:'/admin/payments', query: { status:'PENDING' } }"
              :value="formatNumber(s.pendingPayments)" suffix="笔" :hint="`待收 ${formatCurrency(s.pendingPaymentAmount, 2)}`" />
          </el-col>
        </el-row>

        <div class="summary-row mb-16">
          <el-card shadow="never" class="chart-card cashflow">
            <div class="card-head">
              <h3>收支趋势 <small>近 6 个月 · 元</small></h3>
              <div class="chart-switch" role="group" aria-label="收支图表类型">
                <button v-for="item in chartModes" :key="item.name" :aria-label="item.title"
                  :title="item.title" :aria-pressed="bars === item.bars" @click="bars = item.bars">
                  <AppIcon :name="item.name" :size="17" />
                </button>
              </div>
            </div>
            <EChart v-if="data.revenueTrend?.length" :option="cashflow" :height="204" />
            <EmptyState v-else title="暂无收支数据" />
            <div class="cash-summary">
              <span>本月支出 <b>{{ formatCurrency(s.monthExpense) }}</b></span>
              <span>本月利润 <b>{{ formatCurrency(s.monthProfit) }}</b></span>
              <span>支出占比 <b>{{ expenseRatio }}</b></span>
            </div>
          </el-card>
          <el-card shadow="never" class="chart-card attendance">
            <div class="card-head">
              <h3>近 7 日出勤</h3>
              <div class="chart-switch" role="group" aria-label="出勤统计指标">
                <button :aria-pressed="!rate" @click="rate = false">人次</button>
                <button :aria-pressed="rate" @click="rate = true">出勤率</button>
              </div>
            </div>
            <div class="week-total"><strong>{{ visits }}</strong> 人次 <span>7 日累计打卡</span></div>
            <EChart v-if="attendance.length" :option="weekly" :height="180" />
            <p v-else>暂无出勤数据</p>
          </el-card>
        </div>

        <div class="summary-row mb-16">
          <el-card shadow="never" class="classes-card">
            <div class="card-head">
              <h3>即将开课</h3>
              <el-button link type="primary" @click="router.push('/admin/classes')">查看全部<AppIcon name="chevron-right" :size="16" /></el-button>
            </div>
            <div v-if="upcomingClasses.length" class="course-list">
              <div v-for="row in upcomingClasses" :key="row.id" class="course-row">
                <span class="course-icon"><AppIcon :name="courseIcons[row.category] || 'barbell'" :size="22" /></span>
                <div class="course-info">
                  <strong>{{ row.name }}</strong>
                  <small>{{ row.coachName }} · {{ row.venueName }}</small>
                </div>
                <div class="class-time">
                  {{ formatDateTime(row.startTime) }}–{{ formatTime(row.endTime) }}
                  <small>{{ row.category }}</small>
                </div>
                <div class="capacity">
                  <span>已约 {{ row.bookedCount }} / {{ row.capacity }}</span>
                  <el-progress :show-text="false" :stroke-width="5" :percentage="Math.min(100, row.bookedCount / (row.capacity || 1) * 100)" />
                </div>
                <StatusBadge :status="row.status" kind="class" />
              </div>
            </div>
            <EmptyState v-else title="暂无即将开课的课程" />
          </el-card>
          <el-card shadow="never" class="chart-card sales-card">
            <div class="card-head">
              <h3>会员卡销售</h3>
              <el-button link type="primary" @click="router.push('/admin/cards')">有效卡 {{ s.activeCards }} 张<AppIcon name="chevron-right" :size="16" /></el-button>
            </div>
            <div v-if="data.cardSales?.length" class="sales-mix">
              <div class="donut"><EChart :option="salesMix" :height="190" /></div>
              <div class="sales-list">
                <div v-for="(row, index) in data.cardSales" :key="row.name" :title="'销售额 ' + formatCurrency(row.amount, 2)">
                  <i :style="{ background: CHART_COLORS[index % CHART_COLORS.length] }"></i>
                  <span>{{ row.name }}</span><strong>{{ row.value }} 张</strong>
                </div>
              </div>
            </div>
            <EmptyState v-else title="暂无会员卡销售数据" />
          </el-card>
        </div>

        <el-row :gutter="16" style="row-gap: 16px" class="mb-16">
          <el-col :xs="24" :sm="24" :lg="12">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">热门课程排行</span>
                  <span class="card-sub">各场次有效预约</span>
                </div>
              </template>
              <el-table :data="popularClasses" border stripe size="small" empty-text="暂无课程数据">
                <el-table-column type="index" label="#" width="48" />
                <el-table-column label="课程 / 开课时间" min-width="126" show-overflow-tooltip>
                  <template #default="{ row }">
                    {{ row.name }}
                    <div class="muted">{{ row.sessionTime }}</div>
                  </template>
                </el-table-column>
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
          <el-col :xs="24" :sm="24" :lg="12">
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
                <el-table-column prop="usageHours" label="打卡时长（小时）" width="128" />
              </el-table>
            </el-card>
          </el-col>
        </el-row>

        <el-row :gutter="16" style="row-gap: 16px">
          <el-col :xs="24" :sm="24" :lg="14">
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
          <el-col :xs="24" :sm="24" :lg="10">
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
.page-body { min-height:280px; }
.fill-card { height:100%; }
.summary-row { display:grid; gap:16px; grid-template-columns:minmax(0,1.56fr) minmax(0,1fr); }
.summary-row > * { min-width:0; }
.card-head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.card-head h3, .card-title { color:inherit; font-size:17px; font-weight:700; margin:0; }
.card-head h3 small, .card-sub { color:var(--muted); font-size:12px; font-weight:400; margin-left:6px; }
.chart-switch { display:inline-flex; gap:3px; padding:3px; background:#f1f5f4; border-radius:9px; }
.chart-switch button {
  background:none; border:0; color:#667671; height:28px; padding:0 9px; font:inherit; font-size:12px;
  border-radius:6px; cursor:pointer;
}
.chart-switch button[aria-pressed="true"] { background:white; color:var(--green); font-weight:650; box-shadow:0 1px 5px #122b2119; }
.chart-switch button:hover { color:var(--green); }
.cashflow :deep(.el-card__body) { padding-bottom:15px; }
.cash-summary { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; border-top:1px solid #ecf0ef; margin-top:15px; padding-top:14px; color:var(--muted); font-size:12px; }
.cash-summary b { font-size:14px; font-weight:650; color:var(--ink); margin-left:4px; }
.summary-row .attendance { background:var(--night); color:white; border-color:var(--night); }
.attendance .chart-switch { background:#2b3b38; }
.attendance button { color:#e0eae7; }
.attendance button:hover { color:var(--volt); }
.attendance button[aria-pressed="true"] { background:var(--volt); color:var(--ink); }
.week-total { display:flex; gap:6px; align-items:baseline; margin:13px 0; color:#e1eae7; font-size:13px; }
.week-total strong { color:var(--volt); font:700 32px/1.24 'Segoe UI',sans-serif; }
.week-total span { color:#b2c5bf; margin-left:6px; font-size:12px; }
.classes-card, .sales-card { container-type:inline-size; }
.classes-card .card-head, .sales-card .card-head { margin-bottom:10px; min-height:26px; }
.classes-card :deep(.el-card__body) { padding-bottom:8px; }
.course-list { max-height:280px; overflow:auto; scrollbar-width:thin; }
.course-row { display:grid; grid-template-columns:38px minmax(132px,1fr) minmax(122px,0.91fr) minmax(80px,.62fr) auto; gap:12px; align-items:center; font-size:13px; min-height:70px; padding:11px 0; border-top:1px solid #edf1f0; }
.course-row:first-child { border-top:0; }
.course-icon { height:38px; width:38px; display:grid; place-items:center; border-radius:11px; background:#e2f5ee; color:var(--green); }
.course-row:nth-child(3n+2) .course-icon { background:#fff2df; color:#a76518; }
.course-row:nth-child(3n) .course-icon { background:#f0eeff; color:#6558b1; }
.course-info strong { font-size:14px; }
.course-row small { display:block; font-size:12px; color:var(--muted); margin-top:4px; }
.capacity { padding-right:8px; font-size:12px; white-space:nowrap; }
.capacity .el-progress { margin-top:6px; }
.sales-mix { display:flex; flex-wrap:wrap; justify-content:space-around; gap:4px 18px; align-items:center; padding-top:8px; min-height:245px; }
.donut { width:46%; min-width:152px; }
.sales-list { flex:1; min-width:134px; max-height:240px; overflow:auto; }
.sales-list div { display:flex; align-items:center; gap:8px; font-size:13px; padding:9px 0; }
.sales-list i { width:9px; height:9px; border-radius:50%; flex:none; }
.sales-list strong { margin-left:auto; white-space:nowrap; }
@container (max-width: 551px) {
  .course-row { grid-template-columns:36px 1fr auto; gap:5px 10px; padding:12px 0; }
  .course-icon { grid-row:1 / span 2; width:34px; height:34px; }
  .capacity { grid-area:2/3; padding:0; }
  .class-time { grid-area:2/2; font-size:12px; color:var(--muted); }
  .class-time small { display:none; }
  .course-row :deep(.el-tag) { justify-self:end; }
}
@media(max-width:1080px) {
  .summary-row { grid-template-columns:minmax(0,1.35fr) minmax(0,1fr); }
}
@media(max-width:790px) {
  .summary-row { grid-template-columns:100%; }
  .cash-summary span { display:grid; gap:3px; }
  .cash-summary span b { margin:0; }
  .week-total { margin-block:8px 16px; }
  .card-head h3 { font-size:16px; }
  .chart-switch button { min-height:34px; min-width:38px; }
}
</style>
