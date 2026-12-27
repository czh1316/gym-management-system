<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import EChart from '@/components/EChart.vue'
import EmptyState from '@/components/EmptyState.vue'
import { CARD_TYPE, INTENSITY } from '@/utils/constants'
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatTime,
  formatTimeRange,
} from '@/utils/format'

const router = useRouter()

const loading = ref(true)
const error = ref('')
const dashboard = ref(null)
const isNarrow = ref(typeof window !== 'undefined' ? window.innerWidth <= 768 : false)

function onResize() {
  isNarrow.value = window.innerWidth <= 768
}

const welcomeText = computed(() => {
  if (!dashboard.value?.member) return '查看我的会员卡、预约与训练记录'
  return `欢迎回来，${dashboard.value.member.name}（${dashboard.value.member.memberNo}）`
})

const hasActiveCard = computed(() => Boolean(dashboard.value?.activeCard))

const attendanceOption = computed(() => {
  const list = dashboard.value?.attendance || []
  return {
    color: ['#409EFF'],
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params) => {
        const index = params?.[0]?.dataIndex ?? 0
        const item = list[index]
        if (!item) return ''
        return `${item.date}（${item.label}）<br/>训练时长：${item.minutes} 分钟<br/>打卡次数：${item.checkins} 次`
      },
    },
    grid: { left: 48, right: 24, top: 28, bottom: 36 },
    xAxis: {
      type: 'category',
      data: list.map((item) => item.label),
      axisTick: { alignWithLabel: true },
    },
    yAxis: { type: 'value', name: '分钟', minInterval: 1 },
    series: [
      {
        name: '训练时长',
        type: 'bar',
        data: list.map((item) => item.minutes),
        barMaxWidth: 36,
      },
    ],
  }
})

const hasAttendance = computed(() => Boolean(dashboard.value?.attendance?.length))

function typeLabel(type) {
  return type === 'COACH' ? '私教' : '团课'
}

function canBook(row) {
  return !row.booked && !row.conflict && row.availableSeats > 0 && row.status === 'OPEN'
}

function goClasses() {
  router.push('/member/classes')
}

function goBookings() {
  router.push('/member/bookings')
}

function goCards() {
  router.push('/member/cards')
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    dashboard.value = await http.get('/api/member/dashboard')
  } catch (err) {
    error.value = err?.message || '会员首页数据加载失败'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  window.addEventListener('resize', onResize)
  load()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
})
</script>

<template>
  <div class="page">
    <PageHeader title="会员首页" :subtitle="welcomeText" />

    <div v-if="error" class="mb-16">
      <el-alert :title="`加载失败：${error}`" type="error" :closable="false" show-icon />
      <el-button type="primary" class="mt-12" @click="load">重新加载</el-button>
    </div>

    <div v-loading="loading" class="home-body">
      <template v-if="dashboard">
        <el-alert
          v-if="!hasActiveCard"
          type="warning"
          :closable="false"
          show-icon
          class="mb-16"
        >
          <template #title>当前没有有效的会员卡，暂不能预约课程与打卡</template>
          <span>
            请先选购会员卡并完成开通，
            <el-button link type="primary" @click="goCards">去会员卡页面</el-button>
          </span>
        </el-alert>

        <el-row :gutter="16" class="mb-16">
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard
              label="待赴约"
              :value="dashboard.stats.upcomingBookings"
              suffix="个"
              hint="未来已确认的团课 / 私教预约"
            />
          </el-col>
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard
              label="累计打卡"
              :value="dashboard.stats.totalCheckins"
              suffix="次"
              :hint="`连续打卡 ${dashboard.stats.streakDays} 天`"
            />
          </el-col>
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard
              label="本月打卡"
              :value="dashboard.stats.monthCheckins"
              suffix="次"
              hint="本月已完成的健身打卡"
            />
          </el-col>
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard
              label="累计训练时长"
              :value="dashboard.stats.trainingMinutes"
              suffix="分钟"
              hint="全部打卡累计分钟数"
            />
          </el-col>
        </el-row>

        <el-row :gutter="16">
          <el-col :xs="24" :lg="14">
            <el-card shadow="never" class="mb-16">
              <template #header>
                <div class="card-head">
                  <span>我的会员卡</span>
                  <el-button link type="primary" @click="goCards">查看全部会员卡</el-button>
                </div>
              </template>
              <el-descriptions v-if="dashboard.activeCard" :column="isNarrow ? 1 : 2" border>
                <el-descriptions-item label="卡号">
                  {{ dashboard.activeCard.cardNo }}
                </el-descriptions-item>
                <el-descriptions-item label="套餐">
                  {{ dashboard.activeCard.planName }}
                </el-descriptions-item>
                <el-descriptions-item label="类型">
                  {{ CARD_TYPE[dashboard.activeCard.cardType] || dashboard.activeCard.cardType }}
                </el-descriptions-item>
                <el-descriptions-item label="状态">
                  <StatusBadge kind="card" :status="dashboard.activeCard.status" />
                </el-descriptions-item>
                <el-descriptions-item label="有效期">
                  {{ dashboard.activeCard.startDate }} 至 {{ dashboard.activeCard.endDate }}
                </el-descriptions-item>
                <el-descriptions-item label="剩余次数">
                  <template v-if="dashboard.activeCard.cardType === 'SESSION'">
                    {{ dashboard.activeCard.remainingSessions }} / {{ dashboard.activeCard.totalSessions }} 次
                  </template>
                  <template v-else>期限卡不限次数</template>
                </el-descriptions-item>
                <el-descriptions-item label="购卡金额" :span="isNarrow ? 1 : 2">
                  {{ formatCurrency(dashboard.activeCard.paidAmount, 2) }}
                </el-descriptions-item>
              </el-descriptions>
              <EmptyState v-else title="暂无有效会员卡" description="购买会员卡后即可预约课程与健身打卡">
                <el-button type="primary" @click="goCards">去购买会员卡</el-button>
              </EmptyState>
            </el-card>
          </el-col>
          <el-col :xs="24" :lg="10">
            <el-card shadow="never" class="mb-16">
              <template #header>
                <div class="card-head">
                  <span>下次预约</span>
                  <el-button link type="primary" @click="goBookings">全部预约</el-button>
                </div>
              </template>
              <el-descriptions v-if="dashboard.nextBooking" :column="1" border>
                <el-descriptions-item label="项目">
                  {{ dashboard.nextBooking.itemName }}
                </el-descriptions-item>
                <el-descriptions-item label="类型">
                  {{ typeLabel(dashboard.nextBooking.type) }}
                </el-descriptions-item>
                <el-descriptions-item label="时间">
                  {{ formatDate(dashboard.nextBooking.startTime) }}
                  {{ formatTimeRange(dashboard.nextBooking.startTime, dashboard.nextBooking.endTime) }}
                </el-descriptions-item>
                <el-descriptions-item label="教练">
                  {{ dashboard.nextBooking.coachName || '—' }}
                </el-descriptions-item>
                <el-descriptions-item label="场地">
                  {{ dashboard.nextBooking.venueName || '—' }}
                </el-descriptions-item>
                <el-descriptions-item label="状态">
                  <StatusBadge kind="booking" :status="dashboard.nextBooking.status" />
                </el-descriptions-item>
              </el-descriptions>
              <EmptyState v-else title="暂无即将开始的预约" description="去挑选一节适合你的课程吧">
                <el-button type="primary" @click="goClasses">去预约课程</el-button>
              </EmptyState>
            </el-card>
          </el-col>
        </el-row>

        <el-card shadow="never" class="mb-16">
          <template #header>
            <div class="card-head">
              <span>即将开始</span>
              <el-button link type="primary" @click="goBookings">查看全部预约</el-button>
            </div>
          </template>
          <el-table
            :data="dashboard.upcomingBookings"
            border
            stripe
            style="width: 100%"
            empty-text="暂无即将开始的预约"
          >
            <el-table-column prop="itemName" label="项目" min-width="180" show-overflow-tooltip />
            <el-table-column label="类型" width="80">
              <template #default="{ row }">
                <el-tag :type="row.type === 'COACH' ? 'warning' : 'primary'" size="small">
                  {{ typeLabel(row.type) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="coachName" label="教练" width="100" />
            <el-table-column label="时间" min-width="180">
              <template #default="{ row }">
                {{ formatDateTime(row.startTime) }} - {{ formatTime(row.endTime) }}
              </template>
            </el-table-column>
            <el-table-column label="场地" min-width="130">
              <template #default="{ row }">{{ row.venueName || '—' }}</template>
            </el-table-column>
            <el-table-column label="状态" width="100">
              <template #default="{ row }">
                <StatusBadge kind="booking" :status="row.status" />
              </template>
            </el-table-column>
          </el-table>
        </el-card>

        <el-card shadow="never" class="mb-16">
          <template #header>
            <div class="card-head">
              <span>推荐课程</span>
              <el-button link type="primary" @click="goClasses">查看全部课程</el-button>
            </div>
          </template>
          <el-table
            :data="dashboard.recommendedClasses"
            border
            stripe
            style="width: 100%"
            empty-text="暂无可推荐的课程"
          >
            <el-table-column label="课程" min-width="160">
              <template #default="{ row }">
                <div>{{ row.name }}</div>
                <div class="muted small">{{ row.classNo }}</div>
              </template>
            </el-table-column>
            <el-table-column prop="category" label="分类" width="110" />
            <el-table-column prop="coachName" label="教练" width="90" />
            <el-table-column label="时间" min-width="170">
              <template #default="{ row }">
                {{ formatDate(row.startTime) }}
                {{ formatTimeRange(row.startTime, row.endTime) }}
              </template>
            </el-table-column>
            <el-table-column prop="venueName" label="场地" min-width="120" />
            <el-table-column label="名额" width="110">
              <template #default="{ row }">
                {{ row.bookedCount }}/{{ row.capacity }}（余位 {{ row.availableSeats }}）
              </template>
            </el-table-column>
            <el-table-column label="状态" width="110">
              <template #default="{ row }">
                <el-tag v-if="row.booked" type="success" size="small">已预约</el-tag>
                <el-tag v-else-if="row.conflict" type="warning" size="small">时间冲突</el-tag>
                <el-tag v-else-if="row.availableSeats <= 0 || row.status === 'FULL'" type="info" size="small">
                  已满
                </el-tag>
                <el-tag v-else type="primary" size="small">余位 {{ row.availableSeats }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="90" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" size="small" @click="goClasses">
                  {{ canBook(row) ? '去预约' : '查看课程' }}
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>

        <el-row :gutter="16">
          <el-col :xs="24" :lg="14">
            <el-card shadow="never" class="mb-16">
              <template #header>
                <div class="card-head">
                  <span>近 7 天训练</span>
                  <span class="muted small">单位：分钟</span>
                </div>
              </template>
              <EChart v-if="hasAttendance" :option="attendanceOption" :height="300" />
              <EmptyState v-else title="近 7 天暂无训练数据" description="完成一次健身打卡后即可查看训练趋势" />
            </el-card>
          </el-col>
          <el-col :xs="24" :lg="10">
            <el-card shadow="never" class="mb-16">
              <template #header>
                <div class="card-head">
                  <span>教练反馈与训练记录</span>
                  <span class="muted small">最近 {{ dashboard.recentRecords.length }} 条</span>
                </div>
              </template>
              <el-table
                :data="dashboard.recentRecords"
                border
                stripe
                style="width: 100%"
                empty-text="暂无训练记录"
              >
                <el-table-column prop="recordDate" label="日期" width="104" />
                <el-table-column label="训练内容" min-width="150">
                  <template #default="{ row }">
                    <div>{{ row.trainingContent }}</div>
                    <div class="muted small">{{ row.coachName }} · {{ row.durationMinutes }} 分钟 · {{ INTENSITY[row.intensity] || row.intensity }}</div>
                    <div v-if="row.notes" class="muted small">反馈：{{ row.notes }}</div>
                  </template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>
        </el-row>
      </template>

      <EmptyState
        v-else-if="!loading && !error"
        title="暂无首页数据"
        description="请稍后重试或联系管理员"
      />
    </div>
  </div>
</template>

<style scoped>
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.small {
  font-size: 12px;
  line-height: 1.6;
}
.home-body {
  min-height: 200px;
}
</style>
