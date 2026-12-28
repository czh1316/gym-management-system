<script setup>
import AppIcon from '@/components/AppIcon.vue'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import EChart from '@/components/EChart.vue'
import EmptyState from '@/components/EmptyState.vue'
import { authState } from '@/stores/auth'
import { INTENSITY } from '@/utils/constants'
import { formatDate, formatTimeRange } from '@/utils/format'

const router = useRouter()

const loading = ref(true)
const error = ref('')
const data = ref(null)
const bookingTab = ref('today')

const coachName = computed(() => authState.user?.name || '教练')

const weeklyOption = computed(() => {
  const list = data.value?.weeklySessions || []
  return {
    color: ['#0b917a'],
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 44, right: 20, top: 30, bottom: 34 },
    xAxis: {
      type: 'category',
      data: list.map((item) => item.label),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#d6e2de' } },
      axisLabel: { color: '#647370', hideOverlap: true },
    },
    yAxis: { type: 'value', name: '节', minInterval: 1, splitLine: { lineStyle: { type: 'dashed', color: '#e4ecea' } } },
    series: [
      {
        name: '排期数量',
        type: 'bar',
        itemStyle: { borderRadius: [6, 6, 0, 0] },
        label: { show: true, position: 'top', color: '#516a65' },
        data: list.map((item) => item.count),
        barMaxWidth: 32,
      },
    ],
  }
})

const hasWeekly = computed(() => Boolean(data.value?.weeklySessions?.length))

function typeLabel(type) {
  return type === 'COACH' ? '私教' : '团课'
}

function intensityTag(intensity) {
  if (intensity === 'LOW') return 'success'
  if (intensity === 'HIGH') return 'danger'
  return 'warning'
}

function goBookings() {
  router.push('/coach/bookings')
}

function goStudents() {
  router.push('/coach/students')
}

function goRecords() {
  router.push('/coach/records')
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    data.value = await http.get('/api/coach/dashboard')
    bookingTab.value = data.value?.todaySessions?.length ? 'today' : 'upcoming'
  } catch (err) {
    error.value = err?.message || '教练工作台数据加载失败'
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader
      title="教练工作台"
      :subtitle="`欢迎回来，${coachName} · 今日课程、预约与学员训练概览`"
    >
      <template #actions>
        <el-button @click="load" :loading="loading"><AppIcon v-if="!loading" name="refresh" :size="17" />刷新</el-button>
        <el-button type="primary" @click="router.push('/coach/schedule')"><AppIcon name="calendar-week" :size="18" />管理可约时间</el-button>
      </template>
    </PageHeader>

    <div v-if="error" class="mb-16">
      <el-alert :title="`加载失败：${error}`" type="error" :closable="false" show-icon />
      <el-button type="primary" class="mt-12" @click="load">重新加载</el-button>
    </div>

    <div v-loading="loading" class="dashboard-body">
      <template v-if="data">
        <el-row :gutter="16" class="mb-16">
          <el-col :xs="12" :sm="8" :md="4">
            <StatCard
              label="今日课程" icon="calendar-event" to="/coach/bookings"
              :value="data.stats.todaySessions"
              suffix="节"
              hint="今日团课与私教"
            />
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <StatCard
              label="未来预约" icon="calendar-time" to="/coach/bookings"
              :value="data.stats.upcomingSessions"
              suffix="个"
              hint="未来已确认的预约"
            />
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <StatCard
              label="我的学员" icon="users" to="/coach/students"
              :value="data.stats.totalStudents"
              suffix="人"
              hint="与我有关联的学员"
            />
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <StatCard
              label="本月课时" icon="clock"
              :value="data.stats.monthSessions"
              suffix="节"
              hint="本月未取消的课程 / 私教"
            />
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <StatCard
              label="本月完成" icon="calendar-check"
              :value="data.stats.monthCompleted"
              suffix="节"
              hint="本月已签到 / 已完成"
            />
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <StatCard
              label="学员本月打卡" icon="activity" to="/coach/students"
              :value="data.stats.monthStudentCheckins"
              suffix="次"
              hint="学员本月打卡总数"
            />
          </el-col>
        </el-row>

        <el-row :gutter="16">
          <el-col :xs="24" :lg="14">
            <el-card shadow="never" class="mb-16">
              <template #header>
                <div class="card-head">
                  <span>未来 7 天排期</span>
                  <span class="muted small">单位：节</span>
                </div>
              </template>
              <EChart v-if="hasWeekly" :option="weeklyOption" :height="300" />
              <EmptyState v-else title="未来 7 天暂无排期" description="新增可约时段或等待学员预约后即可查看" />
            </el-card>
          </el-col>
          <el-col :xs="24" :lg="10">
            <el-card shadow="never" class="mb-16">
              <template #header>
                <div class="card-head">
                  <span>学员活跃榜</span>
                  <el-button link type="primary" @click="goStudents">查看全部学员</el-button>
                </div>
              </template>
              <el-table
                :data="data.studentActivity"
                border
                stripe
                style="width: 100%"
                empty-text="暂无学员活跃数据"
              >
                <el-table-column label="排名" width="64">
                  <template #default="{ $index }"><span class="rank" :class="'rank-' + $index">{{ $index + 1 }}</span></template>
                </el-table-column>
                <el-table-column prop="name" label="学员" min-width="110" />
                <el-table-column prop="checkins" label="打卡次数" width="96" />
                <el-table-column prop="sessions" label="预约次数" width="96" />
              </el-table>
              <div class="form-tip">按学员累计打卡次数排序，展示前 5 名。</div>
            </el-card>
          </el-col>
        </el-row>

        <el-card shadow="never" class="mb-16">
          <template #header>
            <div class="card-head">
              <span>今日 / 近期预约</span>
              <el-button link type="primary" @click="goBookings">查看全部预约</el-button>
            </div>
          </template>
          <el-tabs v-model="bookingTab">
            <el-tab-pane :label="`今日预约（${data.todaySessions.length}）`" name="today" />
            <el-tab-pane :label="`近期预约（${data.upcomingSessions.length}）`" name="upcoming" />
          </el-tabs>
          <el-table
            :data="bookingTab === 'today' ? data.todaySessions : data.upcomingSessions"
            border
            stripe
            style="width: 100%"
            :empty-text="bookingTab === 'today' ? '今日暂无预约安排' : '暂无近期预约'"
          >
            <el-table-column label="学员" min-width="120">
              <template #default="{ row }">
                <div>{{ row.memberName }}</div>
                <div class="muted small">{{ row.memberNo }}</div>
              </template>
            </el-table-column>
            <el-table-column label="类型" width="80">
              <template #default="{ row }">
                <el-tag :type="row.type === 'COACH' ? 'warning' : 'primary'" size="small">
                  {{ typeLabel(row.type) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="itemName" label="项目" min-width="170" show-overflow-tooltip />
            <el-table-column label="时间" min-width="170">
              <template #default="{ row }">
                {{ formatDate(row.startTime, 'MM-DD') }} {{ formatTimeRange(row.startTime, row.endTime) }}
              </template>
            </el-table-column>
            <el-table-column label="场地" min-width="120">
              <template #default="{ row }">{{ row.venueName || '—' }}</template>
            </el-table-column>
            <el-table-column label="状态" width="100">
              <template #default="{ row }">
                <StatusBadge kind="booking" :status="row.status" />
              </template>
            </el-table-column>
          </el-table>
        </el-card>

        <el-card shadow="never">
          <template #header>
            <div class="card-head">
              <span>最近训练记录</span>
              <el-button link type="primary" @click="goRecords">查看全部记录</el-button>
            </div>
          </template>
          <el-table
            :data="data.recentRecords"
            border
            stripe
            style="width: 100%"
            empty-text="暂无训练记录"
          >
            <el-table-column label="学员" width="130">
              <template #default="{ row }">
                <div>{{ row.memberName }}</div>
                <div class="muted small">{{ row.memberNo }}</div>
              </template>
            </el-table-column>
            <el-table-column prop="recordDate" label="日期" width="110" />
            <el-table-column prop="trainingContent" label="训练内容" min-width="180" show-overflow-tooltip />
            <el-table-column label="时长" width="90">
              <template #default="{ row }">{{ row.durationMinutes }} 分钟</template>
            </el-table-column>
            <el-table-column label="强度" width="90">
              <template #default="{ row }">
                <el-tag :type="intensityTag(row.intensity)" size="small">
                  {{ INTENSITY[row.intensity] || row.intensity }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="备注" min-width="220" show-overflow-tooltip>
              <template #default="{ row }">{{ row.notes || '—' }}</template>
            </el-table-column>
          </el-table>
        </el-card>
      </template>

      <EmptyState
        v-else-if="!loading && !error"
        title="暂无工作台数据"
        description="请稍后重试或联系管理员"
      />
    </div>
  </div>
</template>

<style scoped>
.rank { width:24px; height:24px; display:inline-grid; place-items:center; font-weight:700; border-radius:8px; background:#f0f5f3; }
.rank-0 { background:#ffe7ae; color:#744610; }
.rank-1 { background:#e1e8f2; color:#475872; }
.rank-2 { background:#fae1cf; color:#894629; }

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.small {
  font-size: 12px;
  line-height: 1.6;
}
.dashboard-body {
  min-height: 240px;
}
</style>
