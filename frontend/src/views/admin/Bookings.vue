<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { formatDateTime, formatFullDateTime, formatTime, dayjs } from '@/utils/format'
import { BOOKING_STATUS } from '@/utils/constants'

const TYPE_LABEL = { CLASS: '团课', COACH: '私教' }

const route = useRoute()
const rows = ref([])
const total = ref(0)
const loading = ref(false)
const loadError = ref(false)
const initialKeyword = typeof route.query.keyword === 'string' ? route.query.keyword : ''
const query = reactive({ type: 'ALL', status: '', scope: 'all', keyword: initialKeyword, page: 1, pageSize: 10 })

const detailVisible = ref(false)
const detailRow = ref(null)

function cleanParams(source) {
  const params = {}
  Object.entries(source).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) params[key] = value
  })
  return params
}

async function load() {
  loading.value = true
  loadError.value = false
  try {
    const res = await http.get('/api/admin/bookings', { params: cleanParams(query) })
    rows.value = res.items || []
    total.value = res.total || 0
    if (rows.value.length === 0 && total.value > 0 && query.page > 1) {
      query.page = Math.max(1, Math.ceil(total.value / query.pageSize))
      loading.value = false
      return load()
    }
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

function search() {
  query.page = 1
  load()
}

function onTypeChange() {
  query.page = 1
  load()
}

function resetQuery() {
  query.type = 'ALL'
  query.status = ''
  query.scope = 'all'
  query.keyword = ''
  query.page = 1
  load()
}

function onPageChange(page) {
  query.page = page
  load()
}

function canCancel(row) {
  return row.status === 'CONFIRMED' && dayjs(row.startTime).isAfter(dayjs())
}

function openDetail(row) {
  detailRow.value = row
  detailVisible.value = true
}

async function cancelBooking(row) {
  const typeLabel = TYPE_LABEL[row.type] || '预约'
  try {
    await ElMessageBox.confirm(
      `确定取消${typeLabel}预约「${row.itemName}」吗？会员：${row.memberName}，开始时间：${formatDateTime(row.startTime)}。取消后名额将被释放，且不可恢复。`,
      `取消${typeLabel}预约`,
      { type: 'warning', confirmButtonText: '确定取消', cancelButtonText: '再想想' },
    )
  } catch {
    return
  }
  try {
    const url =
      row.type === 'CLASS'
        ? `/api/admin/class-bookings/${row.id}/cancel`
        : `/api/admin/coach-bookings/${row.id}/cancel`
    await http.post(url, null)
    ElMessage.success('预约已取消，名额已释放')
    detailVisible.value = false
    await load()
  } catch {
    // 仅未来且已确认的预约可取消，错误已由 http 拦截器提示
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader title="预约管理" subtitle="查看团课与私教预约，按类型、状态、时间范围筛选，取消未来已确认预约">
      <template #actions>
        <el-button :loading="loading" @click="load">刷新</el-button>
      </template>
    </PageHeader>

    <el-card shadow="never">
      <el-alert
        v-if="loadError"
        class="mb-12"
        type="error"
        :closable="false"
        show-icon
        title="预约列表加载失败，请检查网络后重试"
      >
        <el-button link type="primary" @click="load">重新加载</el-button>
      </el-alert>

      <div class="toolbar">
        <el-radio-group v-model="query.type" @change="onTypeChange">
          <el-radio-button value="ALL">全部</el-radio-button>
          <el-radio-button value="CLASS">团课</el-radio-button>
          <el-radio-button value="COACH">私教</el-radio-button>
        </el-radio-group>
        <el-select v-model="query.status" placeholder="全部状态" clearable style="width: 130px">
          <el-option v-for="(info, key) in BOOKING_STATUS" :key="key" :label="info.label" :value="key" />
        </el-select>
        <el-select v-model="query.scope" placeholder="时间范围" style="width: 130px">
          <el-option label="全部时间" value="all" />
          <el-option label="即将开始" value="upcoming" />
          <el-option label="历史记录" value="history" />
        </el-select>
        <el-input
          v-model="query.keyword"
          placeholder="预约号 / 会员 / 教练 / 课程"
          clearable
          style="width: 240px"
          @keyup.enter="search"
        />
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="resetQuery">重置</el-button>
      </div>

      <el-table v-loading="loading" :data="rows" border stripe empty-text="暂无预约记录" style="width: 100%">
        <el-table-column prop="bookingNo" label="预约号" min-width="158" show-overflow-tooltip />
        <el-table-column label="类型" width="76">
          <template #default="{ row }">
            <el-tag size="small" :type="row.type === 'CLASS' ? 'primary' : 'info'" disable-transitions>
              {{ TYPE_LABEL[row.type] || row.type }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="会员" min-width="106">
          <template #default="{ row }">
            <div>{{ row.memberName }}</div>
            <div class="cell-sub">{{ row.memberNo }}</div>
          </template>
        </el-table-column>
        <el-table-column label="项目" min-width="130" show-overflow-tooltip>
          <template #default="{ row }">
            <div>{{ row.itemName }}</div>
            <div v-if="row.focus || row.category" class="cell-sub">{{ row.focus || row.category }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="coachName" label="教练" width="80" show-overflow-tooltip />
        <el-table-column label="场地" min-width="100" show-overflow-tooltip>
          <template #default="{ row }">{{ row.venueName || '—' }}</template>
        </el-table-column>
        <el-table-column label="开始时间" width="112">
          <template #default="{ row }">
            <div>{{ formatDateTime(row.startTime) }}</div>
            <div class="cell-sub">至 {{ formatTime(row.endTime) }}</div>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="82">
          <template #default="{ row }"><StatusBadge :status="row.status" kind="booking" /></template>
        </el-table-column>
        <el-table-column label="操作" width="128" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openDetail(row)">详情</el-button>
            <el-button v-if="canCancel(row)" link type="warning" size="small" @click="cancelBooking(row)">
              取消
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

    <el-dialog v-model="detailVisible" title="预约详情" width="680px">
      <template v-if="detailRow">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="预约号" :span="2">{{ detailRow.bookingNo }}</el-descriptions-item>
          <el-descriptions-item label="预约类型">
            <el-tag size="small" :type="detailRow.type === 'CLASS' ? 'primary' : 'info'" disable-transitions>
              {{ TYPE_LABEL[detailRow.type] || detailRow.type }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="预约状态">
            <StatusBadge :status="detailRow.status" kind="booking" />
          </el-descriptions-item>
          <el-descriptions-item label="会员">{{ detailRow.memberName }}</el-descriptions-item>
          <el-descriptions-item label="会员号">{{ detailRow.memberNo }}</el-descriptions-item>
          <el-descriptions-item label="手机号">{{ detailRow.memberPhone || '—' }}</el-descriptions-item>
          <el-descriptions-item label="项目">{{ detailRow.itemName }}</el-descriptions-item>
          <el-descriptions-item label="课程分类">{{ detailRow.category || '—' }}</el-descriptions-item>
          <el-descriptions-item label="教练">{{ detailRow.coachName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="场地">{{ detailRow.venueName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="开始时间">{{ formatFullDateTime(detailRow.startTime) }}</el-descriptions-item>
          <el-descriptions-item label="结束时间">{{ formatFullDateTime(detailRow.endTime) }}</el-descriptions-item>
          <el-descriptions-item label="训练目标" :span="2">{{ detailRow.focus || '—' }}</el-descriptions-item>
          <el-descriptions-item label="备注" :span="2">{{ detailRow.note || '—' }}</el-descriptions-item>
          <el-descriptions-item label="下单时间" :span="2">
            {{ formatFullDateTime(detailRow.createdAt) }}
          </el-descriptions-item>
        </el-descriptions>
      </template>
      <template #footer>
        <div class="dialog-footer">
          <el-button
            v-if="detailRow && canCancel(detailRow)"
            type="warning"
            plain
            @click="cancelBooking(detailRow)"
          >
            取消预约
          </el-button>
          <el-button type="primary" @click="detailVisible = false">关闭</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.cell-sub {
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.5;
  color: #909399;
}
</style>
