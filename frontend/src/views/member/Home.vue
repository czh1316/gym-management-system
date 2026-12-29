<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import ClassCard from './ClassCard.vue'
import { Aim, Calendar, Stamp } from '@element-plus/icons-vue'
import { authState } from '@/stores/auth'
import { INTENSITY } from '@/utils/constants'
import { formatDate, formatTime, formatTimeRange, relativeDay } from '@/utils/format'

const router = useRouter()
const loading = ref(true)
const error = ref('')
const dashboard = ref(null)
const card = computed(() => dashboard.value?.activeCard)
const nextBooking = computed(() => dashboard.value?.nextBooking)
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
    <section class="welcome mb-16">
      <h2>你好，{{ dashboard?.member?.name || authState.user?.name || '会员' }}</h2>
      <p v-if="nextBooking">
        下次训练 · {{ formatDate(nextBooking.startTime, 'M月D日') }}（{{ relativeDay(nextBooking.startTime) }}）
        {{ formatTime(nextBooking.startTime) }} <span class="next-session">{{ nextBooking.itemName }}</span>
      </p>
      <p v-else-if="dashboard">{{ card ? '还没有预约，选一节喜欢的课吧。' : '开通会员卡后，就可以预约课程和到店打卡了。' }}</p>
      <p v-else>欢迎来到跃动健身</p>
      <PageHeader>
        <template #actions>
          <el-button type="primary" :icon="Stamp" @click="router.push('/member/checkins')">健身打卡</el-button>
          <el-button :icon="Calendar" @click="router.push('/member/classes')">课程预约</el-button>
          <el-button :icon="Aim" @click="router.push('/member/assistant')">AI 健身计划</el-button>
        </template>
      </PageHeader>
    </section>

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

        <div class="summaries mb-16">
          <el-card shadow="never">
            <template #header>
              <div class="card-head">
                <span>我的会员卡</span>
                <el-button link type="primary" @click="router.push('/member/cards')">{{ card ? '全部会员卡' : '购买会员卡' }}</el-button>
              </div>
            </template>
            <div v-if="card" class="pass">
              <div class="card-head">
                <strong>{{ card.planName }}</strong>
                <StatusBadge kind="card" :status="card.status" />
              </div>
              <div class="pass-number">{{ card.cardNo }}</div>
              <div class="card-head">
                <span>{{ card.startDate }} 至 {{ card.endDate }}</span>
                <span>{{ card.cardType === 'SESSION' ? `剩余 ${card.remainingSessions} / ${card.totalSessions} 次` : '不限次' }}</span>
              </div>
            </div>
            <el-alert v-else type="warning" :closable="false" show-icon title="暂无有效会员卡，开卡后可预约和打卡" />
          </el-card>

          <el-card shadow="never">
            <template #header>
              <div class="card-head">
                <span>近期预约</span>
                <el-button link type="primary" @click="router.push('/member/bookings')">全部预约</el-button>
              </div>
            </template>
            <div v-for="row in dashboard.upcomingBookings" :key="row.id" class="appointment">
              <div class="date">
                <strong>{{ formatDate(row.startTime, 'MM-DD') }}</strong>
                {{ relativeDay(row.startTime) }}
              </div>
              <div class="schedule">
                <b>{{ row.itemName }}</b>
                <span>{{ formatTimeRange(row.startTime, row.endTime) }} · {{ row.type === 'COACH' ? '私教' : '团课' }} · {{ row.coachName }}{{ row.venueName ? ' · ' + row.venueName : '' }}</span>
              </div>
              <StatusBadge kind="booking" :status="row.status" />
            </div>
            <p v-if="!dashboard.upcomingBookings.length" class="muted">暂无即将开始的预约</p>
          </el-card>
        </div>

        <section class="recommendations mb-16">
          <div class="card-head mb-12">
            <h3>推荐课程</h3>
            <el-button link type="primary" @click="router.push('/member/classes')">全部课程</el-button>
          </div>
          <div v-if="dashboard.recommendedClasses.length" class="courses">
            <ClassCard v-for="row in dashboard.recommendedClasses" :key="row.id" :row="row">
              <el-button type="primary" plain :aria-describedby="'course-' + row.id"
                @click="router.push({ path: '/member/classes', query: { session: row.id } })">
                {{ canBook(row) ? '去预约' : '查看课程' }}
              </el-button>
            </ClassCard>
          </div>
          <p v-else class="muted">暂无推荐课程</p>
        </section>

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
.welcome {
  padding: 28px 32px;
  border-radius: 14px;
  background: linear-gradient(90deg, #061e1deb, #0e2a29b8 36%, #02161508 85%),
    url('/images/club.png') center 54% / cover #123631;
  color: white;
  overflow-wrap: anywhere;
}
.welcome h2 { margin: 0; font-size: 28px; }
.welcome p { margin: 8px 0 22px; line-height: 1.6; text-shadow: 0 1px 3px #082624; }
.next-session { display: inline-block; margin-left: 6px; }
.welcome .page-actions { margin: 0; }
.welcome .el-button { height: 38px; border-radius: 8px; font-weight: 600; }
.welcome .el-button:not(.el-button--primary) {
  --el-button-bg-color: #102e2f99;
  --el-button-text-color: white;
  --el-button-border-color: #ffffff85;
}
.home-body { min-height: 200px; }
.home-body :deep(.el-card) { border-radius: 12px; }
.summaries, .courses { display: grid; gap: 16px; }
.summaries { grid-template-columns: minmax(320px, 1fr) minmax(0, 1.8fr); }
.summaries :deep(.el-card__header) { border-bottom: none; padding-bottom: 0; }
.summaries :deep(.el-card__body) { padding-top: 12px; }
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.pass {
  padding: 16px 18px;
  border-radius: 10px;
  font-size: 13px;
  color: #edfffd;
  background:
    radial-gradient(circle at 92% -25%, transparent 33%, #8bffdc29 33.3%, transparent 34%, transparent 41%, #94ffe42e 41.3%, transparent 42%),
    linear-gradient(115deg, #103737, #087a6c);
}
.pass strong { font-size: 18px; }
.pass-number { font-size: 16px; letter-spacing: .1em; margin: 12px 0 16px; }
.appointment { display: flex; align-items: center; gap: 16px; }
.appointment + .appointment { padding-top: 10px; margin-top: 10px; border-top: 1px solid var(--rule); }
.date {
  min-width: 64px;
  padding: 7px;
  border-radius: 8px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary-dark-2);
  text-align: center;
  font-size: 12px;
}
.date strong { display: block; margin-bottom: 3px; font-size: 15px; }
.schedule { flex: 1; overflow-wrap: anywhere; line-height: 1.6; }
.schedule span { display: block; font-size: 13px; color: var(--muted); }
.recommendations h3 { margin: 0; font-size: 17px; }
.courses { grid-template-columns: repeat(4, minmax(0, 1fr)); }
@media (max-width: 1230px) {
  .courses { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 760px) {
  .summaries { grid-template-columns: minmax(0, 1fr); }
  .welcome {
    padding: 22px 16px;
    background-position: 66% center;
    background-color: #10262478;
    background-blend-mode: normal, multiply;
  }
  .welcome h2 { font-size: 23px; }
  .welcome p { font-size: 13px; }
  .welcome .page-actions { gap: 6px; }
  .welcome .el-button { flex: 1; padding-inline: 6px; font-size: 13px; }
  .welcome :deep(.el-button .el-icon) { display: none; }
  .welcome :deep(.el-button span) { margin: 0; }
  .appointment { gap: 10px; }
}
@media (max-width: 560px) {
  .courses { grid-template-columns: minmax(0, 1fr); }
  .pass { padding: 14px; }
  .pass .card-head { font-size: 12px; }
}
@media (max-width: 360px) {
  .next-session { display: block; margin: 0; }
}
</style>
