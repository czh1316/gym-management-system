<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import StatusBadge from '@/components/StatusBadge.vue'
import { dayjs, formatDate, formatTimeRange } from '@/utils/format'

const activeTab = ref('class')

function createTabState() {
  return {
    scope: 'upcoming',
    page: 1,
    pageSize: 10,
    rows: [],
    total: 0,
    loading: false,
    error: '',
  }
}

const tabs = reactive({
  class: createTabState(),
  coach: createTabState(),
})

const current = computed(() => tabs[activeTab.value])

async function loadTab(key) {
  const state = tabs[key]
  if (!state) return
  state.loading = true
  state.error = ''
  try {
    const url = key === 'class' ? '/api/member/class-bookings' : '/api/member/coach-bookings'
    const result = await http.get(url, {
      params: {
        scope: state.scope,
        page: state.page,
        pageSize: state.pageSize,
      },
    })
    state.rows = result?.items || []
    state.total = result?.total || 0
  } catch (err) {
    state.error = err?.message || '预约记录加载失败'
  } finally {
    state.loading = false
  }
}

function loadActive() {
  loadTab(activeTab.value)
}

function onTabChange(name) {
  loadTab(name || activeTab.value)
}

function onScopeChange() {
  current.value.page = 1
  loadActive()
}

function onPageChange(page) {
  current.value.page = page
  loadActive()
}

function canCancel(row) {
  return row.status === 'CONFIRMED' && dayjs(row.startTime).isAfter(dayjs())
}

const cancellingId = ref(null)

async function cancelBooking(row) {
  try {
    await ElMessageBox.confirm(
      `确定取消「${row.itemName}」（${formatDate(row.startTime)} ${formatTimeRange(row.startTime, row.endTime)}）的预约吗？取消后名额将被释放。`,
      '取消预约',
      { confirmButtonText: '确定取消', cancelButtonText: '再想想', type: 'warning' },
    )
  } catch {
    return
  }
  const key = activeTab.value
  const state = tabs[key]
  cancellingId.value = row.id
  try {
    const url =
      key === 'class'
        ? `/api/member/class-bookings/${row.id}/cancel`
        : `/api/member/coach-bookings/${row.id}/cancel`
    await http.post(url)
    ElMessage.success('预约已取消')
    if (state.page > 1 && state.rows.length === 1) state.page -= 1
    await loadTab(key)
  } catch {
    // 错误已由全局提示；刷新以展示最新状态
    await loadTab(key)
  } finally {
    cancellingId.value = null
  }
}

onMounted(() => {
  tabs.class.loading = true
  loadTab('class')
})
</script>

<template>
  <div class="page">
    <el-card shadow="never">
      <el-tabs v-model="activeTab" @tab-change="onTabChange">
        <el-tab-pane label="团课预约" name="class" />
        <el-tab-pane label="私教预约" name="coach" />
      </el-tabs>

      <div class="toolbar">
        <el-radio-group v-model="current.scope" @change="onScopeChange">
          <el-radio-button value="upcoming">即将开始</el-radio-button>
          <el-radio-button value="history">历史</el-radio-button>
        </el-radio-group>
      </div>

      <div v-if="current.error" class="mb-12">
        <el-alert :title="`加载失败：${current.error}`" type="error" :closable="false" show-icon />
        <el-button type="primary" class="mt-12" @click="loadActive">重试</el-button>
      </div>

      <el-table
        v-loading="current.loading"
        :data="current.rows"
        border
        style="width: 100%"
        :empty-text="current.scope === 'upcoming' ? '暂无即将开始的预约' : '暂无历史预约'"
      >
        <el-table-column prop="itemName" label="课程 / 项目" min-width="190" show-overflow-tooltip />
        <el-table-column prop="coachName" label="教练" width="100" />
        <el-table-column label="时间" min-width="200">
          <template #default="{ row }">{{ formatDate(row.startTime) }} {{ formatTimeRange(row.startTime, row.endTime) }}</template>
        </el-table-column>
        <el-table-column label="场地" min-width="130">
          <template #default="{ row }">{{ row.venueName || '—' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <StatusBadge kind="booking" :status="row.status" />
          </template>
        </el-table-column>
        <el-table-column prop="bookingNo" label="预约编号" min-width="180" show-overflow-tooltip />
        <el-table-column label="操作" width="110" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="canCancel(row)"
              link
              type="danger"
              :loading="cancellingId === row.id"
              @click="cancelBooking(row)"
            >
              取消预约
            </el-button>
            <span v-else class="muted">—</span>
          </template>
        </el-table-column>
      </el-table>

      <div class="table-pager">
        <el-pagination
          background
          layout="total, prev, pager, next"
          :total="current.total"
          :page-size="current.pageSize"
          :current-page="current.page"
          @current-change="onPageChange"
        />
      </div>
    </el-card>
  </div>
</template>
