<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Plus, Refresh } from '@element-plus/icons-vue'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import EmptyState from '@/components/EmptyState.vue'
import { formatCurrency, formatDateTime, formatNumber, formatTime, percent } from '@/utils/format'
import ReportTable from './ReportTable.vue'

const pendingPayments = { path: '/admin/payments', query: { status: 'PENDING' } }
const activityOptions = [
  { label: '即将开课', value: 'upcomingClasses', to: '/admin/classes' },
  { label: '最近预约', value: 'recentBookings', to: '/admin/bookings' },
  { label: '待收款', value: 'pendingPaymentList', to: pendingPayments },
]
const rankingOptions = [
  { label: '热门课程', value: 'popularClasses', to: '/admin/classes' },
  { label: '热门器械', value: 'popularEquipment', to: '/admin/equipment' },
  { label: '会员卡销售', value: 'cardSales', to: '/admin/cards' },
]

const router = useRouter()
const loading = ref(false)
const loadError = ref(false)
const data = ref(null)
const activity = ref('upcomingClasses')
const ranking = ref('popularClasses')
const selectedActivity = computed(() => activityOptions.find(item => item.value === activity.value))
const selectedRanking = computed(() => rankingOptions.find(item => item.value === ranking.value))
const s = computed(() => data.value?.stats || {})

const attendanceMetric = ref('人次')
const attendance = computed(() => data.value?.attendanceTrend || [])
const visits = computed(() => attendance.value.reduce((sum, row) => sum + Number(row.checkins), 0))
const peakVisits = computed(() => Math.max(1, ...attendance.value.map(row => row.checkins)))
const cardsSold = computed(() => data.value?.cardSales?.reduce((sum, row) => sum + Number(row.value), 0) ?? 0)

function visitShare(row) {
  if (attendanceMetric.value === '出勤率') return Math.min(100, row.attendanceRate)
  return row.checkins / peakVisits.value * 100
}

const expenseRatio = computed(() => {
  const income = Number(s.value.monthRevenue || 0)
  return income ? percent(s.value.monthExpense / income * 100, 1) : '—'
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
    <PageHeader>
      <template #actions>
        <el-button type="primary" :icon="Plus" @click="router.push({ path: '/admin/members', query: { action: 'new' } })">
          新增会员
        </el-button>
        <el-button @click="router.push('/admin/assistant')">AI 经营决策</el-button>
        <el-button :icon="Refresh" :loading="loading" @click="refresh">刷新</el-button>
      </template>
    </PageHeader>

    <div v-loading="loading" class="page-body">
      <el-alert v-if="loadError" class="mb-16" type="error" :closable="false" show-icon title="运营数据加载失败">
        <el-button link type="primary" @click="load">重新加载</el-button>
      </el-alert>

      <template v-if="data">
        <el-row :gutter="16" class="mb-16">
          <el-col :span="12" :md="6">
            <StatCard label="会员总数" icon="users" to="/admin/members" :value="formatNumber(s.totalMembers)"
              suffix="人" :title="`活跃 ${s.activeMembers} 人，本月新增 ${s.newMembersThisMonth} 人`" />
          </el-col>
          <el-col :span="12" :md="6">
            <StatCard label="今日打卡" icon="activity" to="/admin/checkins" :value="formatNumber(s.todayCheckins)"
              suffix="次" :title="`本月新增预约 ${s.monthBookings} 次`" />
          </el-col>
          <el-col :span="12" :md="6">
            <StatCard label="本月收入" icon="wallet" to="/admin/finance" prefix="¥" :value="formatNumber(s.monthRevenue)"
              :title="`上月收入 ${formatCurrency(s.lastMonthRevenue, 2)}，环比 ${percent(s.revenueGrowth, 1)}`" />
          </el-col>
          <el-col :span="12" :md="6">
            <StatCard label="待收款" icon="receipt-2" :to="pendingPayments"
              :value="formatNumber(s.pendingPayments)" suffix="笔" :title="`待收 ${formatCurrency(s.pendingPaymentAmount, 2)}`" />
          </el-col>
        </el-row>

        <el-card shadow="never" class="mb-16">
          <template #header>
            <div class="card-head">
              <el-segmented v-model="activity" :options="activityOptions" aria-label="业务动态" />
              <el-button link type="primary" @click="router.push(selectedActivity.to)">查看全部</el-button>
            </div>
          </template>
          <el-table v-if="activity === 'upcomingClasses'" :data="data.upcomingClasses" border empty-text="暂无即将开课的课程">
            <el-table-column prop="name" label="课程" min-width="130" show-overflow-tooltip />
            <el-table-column label="上课时间" min-width="170">
              <template #default="{ row }">{{ formatDateTime(row.startTime) }}–{{ formatTime(row.endTime) }}</template>
            </el-table-column>
            <el-table-column prop="coachName" label="教练" min-width="90" show-overflow-tooltip />
            <el-table-column prop="venueName" label="场地" min-width="110" show-overflow-tooltip />
            <el-table-column prop="category" label="分类" min-width="100" show-overflow-tooltip />
            <el-table-column label="已约 / 容量" width="116" align="center">
              <template #default="{ row }">{{ row.bookedCount }} / {{ row.capacity }}</template>
            </el-table-column>
            <el-table-column label="状态" width="98">
              <template #default="{ row }"><StatusBadge :status="row.status" kind="class" /></template>
            </el-table-column>
          </el-table>
          <el-table v-else-if="activity === 'recentBookings'" :data="data.recentBookings" border empty-text="暂无预约记录">
            <el-table-column prop="itemName" label="项目" min-width="140" show-overflow-tooltip />
            <el-table-column prop="memberName" label="会员" min-width="90" show-overflow-tooltip />
            <el-table-column label="类型" width="80">
              <template #default="{ row }">{{ row.type === 'CLASS' ? '团课' : '私教' }}</template>
            </el-table-column>
            <el-table-column label="开始时间" min-width="132">
              <template #default="{ row }">{{ formatDateTime(row.startTime) }}</template>
            </el-table-column>
            <el-table-column prop="bookingNo" label="预约号" min-width="154" show-overflow-tooltip />
            <el-table-column label="状态" width="98">
              <template #default="{ row }"><StatusBadge :status="row.status" kind="booking" /></template>
            </el-table-column>
          </el-table>
          <el-table v-else :data="data.pendingPaymentList" border empty-text="暂无待收款订单">
            <el-table-column prop="memberName" label="会员" min-width="90" show-overflow-tooltip />
            <el-table-column prop="planName" label="套餐" min-width="110" show-overflow-tooltip />
            <el-table-column label="金额" min-width="118">
              <template #default="{ row }">{{ formatCurrency(row.amount, 2) }}</template>
            </el-table-column>
            <el-table-column prop="orderNo" label="订单号" min-width="160" show-overflow-tooltip />
            <el-table-column label="操作" width="78" fixed="right">
              <template #default="{ row }"><el-button link type="primary" @click="goPayment(row)">处理</el-button></template>
            </el-table-column>
          </el-table>
        </el-card>

        <el-row :gutter="16" class="mb-16 summaries">
          <el-col :xs="24" :sm="24" :lg="14">
            <el-card shadow="never">
              <template #header>
                <div class="card-head">
                  <span>近 6 个月收支</span>
                  <el-button link type="primary" @click="router.push('/admin/finance')">收支管理</el-button>
                </div>
              </template>
              <ReportTable kind="revenueTrend" :rows="data.revenueTrend" :title="`本月支出占收入 ${expenseRatio}`" />
            </el-card>
          </el-col>
          <el-col :xs="24" :sm="24" :lg="10">
            <el-card shadow="never" class="weekly-visits">
              <template #header>
                <div class="card-head">
                  <span>近 7 日出勤（{{ visits }} 人次）</span>
                  <el-segmented v-model="attendanceMetric" :options="['人次', '出勤率']" aria-label="出勤指标" />
                </div>
              </template>
              <el-empty v-if="!attendance.length" description="暂无出勤数据" />
              <div v-for="row in attendance" :key="row.date" class="visit-row">
                <span>{{ row.label }}</span>
                <el-progress :percentage="visitShare(row)" :stroke-width="8" :aria-label="row.date">
                  {{ attendanceMetric === '出勤率' ? percent(row.attendanceRate, 1) : formatNumber(row.checkins) }}
                </el-progress>
              </div>
            </el-card>
          </el-col>
        </el-row>

        <el-card shadow="never">
          <template #header>
            <div class="card-head">
              <el-segmented v-model="ranking" :options="rankingOptions" aria-label="排行与销售" />
              <el-button link type="primary" @click="router.push(selectedRanking.to)">
                <template v-if="ranking === 'cardSales'">累计售出 {{ cardsSold }} 张，当前有效 {{ s.activeCards }} 张</template>
                <template v-else-if="ranking === 'popularEquipment'">正常 {{ s.equipmentNormal }} / {{ s.equipmentTotal }} 台</template>
                <template v-else>查看全部</template>
              </el-button>
            </div>
          </template>
          <ReportTable :kind="ranking" :rows="data[ranking]" />
        </el-card>
      </template>

      <EmptyState v-else-if="!loading && !loadError" title="暂无运营数据">
        <el-button type="primary" @click="load">刷新</el-button>
      </EmptyState>
    </div>
  </div>
</template>

<style scoped>
.page-body { min-height: 280px; }
.card-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; min-height: 32px; gap: 8px; }
.summaries { row-gap: 16px; }
.summaries .el-card { height: 100%; }
.weekly-visits { display: flex; flex-direction: column; }
.weekly-visits :deep(.el-card__body) { flex: 1; display: grid; gap: 12px; }
.visit-row { display: flex; gap: 16px; align-items: center; min-height: 26px; }
.visit-row > span { min-width: 42px; }
.visit-row .el-progress { flex: 1; }
.visit-row :deep(.el-progress__text) { text-align: right; min-width: 56px; }
</style>
