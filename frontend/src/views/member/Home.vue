<script setup>
import { computed, onMounted, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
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
const card = computed(() => dashboard.value?.activeCard)
const next = computed(() => dashboard.value?.nextBooking)

const welcomeText = computed(() => {
  if (!dashboard.value?.member) return '查看我的会员卡、预约与训练记录'
  return `欢迎回来，${dashboard.value.member.name}（${dashboard.value.member.memberNo}）`
})

const hasActiveCard = computed(() => Boolean(dashboard.value?.activeCard))

const attendanceOption = computed(() => {
  const list = dashboard.value?.attendance || []
  return {
    color: ['#0b917a'],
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
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#d6e2de' } },
      axisLabel: { color: '#647370', hideOverlap: true },
    },
    yAxis: { type: 'value', name: '分钟', minInterval: 1, splitLine: { lineStyle: { type: 'dashed', color: '#e4ecea' } } },
    series: [
      {
        name: '训练时长',
        type: 'bar',
        itemStyle: { borderRadius: [6, 6, 0, 0] },
        label: { show: true, position: 'top', color: '#516a65' },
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

onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader title="会员首页" :subtitle="welcomeText">
      <template #actions>
        <el-button @click="router.push('/member/assistant')"><AppIcon name="target" :size="18" />AI 健身计划</el-button>
        <el-button @click="goClasses"><AppIcon name="calendar-event" :size="18" />课程预约</el-button>
        <el-button type="primary" @click="router.push('/member/checkins')"><AppIcon name="fingerprint" :size="18" />健身打卡</el-button>
      </template>
    </PageHeader>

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
              label="待赴约" icon="calendar-time" to="/member/bookings"
              :value="dashboard.stats.upcomingBookings"
              suffix="个"
              hint="已确认的团课和私教"
            />
          </el-col>
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard
              label="累计打卡" icon="fingerprint" to="/member/checkins"
              :value="dashboard.stats.totalCheckins"
              suffix="次"
              :hint="`连续打卡 ${dashboard.stats.streakDays} 天`"
            />
          </el-col>
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard
              label="本月打卡" icon="activity" to="/member/checkins"
              :value="dashboard.stats.monthCheckins"
              suffix="次"
              hint="本月已完成的健身打卡"
            />
          </el-col>
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard
              label="累计训练时长" icon="clock" to="/member/checkins"
              :value="dashboard.stats.trainingMinutes"
              suffix="分钟"
              hint="全部打卡累计分钟数"
            />
          </el-col>
        </el-row>

        <el-row :gutter="16">
          <el-col :xs="24" :lg="14">
            <el-card shadow="never" class="mb-16 pass-card" :class="{ active: card }">
              <template #header>
                <div class="card-head">
                  <span>我的会员卡</span>
                  <el-button link type="primary" @click="goCards">查看全部会员卡</el-button>
                </div>
              </template>
              <div v-if="card" class="pass-details">
                <div class="pass-heading">
                  <h3>{{ card.planName }}</h3>
                  <StatusBadge kind="card" :status="card.status" />
                </div>
                <div class="pass-number">卡号　{{ card.cardNo }}</div>
                <div class="pass-features">
                  <span>{{ CARD_TYPE[card.cardType] || card.cardType }}</span>
                  <span v-if="card.cardType === 'SESSION'">剩余 {{ card.remainingSessions }} / {{ card.totalSessions }} 次</span>
                  <span v-else>不限次数</span>
                  <span>购卡金额 {{ formatCurrency(card.paidAmount, 2) }}</span>
                </div>
                <div class="pass-dates">有效期　{{ card.startDate }} 至 {{ card.endDate }}</div>
              </div>
              <EmptyState v-else title="暂无有效会员卡" description="购买会员卡后即可预约课程与健身打卡">
                <el-button type="primary" @click="goCards">去购买会员卡</el-button>
              </EmptyState>
            </el-card>
          </el-col>
          <el-col :xs="24" :lg="10">
            <el-card shadow="never" class="mb-16 next-card">
              <template #header>
                <div class="card-head">
                  <span>下次预约</span>
                  <el-button link type="primary" @click="goBookings">全部预约</el-button>
                </div>
              </template>
              <div v-if="next" class="next-session">
                <div class="pass-heading">
                  <h3>{{ next.itemName }}</h3>
                  <StatusBadge kind="booking" :status="next.status" />
                </div>
                <p><AppIcon name="calendar-time" />{{ formatDate(next.startTime) }}　{{ formatTimeRange(next.startTime, next.endTime) }}</p>
                <p><AppIcon name="user-star" />{{ next.coachName || '待定' }} · {{ typeLabel(next.type) }}</p>
                <p><AppIcon name="map-pin" />{{ next.venueName || '待定' }}</p>
              </div>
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
.pass-card, .next-card { height:calc(100% - 16px); }
.page .pass-card.active {
  --el-card-border-color:#1f453b;
  background:linear-gradient(105deg,#102720 0%,#112b25ed 52%,#0d211e75),url('/training.png') center 40% / cover;
  color:#fff;
}
.pass-card.active :deep(.el-card__header) { border-bottom-color:#ffffff21; }
.page .pass-card.active .card-head { color:white; }
.pass-card.active .el-button { color:var(--volt); }
.pass-heading { display:flex; align-items:center; gap:12px; }
.pass-heading h3 { font-size:22px; margin:0; }
.pass-number { color:#d8e6de; margin:8px 0 20px; font-size:13px; letter-spacing:.06em; }
.pass-features { display:flex; flex-wrap:wrap; gap:8px; }
.pass-features span { background:#ffffff1a; border-radius:6px; padding:5px 9px; font-size:13px; }
.pass-dates { margin-top:18px; color:var(--volt); font-size:13px; }
.next-session p { display:flex; align-items:center; gap:10px; margin:16px 0 0; }
.next-session p svg { color:var(--green); }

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
