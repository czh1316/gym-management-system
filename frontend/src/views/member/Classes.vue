<script setup>
import ClassAvailability from './ClassAvailability.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import { CLASS_CATEGORIES } from '@/utils/constants'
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
        <el-segmented v-model="layout" :options="['表格', '卡片']" aria-label="课程视图" />
      </div>

      <div v-if="layout === '卡片'" v-loading="loading" class="session-grid">
        <el-empty v-if="!loading && !rows.length" :description="emptyText" />
        <el-card v-for="row in rows" :key="row.id" class="session" shadow="never">
          <template #header>
            <div class="card-head">
              <el-text tag="b">{{ row.name }}</el-text>
              <ClassAvailability :row="row" />
            </div>
          </template>
          <el-descriptions :column="1">
            <el-descriptions-item label="时间">
              {{ formatDate(row.startTime, 'MM-DD') }} {{ formatTimeRange(row.startTime, row.endTime) }}
            </el-descriptions-item>
            <el-descriptions-item label="教练">{{ row.coachName }}</el-descriptions-item>
            <el-descriptions-item label="场地">{{ row.venueName }}</el-descriptions-item>
            <el-descriptions-item>余位 {{ row.availableSeats }} 个</el-descriptions-item>
          </el-descriptions>
          <el-space wrap>
            <el-button @click="openDetail(row)">查看详情</el-button>
            <el-button v-if="canBook(row)" type="primary" :loading="bookingId === row.id" @click="book(row)">立即预约</el-button>
          </el-space>
        </el-card>
      </div>
      <el-table v-else
        v-loading="loading"
        :data="rows"
        border
        style="width: 100%"
        :empty-text="emptyText"
      >
        <el-table-column prop="name" label="课程" min-width="170" show-overflow-tooltip />
        <el-table-column prop="category" label="分类" width="110" />
        <el-table-column prop="coachName" label="教练" width="90" />
        <el-table-column prop="venueName" label="场地" min-width="120" />
        <el-table-column label="时间" min-width="200">
          <template #default="{ row }">{{ formatDate(row.startTime) }} {{ formatTimeRange(row.startTime, row.endTime) }}</template>
        </el-table-column>
        <el-table-column prop="availableSeats" label="余位" width="78" />
        <el-table-column label="状态" width="112">
          <template #default="{ row }">
            <ClassAvailability :row="row" />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="170" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDetail(row)">查看详情</el-button>
            <el-button
              v-if="canBook(row)"
              link
              type="primary"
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
            {{ detailRow.availableSeats }} / {{ detailRow.capacity }}
          </el-descriptions-item>
          <el-descriptions-item label="当前状态" :span="2">
            <ClassAvailability :row="detailRow" />
          </el-descriptions-item>
          <el-descriptions-item label="课程描述" :span="2">
            {{ detailRow.description || '暂无课程描述' }}
          </el-descriptions-item>
          <el-descriptions-item label="注意事项" :span="2">
            请提前 10 分钟签到，迟到超过 15 分钟无法入场。无法参加时请在“我的预约”中取消。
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
.session-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
  gap: 16px;
  min-height: 120px;
}
.session-grid .el-empty {
  grid-column: 1 / -1;
}
.session {
  min-width: 0;
}
.card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
</style>
