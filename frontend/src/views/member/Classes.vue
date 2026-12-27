<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import { CLASS_CATEGORIES } from '@/utils/constants'
import {
  dayjs,
  formatDate,
  formatFullDateTime,
  formatTime,
  formatTimeRange,
  relativeDay,
} from '@/utils/format'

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

function isFull(row) {
  return row.status === 'FULL' || Number(row.availableSeats) <= 0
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
    <PageHeader title="课程预约" subtitle="浏览未来团课，选择合适的时间预约，冲突与满员状态实时展示" />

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

      <el-table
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
            <div class="tag-row">
              <el-tag v-if="row.booked" type="success" size="small">已预约</el-tag>
              <el-tag v-if="row.conflict && !row.booked" type="warning" size="small">时间冲突</el-tag>
              <el-tag v-if="isFull(row)" type="info" size="small">已满</el-tag>
              <el-tag
                v-if="!row.booked && !row.conflict && !isFull(row)"
                type="primary"
                size="small"
              >
                可预约
              </el-tag>
            </div>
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
        <el-descriptions :column="2" border>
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
            <div class="tag-row">
              <el-tag v-if="detailRow.booked" type="success" size="small">已预约</el-tag>
              <el-tag v-if="detailRow.conflict && !detailRow.booked" type="warning" size="small">
                时间冲突
              </el-tag>
              <el-tag v-if="isFull(detailRow)" type="info" size="small">已满</el-tag>
              <el-tag
                v-if="!detailRow.booked && !detailRow.conflict && !isFull(detailRow)"
                type="primary"
                size="small"
              >
                可预约
              </el-tag>
            </div>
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
.small {
  font-size: 12px;
  line-height: 1.6;
}
.tag-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
