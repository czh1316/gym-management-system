<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Refresh } from '@element-plus/icons-vue'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import { formatNumber, percent } from '@/utils/format'
import ReportTable from './ReportTable.vue'
import InsightChart from './InsightChart.vue'

const DAY_OPTIONS = [7, 30, 90]
const charts = [
  { kind: 'attendanceTrend', title: '每日打卡与出勤率' },
  { kind: 'popularEquipment', title: '热门器械使用分布' },
  { kind: 'revenueTrend', title: '月度收支与利润', monthly: true },
  { kind: 'memberGrowth', title: '会员增长趋势', monthly: true },
]
const reports = [
  { kind: 'popularClasses', label: '热门课程' },
  { kind: 'popularEquipment', label: '热门器械' },
  { kind: 'cardSales', label: '会员卡销售' },
  { kind: 'revenueTrend', label: '近 6 个月收支' },
  { kind: 'memberGrowth', label: '近 6 个月会员增长' },
]

const days = ref(30)
const loading = ref(false)
const loadError = ref(false)
const data = ref(null)
let requestSeq = 0

const overview = computed(() => data.value?.overview || {})
const range = computed(() => data.value?.range)
const dailyAttendance = computed(() => [...(data.value?.attendanceTrend || [])].reverse())
const peakCheckins = computed(() => Math.max(1, ...(data.value?.weekdayDistribution || []).map(row => row.count)))
const profitMargin = computed(() => {
  const income = Number(overview.value.income || 0)
  return income ? percent(overview.value.profit / income * 100, 1) : '—'
})

async function load(force = false) {
  const seq = ++requestSeq
  loading.value = true
  loadError.value = false
  try {
    const res = await http.get('/api/admin/analytics', { params: { days: days.value, refresh: force || undefined } })
    if (seq !== requestSeq) return
    data.value = res
    if (force) ElMessage.success('数据已刷新')
  } catch {
    if (seq === requestSeq) {
      loadError.value = true
      data.value = null
    }
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader>
      <template #actions>
        <el-radio-group v-model="days" aria-label="统计区间" @change="load()"
          :title="range ? `${range.startDate} 至 ${range.endDate}` : ''">
          <el-radio-button v-for="d in DAY_OPTIONS" :key="d" :value="d">近 {{ d }} 天</el-radio-button>
        </el-radio-group>
        <el-button :icon="Refresh" :loading="loading" @click="load(true)">刷新</el-button>
        <el-button type="primary" @click="$router.push({ path: '/admin/assistant', query: { days } })">AI 分析本期</el-button>
      </template>
    </PageHeader>

    <div v-loading="loading" class="page-body">
      <el-alert v-if="loadError" class="mb-16" type="error" :closable="false" show-icon title="分析数据加载失败">
        <el-button link type="primary" @click="load()">重新加载</el-button>
      </el-alert>

      <template v-if="data">
        <el-row :gutter="16" class="mb-16">
          <el-col :span="12" :md="6">
            <StatCard label="当前会员" icon="users" :value="formatNumber(overview.totalMembers)" suffix="人"
              :title="`活跃会员 ${overview.activeMembers} 人`" />
          </el-col>
          <el-col :span="12" :md="6">
            <StatCard label="新增会员" icon="user-circle" :value="formatNumber(overview.newMembers)" suffix="人" />
          </el-col>
          <el-col :span="12" :md="6">
            <StatCard label="打卡人次" icon="fingerprint" :value="formatNumber(overview.totalCheckins)"
              :title="`平均时长 ${overview.avgDuration} 分钟`" />
          </el-col>
          <el-col :span="12" :md="6">
            <StatCard label="出勤率" icon="activity" :value="Number(overview.attendanceRate ?? 0).toFixed(1)" suffix="%"
              :title="`到店 ${overview.uniqueAttendees} 人，活跃 ${overview.activeMembers} 人`" />
          </el-col>
          <el-col :span="12" :md="6">
            <StatCard label="有效预约" icon="calendar-check" :value="formatNumber(overview.totalBookings)" suffix="次"
              :title="`团课 ${overview.classBookings} 次，私教 ${overview.coachBookings} 次`" />
          </el-col>
          <el-col :span="12" :md="6">
            <StatCard label="收入" icon="wallet" prefix="¥" :value="formatNumber(overview.income)" />
          </el-col>
          <el-col :span="12" :md="6">
            <StatCard label="支出" icon="receipt-2" prefix="¥" :value="formatNumber(overview.expense)" />
          </el-col>
          <el-col :span="12" :md="6">
            <StatCard label="利润" icon="trending-up" prefix="¥" :value="formatNumber(overview.profit)"
              :title="`利润率 ${profitMargin}`" />
          </el-col>
        </el-row>

        <el-row :gutter="16" class="mb-16">
          <el-col v-for="chart in charts" :key="chart.kind" :span="24" :lg="12">
            <InsightChart :kind="chart.kind" :title="chart.title" :rows="data[chart.kind]"
              :period="chart.monthly ? '近 6 个月' : '近 ' + range.days + ' 天'" />
          </el-col>
        </el-row>

        <el-row :gutter="16" class="mb-16">
          <el-col :span="24" :lg="14">
            <el-card shadow="never" header="每日出勤">
              <el-table :key="range?.days" data-report="attendanceTrend" :data="dailyAttendance" border :max-height="321">
                <el-table-column prop="date" label="日期" width="122" />
                <el-table-column prop="checkins" label="打卡人次" min-width="94" align="right" />
                <el-table-column prop="uniqueMembers" label="到店人数" min-width="94" align="right" />
                <el-table-column label="出勤率" min-width="144">
                  <template #default="{ row }">
                    <el-progress :percentage="Math.min(100, row.attendanceRate)">
                      {{ percent(row.attendanceRate, 1) }}
                    </el-progress>
                  </template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>
          <el-col :span="24" :lg="10">
            <el-card shadow="never" header="按星期统计打卡">
              <el-table data-report="weekdayDistribution" :data="data.weekdayDistribution" border>
                <el-table-column prop="weekday" label="星期" width="78" />
                <el-table-column label="打卡人次" min-width="148">
                  <template #default="{ row }">
                    <el-progress :percentage="row.count / peakCheckins * 100" :stroke-width="8" :aria-label="row.weekday">
                      {{ formatNumber(row.count) }}
                    </el-progress>
                  </template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>
        </el-row>

        <el-card shadow="never">
          <el-tabs>
            <el-tab-pane v-for="report in reports" :key="report.kind" :label="report.label" lazy>
              <ReportTable :kind="report.kind" :rows="data[report.kind]" />
            </el-tab-pane>
          </el-tabs>
        </el-card>
      </template>

      <EmptyState v-else-if="!loading && !loadError" title="暂无分析数据">
        <el-button type="primary" @click="load()">重新加载</el-button>
      </EmptyState>
    </div>
  </div>
</template>

<style scoped>
.page-body { min-height: 280px; }
.el-row { row-gap: 16px; }
.el-col > .el-card { height: 100%; }
</style>
