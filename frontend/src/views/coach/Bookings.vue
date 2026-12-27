<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { dayjs, formatDate, formatFullDateTime, formatTimeRange, relativeDay } from '@/utils/format'

const loading = ref(true)
const error = ref('')
const rows = ref([])
const total = ref(0)

const query = reactive({
  type: 'ALL',
  scope: 'upcoming',
  page: 1,
  pageSize: 10,
})

const emptyText = computed(() => {
  if (query.scope === 'history') return '暂无历史预约'
  if (query.scope === 'upcoming') return '暂无即将开始的预约'
  return '暂无预约记录'
})

function typeLabel(type) {
  return type === 'COACH' ? '私教' : '团课'
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const result = await http.get('/api/coach/bookings', {
      params: {
        type: query.type,
        scope: query.scope,
        page: query.page,
        pageSize: query.pageSize,
      },
    })
    rows.value = result?.items || []
    total.value = result?.total || 0
  } catch (err) {
    error.value = err?.message || '预约列表加载失败'
  } finally {
    loading.value = false
  }
}

function search() {
  query.page = 1
  load()
}

function onTypeChange(name) {
  query.type = name || query.type
  query.page = 1
  load()
}

function onPageChange(page) {
  query.page = page
  load()
}

// ---------- 预约详情（只读） ----------
const detailVisible = ref(false)
const detailRow = ref(null)

function openDetail(row) {
  detailRow.value = row
  detailVisible.value = true
}

function closeDetail() {
  detailVisible.value = false
}

onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader
      title="预约排期"
      subtitle="查看我的私教预约与所授团课的学员预约，支持按类型与时间范围筛选"
    />

    <div v-if="error" class="mb-16">
      <el-alert :title="`加载失败：${error}`" type="error" :closable="false" show-icon />
      <el-button type="primary" class="mt-12" @click="load">重新加载</el-button>
    </div>

    <el-card shadow="never">
      <el-tabs v-model="query.type" @tab-change="onTypeChange">
        <el-tab-pane label="全部" name="ALL" />
        <el-tab-pane label="私教" name="COACH" />
        <el-tab-pane label="团课" name="CLASS" />
      </el-tabs>

      <div class="toolbar">
        <el-radio-group v-model="query.scope" @change="search">
          <el-radio-button value="upcoming">即将开始</el-radio-button>
          <el-radio-button value="history">历史</el-radio-button>
          <el-radio-button value="all">全部</el-radio-button>
        </el-radio-group>
        <span class="spacer"></span>
        <span class="muted small">共 {{ total }} 条预约</span>
      </div>

      <el-table
        v-loading="loading"
        :data="rows"
        border
        stripe
        style="width: 100%"
        :empty-text="emptyText"
      >
        <el-table-column label="学员" min-width="130">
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
        <el-table-column label="项目" min-width="190">
          <template #default="{ row }">
            <div>{{ row.itemName }}</div>
            <div v-if="row.category" class="muted small">{{ row.category }}</div>
          </template>
        </el-table-column>
        <el-table-column label="时间" min-width="200">
          <template #default="{ row }">
            <div>{{ formatDate(row.startTime) }} {{ formatTimeRange(row.startTime, row.endTime) }}</div>
            <div class="muted small">{{ relativeDay(row.startTime) }}</div>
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
        <el-table-column label="操作" width="90" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openDetail(row)">查看</el-button>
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
      title="预约详情"
      width="660px"
      :close-on-click-modal="false"
      @closed="detailRow = null"
    >
      <template v-if="detailRow">
        <el-descriptions :column="2" border>
          <el-descriptions-item label="预约编号" :span="2">
            {{ detailRow.bookingNo }}
          </el-descriptions-item>
          <el-descriptions-item label="预约类型">
            <el-tag :type="detailRow.type === 'COACH' ? 'warning' : 'primary'" size="small">
              {{ typeLabel(detailRow.type) }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="预约状态">
            <StatusBadge kind="booking" :status="detailRow.status" />
          </el-descriptions-item>
          <el-descriptions-item label="学员">
            {{ detailRow.memberName }}（{{ detailRow.memberNo }}）
          </el-descriptions-item>
          <el-descriptions-item label="联系电话">
            {{ detailRow.memberPhone || '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="项目" :span="2">
            {{ detailRow.itemName }}
          </el-descriptions-item>
          <el-descriptions-item label="教练">{{ detailRow.coachName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="场地">{{ detailRow.venueName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="开始时间">
            {{ formatFullDateTime(detailRow.startTime) }}
          </el-descriptions-item>
          <el-descriptions-item label="结束时间">
            {{ formatFullDateTime(detailRow.endTime) }}
          </el-descriptions-item>
          <el-descriptions-item label="预约创建时间" :span="2">
            {{ formatFullDateTime(detailRow.createdAt) }}
          </el-descriptions-item>
          <el-descriptions-item label="训练目标" :span="2">
            {{ detailRow.focus || '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="备注" :span="2">
            {{ detailRow.note || '—' }}
          </el-descriptions-item>
        </el-descriptions>
        <div class="form-tip">预约详情为只读信息；如需调整或取消，请由学员在会员端操作或联系管理员。</div>
      </template>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="closeDetail">关闭</el-button>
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
</style>
