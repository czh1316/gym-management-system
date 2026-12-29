<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import ClassAvailability from './ClassAvailability.vue'
import { INTENSITY } from '@/utils/constants'
import { formatDate, formatTimeRange } from '@/utils/format'

const router = useRouter()
const loading = ref(true)
const error = ref('')
const dashboard = ref(null)
const card = computed(() => dashboard.value?.activeCard)
const maxMinutes = computed(() => Math.max(1, ...(dashboard.value?.attendance || []).map(day => day.minutes)))

function canBook(row) {
  return !row.booked && !row.conflict && row.availableSeats > 0 && row.status === 'OPEN'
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
    <PageHeader>
      <template #actions>
        <el-button type="primary" @click="router.push('/member/checkins')">健身打卡</el-button>
        <el-button @click="router.push('/member/classes')">课程预约</el-button>
        <el-button @click="router.push('/member/assistant')">AI 健身计划</el-button>
      </template>
    </PageHeader>

    <div v-if="error" class="mb-16">
      <el-alert :title="`加载失败：${error}`" type="error" :closable="false" show-icon />
      <el-button type="primary" class="mt-12" @click="load">重新加载</el-button>
    </div>

    <div v-loading="loading" class="home-body">
      <template v-if="dashboard">
        <el-row :gutter="16" class="mb-16">
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard label="待赴约" icon="calendar-time" to="/member/bookings" :value="dashboard.stats.upcomingBookings" suffix="个" />
          </el-col>
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard label="累计打卡" icon="fingerprint" to="/member/checkins" :value="dashboard.stats.totalCheckins" suffix="次" />
          </el-col>
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard label="本月打卡" icon="activity" to="/member/checkins" :value="dashboard.stats.monthCheckins" suffix="次" />
          </el-col>
          <el-col :xs="12" :sm="12" :md="6">
            <StatCard label="累计训练" icon="clock" to="/member/checkins" :value="dashboard.stats.trainingMinutes" suffix="分钟" />
          </el-col>
        </el-row>

        <el-row :gutter="16">
          <el-col :xs="24" :lg="8">
            <el-card shadow="never" class="summary mb-16">
              <template #header>
                <div class="card-head">
                  <span>我的会员卡</span>
                  <el-button link type="primary" @click="router.push('/member/cards')">{{ card ? '全部会员卡' : '购买会员卡' }}</el-button>
                </div>
              </template>
              <el-descriptions v-if="card" :column="1" border>
                <el-descriptions-item label="套餐">
                  {{ card.planName }}
                  <StatusBadge kind="card" :status="card.status" />
                </el-descriptions-item>
                <el-descriptions-item label="卡号">{{ card.cardNo }}</el-descriptions-item>
                <el-descriptions-item label="有效期">{{ card.startDate }} 至 {{ card.endDate }}</el-descriptions-item>
                <el-descriptions-item label="次数">
                  {{ card.cardType === 'SESSION' ? `剩余 ${card.remainingSessions} / ${card.totalSessions} 次` : '不限次' }}
                </el-descriptions-item>
              </el-descriptions>
              <el-alert v-else type="warning" :closable="false" show-icon title="暂无有效会员卡，开卡后可预约和打卡" />
            </el-card>
          </el-col>
          <el-col :xs="24" :lg="16">
            <el-card shadow="never" class="summary mb-16">
              <template #header>
                <div class="card-head">
                  <span>近期预约</span>
                  <el-button link type="primary" @click="router.push('/member/bookings')">全部预约</el-button>
                </div>
              </template>
              <el-table :data="dashboard.upcomingBookings" border empty-text="暂无即将开始的预约">
                <el-table-column prop="itemName" label="项目" min-width="120" show-overflow-tooltip />
                <el-table-column label="时间" min-width="164">
                  <template #default="{ row }">{{ formatDate(row.startTime, 'MM-DD') }} {{ formatTimeRange(row.startTime, row.endTime) }}</template>
                </el-table-column>
                <el-table-column label="类型" width="68">
                  <template #default="{ row }">{{ row.type === 'COACH' ? '私教' : '团课' }}</template>
                </el-table-column>
                <el-table-column prop="coachName" label="教练" width="84" />
                <el-table-column label="场地" min-width="100" show-overflow-tooltip>
                  <template #default="{ row }">{{ row.venueName || '—' }}</template>
                </el-table-column>
                <el-table-column label="状态" width="88">
                  <template #default="{ row }">
                    <StatusBadge kind="booking" :status="row.status" />
                  </template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>
        </el-row>

        <el-card shadow="never" class="mb-16">
          <template #header>
            <div class="card-head">
              <span>推荐课程</span>
              <el-button link type="primary" @click="router.push('/member/classes')">全部课程</el-button>
            </div>
          </template>
          <el-table :data="dashboard.recommendedClasses" border empty-text="暂无推荐课程">
            <el-table-column prop="name" label="课程" min-width="140" show-overflow-tooltip />
            <el-table-column prop="category" label="分类" width="110" />
            <el-table-column prop="coachName" label="教练" width="90" />
            <el-table-column label="时间" min-width="200">
              <template #default="{ row }">
                {{ formatDate(row.startTime) }} {{ formatTimeRange(row.startTime, row.endTime) }}
              </template>
            </el-table-column>
            <el-table-column prop="venueName" label="场地" min-width="120" />
            <el-table-column prop="availableSeats" label="余位" width="90" />
            <el-table-column label="状态" width="115">
              <template #default="{ row }"><ClassAvailability :row="row" /></template>
            </el-table-column>
            <el-table-column label="操作" width="100" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" @click="router.push('/member/classes')">
                  {{ canBook(row) ? '去预约' : '查看课程' }}
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>

        <el-row :gutter="16">
          <el-col :xs="24" :lg="9">
            <el-card shadow="never" class="mb-16">
              <template #header>
                <div class="card-head">
                  <span>近 7 天训练</span>
                  <el-tag>连续打卡 {{ dashboard.stats.streakDays }} 天</el-tag>
                </div>
              </template>
              <el-table :data="dashboard.attendance" border empty-text="暂无训练数据">
                <el-table-column label="日期" width="108">
                  <template #default="{ row }">{{ formatDate(row.date, 'MM-DD') }} {{ row.label }}</template>
                </el-table-column>
                <el-table-column prop="checkins" label="打卡次数" width="90" />
                <el-table-column label="训练时长" min-width="120">
                  <template #default="{ row }">
                    <el-progress :percentage="row.minutes / maxMinutes * 100" :format="() => row.minutes + ' 分钟'" />
                  </template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>
          <el-col :xs="24" :lg="15">
            <el-card shadow="never" header="最近训练记录">
              <el-table :data="dashboard.recentRecords" border empty-text="暂无训练记录">
                <el-table-column prop="recordDate" label="日期" width="112" />
                <el-table-column prop="trainingContent" label="训练内容" min-width="140" />
                <el-table-column prop="coachName" label="教练" width="85" />
                <el-table-column label="时长" width="86">
                  <template #default="{ row }">{{ row.durationMinutes }} 分钟</template>
                </el-table-column>
                <el-table-column label="强度" width="82">
                  <template #default="{ row }">{{ INTENSITY[row.intensity] || row.intensity }}</template>
                </el-table-column>
                <el-table-column label="反馈" min-width="140">
                  <template #default="{ row }">{{ row.notes || '—' }}</template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>
        </el-row>
      </template>
      <el-empty v-else-if="!loading && !error" description="暂无首页数据" />
    </div>
  </div>
</template>

<style scoped>
.summary {
  height: calc(100% - 16px);
}
.summary :deep(.el-descriptions__label) {
  white-space: nowrap;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.home-body {
  min-height: 200px;
}
</style>
