<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { INTENSITY } from '@/utils/constants'
import { formatDate, formatTimeRange } from '@/utils/format'

const router = useRouter()

const loading = ref(true)
const error = ref('')
const data = ref(null)
const bookingTab = ref('today')

const maxSessions = computed(() => Math.max(1, ...(data.value?.weeklySessions || []).map(day => day.count)))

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
    <PageHeader>
      <template #actions>
        <el-button type="primary" @click="router.push('/coach/schedule')">管理可约时间</el-button>
        <el-button @click="load" :loading="loading">刷新</el-button>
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
            />
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <StatCard
              label="未来预约" icon="calendar-time" to="/coach/bookings"
              :value="data.stats.upcomingSessions"
              suffix="个"
            />
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <StatCard
              label="我的学员" icon="users" to="/coach/students"
              :value="data.stats.totalStudents"
              suffix="人"
            />
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <StatCard
              label="本月课时" icon="clock"
              :value="data.stats.monthSessions"
              suffix="节"
            />
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <StatCard
              label="本月完成" icon="calendar-check"
              :value="data.stats.monthCompleted"
              suffix="节"
            />
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <StatCard
              label="学员本月打卡" icon="activity" to="/coach/students"
              :value="data.stats.monthStudentCheckins"
              suffix="次"
            />
          </el-col>
        </el-row>

        <el-row :gutter="16">
          <el-col :xs="24" :lg="12">
            <el-card shadow="never" class="mb-16" header="未来 7 天排期">
              <el-table :data="data.weeklySessions" border empty-text="暂无排期">
                <el-table-column prop="label" label="日期" width="100" />
                <el-table-column label="课程数" min-width="130">
                  <template #default="{ row }">
                    <el-progress :percentage="row.count / maxSessions * 100" :format="() => row.count + ' 节'" />
                  </template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>
          <el-col :xs="24" :lg="12">
            <el-card shadow="never" class="mb-16">
              <template #header>
                <div class="card-head">
                  <span>学员活跃榜</span>
                  <el-button link type="primary" @click="goStudents">全部学员</el-button>
                </div>
              </template>
              <el-table :data="data.studentActivity" border empty-text="暂无学员活跃数据">
                <el-table-column type="index" label="排名" width="64" />
                <el-table-column prop="name" label="学员" min-width="90" />
                <el-table-column prop="checkins" label="打卡次数" width="96" />
                <el-table-column prop="sessions" label="预约次数" width="96" />
              </el-table>
            </el-card>
          </el-col>
        </el-row>

        <el-card shadow="never" class="mb-16">
          <div class="toolbar">
            <el-radio-group v-model="bookingTab">
              <el-radio-button value="today">今日预约</el-radio-button>
              <el-radio-button value="upcoming">近期预约</el-radio-button>
            </el-radio-group>
            <span class="spacer"></span>
            <el-button link type="primary" @click="goBookings">全部预约</el-button>
          </div>
          <el-table
            :data="bookingTab === 'today' ? data.todaySessions : data.upcomingSessions"
            border
            style="width: 100%"
            :empty-text="bookingTab === 'today' ? '今日暂无预约安排' : '暂无近期预约'"
          >
            <el-table-column prop="memberName" label="学员" min-width="100" show-overflow-tooltip />
            <el-table-column label="类型" width="80">
              <template #default="{ row }">
                <el-tag :type="row.type === 'COACH' ? 'warning' : 'primary'">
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
              <el-button link type="primary" @click="goRecords">全部记录</el-button>
            </div>
          </template>
          <el-table
            :data="data.recentRecords"
            border
            style="width: 100%"
            empty-text="暂无训练记录"
          >
            <el-table-column prop="memberName" label="学员" min-width="100" show-overflow-tooltip />
            <el-table-column prop="recordDate" label="日期" width="110" />
            <el-table-column prop="trainingContent" label="训练内容" min-width="180" show-overflow-tooltip />
            <el-table-column label="时长" width="90">
              <template #default="{ row }">{{ row.durationMinutes }} 分钟</template>
            </el-table-column>
            <el-table-column label="强度" width="90">
              <template #default="{ row }">
                <el-tag :type="intensityTag(row.intensity)">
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

      <el-empty v-else-if="!loading && !error" description="暂无工作台数据" />
    </div>
  </div>
</template>

<style scoped>
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.dashboard-body {
  min-height: 240px;
}
</style>
