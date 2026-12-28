<script setup>
import AppIcon from '@/components/AppIcon.vue'
import ClassAvailability from './ClassAvailability.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import { CLASS_CATEGORIES, courseIcons } from '@/utils/constants'
import {
  dayjs,
  formatDate,
  formatFullDateTime,
  formatTime,
  formatTimeRange,
  relativeDay,
} from '@/utils/format'

const screen = window.matchMedia('(max-width: 840px)')
const narrow = ref(screen.matches)
const chosenView = ref('')
const layout = computed({
  get: () => chosenView.value || (narrow.value ? '卡片' : '表格'),
  set: value => { chosenView.value = value },
})
function resize() { narrow.value = screen.matches }
onMounted(() => screen.addEventListener('change', resize))
onBeforeUnmount(() => screen.removeEventListener('change', resize))

const loading = ref(true)
const error = ref('')
const rows = ref([])
const total = ref(0)
const bookingId = ref(null)

const query = reactive({
  keyword: '',
  category: '',
  page: 1,
  pageSize: 12,
})

const emptyText = computed(() => {
  return query.keyword.trim() || query.category ? '没有符合条件的课程' : '暂无可预约的未来课程'
})

function canBook(row) {
  return (
    row.status === 'OPEN' &&
    !row.booked &&
    !row.conflict &&
    Number(row.availableSeats) > 0
  )
}

function durationMinutes(row) {
  if (!row?.startTime || !row?.endTime) return 0
  return Math.max(0, dayjs(row.endTime).diff(dayjs(row.startTime), 'minute'))
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const result = await http.get('/api/member/classes', {
      params: {
        keyword: query.keyword.trim() || undefined,
        category: query.category || undefined,
        page: query.page,
        pageSize: query.pageSize,
      },
    })
    rows.value = result?.items || []
    total.value = result?.total || 0
  } catch (err) {
    error.value = err?.message || '课程列表加载失败'
  } finally {
    loading.value = false
  }
}

function search() {
  query.page = 1
  load()
}

function reset() {
  query.keyword = ''
  query.category = ''
  query.page = 1
  load()
}

function onPageChange(page) {
  query.page = page
  load()
}

// ---------- 课程详情 ----------
const detailVisible = ref(false)
const detailRow = ref(null)

function openDetail(row) {
  detailRow.value = row
  detailVisible.value = true
}

async function book(row) {
  if (!row || !canBook(row) || bookingId.value) return
  try {
    await ElMessageBox.confirm(
      `确定预约课程「${row.name}」吗？时间为 ${formatDate(row.startTime)} ${formatTimeRange(row.startTime, row.endTime)}，地点 ${row.venueName}。`,
      '预约课程',
      { confirmButtonText: '确定预约', cancelButtonText: '取消', type: 'info' },
    )
  } catch {
    return
  }
  bookingId.value = row.id
  try {
    await http.post(`/api/member/classes/${row.id}/book`)
    ElMessage.success('预约成功')
    detailVisible.value = false
    await load()
  } catch {
    // 409 冲突 / 已满 / 重复预约由全局提示，这里刷新列表以展示最新状态
    await load()
  } finally {
    bookingId.value = null
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader title="课程预约" subtitle="按课程或教练筛选，查看余位和上课时间">
      <template #actions>
        <el-segmented v-model="layout" :options="['表格', '卡片']" aria-label="课程视图" size="large" />
      </template>
    </PageHeader>

    <div v-if="error" class="mb-16">
      <el-alert :title="`加载失败：${error}`" type="error" :closable="false" show-icon />
      <el-button type="primary" class="mt-12" @click="load">重新加载</el-button>
    </div>

    <el-card shadow="never">
      <div class="toolbar">
        <el-input
          v-model="query.keyword"
          placeholder="搜索课程名称 / 教练"
          clearable
          style="width: 220px"
          @keyup.enter="search"
          @clear="search"
        />
        <el-select
          v-model="query.category"
          placeholder="全部分类"
          clearable
          style="width: 150px"
          @change="search"
        >
          <el-option v-for="item in CLASS_CATEGORIES" :key="item" :label="item" :value="item" />
        </el-select>
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="reset">重置</el-button>
        <span class="spacer"></span>
        <span class="muted small">共 {{ total }} 节课程</span>
      </div>

      <div v-if="layout === '卡片'" v-loading="loading" class="session-grid">
        <el-empty v-if="!loading && !rows.length" :description="emptyText" />
        <article v-for="row in rows" :key="row.id" class="session">
          <div class="session-heading">
            <div class="session-icon"><AppIcon :name="courseIcons[row.category] || 'barbell'" :size="22" /></div>
            <div>
              <h3>{{ row.name }}</h3>
              <span>{{ row.category }} · {{ durationMinutes(row) }} 分钟</span>
            </div>
          </div>
          <p><AppIcon name="calendar-time" :size="17" />
            {{ formatDate(row.startTime, 'MM-DD') }} {{ relativeDay(row.startTime) }}　{{ formatTimeRange(row.startTime, row.endTime) }}
          </p>
          <p><AppIcon name="map-pin" :size="17" />{{ row.venueName }} · {{ row.coachName }}</p>
          <div class="session-seats">
            <ClassAvailability :row="row" />
            <span>余位 {{ row.availableSeats }} 个</span>
          </div>
          <el-progress :percentage="Math.min(100, row.bookedCount / (row.capacity || 1) * 100)" :show-text="false" :stroke-width="5" />
          <div class="session-actions">
            <el-button @click="openDetail(row)">查看详情</el-button>
            <el-button v-if="canBook(row)" type="primary" :loading="bookingId === row.id" @click="book(row)">立即预约</el-button>
          </div>
        </article>
      </div>
      <el-table v-else
        v-loading="loading"
        :data="rows"
        border
        stripe
        style="width: 100%"
        :empty-text="emptyText"
      >
        <el-table-column label="课程" min-width="170">
          <template #default="{ row }">
            <div>{{ row.name }}</div>
            <div class="muted small">{{ row.classNo }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="category" label="分类" width="110" />
        <el-table-column prop="coachName" label="教练" width="90" />
        <el-table-column prop="venueName" label="场地" min-width="120" />
        <el-table-column label="时间" min-width="200">
          <template #default="{ row }">
            <div>{{ formatDate(row.startTime) }} {{ formatTimeRange(row.startTime, row.endTime) }}</div>
            <div class="muted small">{{ relativeDay(row.startTime) }} · {{ durationMinutes(row) }} 分钟</div>
          </template>
        </el-table-column>
        <el-table-column label="名额" width="120">
          <template #default="{ row }">
            <div>{{ row.bookedCount }} / {{ row.capacity }}</div>
            <div class="muted small">余位 {{ row.availableSeats }} 个</div>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="160">
          <template #default="{ row }">
            <ClassAvailability :row="row" />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="160" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openDetail(row)">查看详情</el-button>
            <el-button
              v-if="canBook(row)"
              link
              type="primary"
              size="small"
              :loading="bookingId === row.id"
              @click="book(row)"
            >
              立即预约
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="table-pager">
        <el-pagination
          background
          layout="total, prev, pager, next"
          :total="total"
          :page-size="query.pageSize"
          :current-page="query.page"
          @current-change="onPageChange"
        />
      </div>
    </el-card>

    <el-dialog
      v-model="detailVisible"
      title="课程详情"
      width="660px"
      :close-on-click-modal="false"
    >
      <template v-if="detailRow">
        <el-descriptions :column="narrow ? 1 : 2" border>
          <el-descriptions-item label="课程名称">{{ detailRow.name }}</el-descriptions-item>
          <el-descriptions-item label="课程编号">{{ detailRow.classNo }}</el-descriptions-item>
          <el-descriptions-item label="课程分类">{{ detailRow.category }}</el-descriptions-item>
          <el-descriptions-item label="课程难度">{{ detailRow.difficulty || '—' }}</el-descriptions-item>
          <el-descriptions-item label="授课教练">{{ detailRow.coachName }}</el-descriptions-item>
          <el-descriptions-item label="上课场地">{{ detailRow.venueName }}</el-descriptions-item>
          <el-descriptions-item label="上课时间" :span="2">
            {{ formatFullDateTime(detailRow.startTime) }} - {{ formatTime(detailRow.endTime) }}
            （{{ relativeDay(detailRow.startTime) }}，{{ durationMinutes(detailRow) }} 分钟）
          </el-descriptions-item>
          <el-descriptions-item label="消耗热量">{{ detailRow.calories }} 千卡</el-descriptions-item>
          <el-descriptions-item label="剩余名额">
            {{ detailRow.bookedCount }} / {{ detailRow.capacity }}（余位 {{ detailRow.availableSeats }} 个）
          </el-descriptions-item>
          <el-descriptions-item label="当前状态" :span="2">
            <ClassAvailability :row="detailRow" />
          </el-descriptions-item>
          <el-descriptions-item label="课程描述" :span="2">
            {{ detailRow.description || '暂无课程描述' }}
          </el-descriptions-item>
          <el-descriptions-item label="注意事项" :span="2">
            <div>1. 请提前 10 分钟到达场地签到，迟到超过 15 分钟将无法入场。</div>
            <div>2. 请穿着适合运动的服装与鞋子，根据自身状况适度训练。</div>
            <div>3. 如无法参加，请尽早在“我的预约”中取消，释放名额。</div>
          </el-descriptions-item>
        </el-descriptions>
      </template>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="detailVisible = false">关闭</el-button>
          <el-button
            v-if="detailRow && canBook(detailRow)"
            type="primary"
            :loading="bookingId === detailRow.id"
            @click="book(detailRow)"
          >
            立即预约
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.session-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr)); gap:15px; min-height:120px; }
.session-grid .el-empty { grid-column:1/-1; }
.session { display:flex; flex-direction:column; padding:18px; border:1px solid var(--rule); border-radius:13px; }
.session-heading, .session p, .session-actions,.session-seats { display:flex; gap:9px; align-items:center; }
.session-heading { margin-bottom:16px; }
.session-icon { flex:none; width:43px; height:43px; border-radius:12px; background:#dff5eb; color:var(--green); display:grid; place-items:center; }
.session:nth-child(3n+2) .session-icon { color:#a2581e; background:#fdf0de; }
.session:nth-child(3n) .session-icon { color:#6352af; background:#eeebfc; }
.session h3 { margin:0 0 3px; font-size:16px; }
.session-heading span, .session-seats { color:var(--muted); font-size:12px; }
.session p { margin:0 0 9px; color:#3d514c; font-size:13px; }
.session p svg { color:#667873; }
.session-seats { justify-content:space-between; margin-top:auto; padding:6px 0 10px; }
.session-actions { margin-top:18px; }
.session-actions .el-button { flex:1; margin:0; }
@media (max-width:520px) {
  .session { padding:14px; }
  .toolbar .spacer { display:none; }
  .toolbar .muted { margin-left:auto; }
}

.small {
  font-size: 12px;
  line-height: 1.6;
}

</style>
