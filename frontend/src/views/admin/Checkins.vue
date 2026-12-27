<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import { formatDateTime, formatFullDateTime, formatNumber } from '@/utils/format'
import { CHECKIN_TYPE, INTENSITY } from '@/utils/constants'

const summary = ref(null)
const summaryLoading = ref(false)
const summaryError = ref(false)

const rows = ref([])
const total = ref(0)
const loading = ref(false)
const loadError = ref(false)
const query = reactive({ keyword: '', venueId: '', type: '', page: 1, pageSize: 10 })
const dateRange = ref([])

const venueOptions = ref([])
const detailVisible = ref(false)
const detailRow = ref(null)

const s = computed(() => summary.value || {})

function cleanParams(source) {
  const params = {}
  Object.entries(source).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) params[key] = value
  })
  return params
}

function buildParams() {
  const params = cleanParams(query)
  if (dateRange.value && dateRange.value.length === 2) {
    params.startDate = dateRange.value[0]
    params.endDate = dateRange.value[1]
  }
  return params
}

async function loadSummary() {
  summaryLoading.value = true
  summaryError.value = false
  try {
    summary.value = await http.get('/api/admin/checkins/summary')
  } catch {
    summaryError.value = true
  } finally {
    summaryLoading.value = false
  }
}

async function loadVenueOptions() {
  try {
    venueOptions.value = (await http.get('/api/admin/venues/options')) || []
  } catch {
    venueOptions.value = []
  }
}

async function load() {
  loading.value = true
  loadError.value = false
  try {
    const res = await http.get('/api/admin/checkins', { params: buildParams() })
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

async function refresh() {
  await Promise.all([loadSummary(), load()])
}

function search() {
  query.page = 1
  load()
}

function resetQuery() {
  query.keyword = ''
  query.venueId = ''
  query.type = ''
  query.page = 1
  dateRange.value = []
  load()
}

function onPageChange(page) {
  query.page = page
  load()
}

function equipmentText(row) {
  const names = (row.equipment || []).map((item) => item.name)
  return names.length ? names.join('、') : '—'
}

function openDetail(row) {
  detailRow.value = row
  detailVisible.value = true
}

onMounted(() => {
  loadSummary()
  loadVenueOptions()
  load()
})
</script>

<template>
  <div class="page">
    <PageHeader title="打卡记录" subtitle="查看会员打卡汇总与明细，支持按关键词、场地、类型和日期范围筛选">
      <template #actions>
        <el-button :loading="loading || summaryLoading" @click="refresh">刷新</el-button>
      </template>
    </PageHeader>

    <div v-loading="summaryLoading" class="summary-block">
      <el-alert
        v-if="summaryError"
        class="mb-16"
        type="error"
        :closable="false"
        show-icon
        title="打卡汇总加载失败，请检查网络后重试"
      >
        <el-button link type="primary" @click="loadSummary">重新加载</el-button>
      </el-alert>

      <div v-if="summary" class="stat-row">
        <StatCard label="今日打卡" :value="formatNumber(s.todayCount)" suffix="次" hint="今日 00:00 起" />
        <StatCard label="近 7 天打卡" :value="formatNumber(s.weekCount)" suffix="次" hint="含今日，近 7 天" />
        <StatCard label="本月打卡" :value="formatNumber(s.monthCount)" suffix="次" hint="本月 1 日起" />
        <StatCard label="平均时长" :value="s.avgDuration ?? 0" suffix="分钟" hint="全部打卡平均时长" />
        <StatCard label="打卡会员数" :value="formatNumber(s.uniqueMembers)" suffix="人" hint="累计去重打卡会员" />
      </div>

      <EmptyState
        v-else-if="!summaryLoading && !summaryError"
        title="暂无打卡汇总数据"
        description="暂无可展示的打卡汇总，请稍后重试"
      />
    </div>

    <el-card shadow="never" class="mt-16">
      <template #header>
        <div class="card-head">
          <span class="card-title">打卡明细</span>
          <span class="card-sub">共 {{ total }} 条</span>
        </div>
      </template>

      <el-alert
        v-if="loadError"
        class="mb-12"
        type="error"
        :closable="false"
        show-icon
        title="打卡记录加载失败，请检查网络后重试"
      >
        <el-button link type="primary" @click="load">重新加载</el-button>
      </el-alert>

      <div class="toolbar">
        <el-input
          v-model="query.keyword"
          placeholder="会员姓名 / 会员号"
          clearable
          style="width: 190px"
          @keyup.enter="search"
        />
        <el-select v-model="query.venueId" placeholder="全部场地" clearable style="width: 150px">
          <el-option v-for="venue in venueOptions" :key="venue.id" :label="venue.name" :value="venue.id" />
        </el-select>
        <el-select v-model="query.type" placeholder="全部类型" clearable style="width: 130px">
          <el-option v-for="(label, key) in CHECKIN_TYPE" :key="key" :label="label" :value="key" />
        </el-select>
        <el-date-picker
          v-model="dateRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          format="YYYY-MM-DD"
          range-separator="至"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          style="width: 260px"
        />
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="resetQuery">重置</el-button>
      </div>

      <el-table v-loading="loading" :data="rows" border stripe empty-text="暂无打卡记录" style="width: 100%">
        <el-table-column label="会员" min-width="112">
          <template #default="{ row }">
            <div>{{ row.memberName }}</div>
            <div class="cell-sub">{{ row.memberNo }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="venueName" label="场地" min-width="112" show-overflow-tooltip />
        <el-table-column label="类型" width="88">
          <template #default="{ row }">{{ CHECKIN_TYPE[row.checkinType] || row.checkinType }}</template>
        </el-table-column>
        <el-table-column label="打卡时间" width="112">
          <template #default="{ row }">{{ formatDateTime(row.checkinTime) }}</template>
        </el-table-column>
        <el-table-column label="时长" width="80">
          <template #default="{ row }">{{ row.durationMinutes }} 分钟</template>
        </el-table-column>
        <el-table-column label="强度" width="72">
          <template #default="{ row }">{{ INTENSITY[row.intensity] || row.intensity }}</template>
        </el-table-column>
        <el-table-column label="消耗" width="86">
          <template #default="{ row }">{{ row.calories }} 千卡</template>
        </el-table-column>
        <el-table-column label="使用器械" min-width="180" show-overflow-tooltip>
          <template #default="{ row }">{{ equipmentText(row) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="68" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openDetail(row)">详情</el-button>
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

    <el-dialog v-model="detailVisible" title="打卡详情" width="640px">
      <template v-if="detailRow">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="会员">{{ detailRow.memberName }}</el-descriptions-item>
          <el-descriptions-item label="会员号">{{ detailRow.memberNo }}</el-descriptions-item>
          <el-descriptions-item label="打卡场地">{{ detailRow.venueName }}</el-descriptions-item>
          <el-descriptions-item label="打卡类型">
            {{ CHECKIN_TYPE[detailRow.checkinType] || detailRow.checkinType }}
          </el-descriptions-item>
          <el-descriptions-item label="打卡时间">{{ formatFullDateTime(detailRow.checkinTime) }}</el-descriptions-item>
          <el-descriptions-item label="运动时长">{{ detailRow.durationMinutes }} 分钟</el-descriptions-item>
          <el-descriptions-item label="运动强度">
            {{ INTENSITY[detailRow.intensity] || detailRow.intensity }}
          </el-descriptions-item>
          <el-descriptions-item label="消耗热量">{{ detailRow.calories }} 千卡</el-descriptions-item>
          <el-descriptions-item label="使用器械" :span="2">
            <template v-if="detailRow.equipment && detailRow.equipment.length">
              <el-tag
                v-for="item in detailRow.equipment"
                :key="item.id"
                size="small"
                type="info"
                disable-transitions
                class="equip-tag"
              >
                {{ item.name }}
              </el-tag>
            </template>
            <span v-else class="muted">未使用器械</span>
          </el-descriptions-item>
          <el-descriptions-item label="备注" :span="2">{{ detailRow.note || '—' }}</el-descriptions-item>
        </el-descriptions>
      </template>
      <template #footer>
        <div class="dialog-footer">
          <el-button type="primary" @click="detailVisible = false">关闭</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.summary-block {
  min-height: 130px;
}
.stat-row {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}
.stat-row > * {
  flex: 1 1 170px;
  min-width: 0;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.card-title {
  font-size: 14px;
  font-weight: 600;
  color: #303133;
}
.card-sub {
  font-size: 12px;
  color: #909399;
}
.cell-sub {
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.5;
  color: #909399;
}
.equip-tag {
  margin: 0 6px 6px 0;
}
</style>
