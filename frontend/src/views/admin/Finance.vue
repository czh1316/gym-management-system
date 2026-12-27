<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import EChart from '@/components/EChart.vue'
import EmptyState from '@/components/EmptyState.vue'
import { formatCurrency, formatDateTime, formatNumber, dayjs } from '@/utils/format'
import { EXPENSE_CATEGORIES } from '@/utils/constants'
import { CHART_COLORS, categoryAxis, chartGrid, chartLegend, valueAxis } from './chartOptions'

const summary = ref(null)
const summaryLoading = ref(false)
const summaryError = ref(false)

const rows = ref([])
const total = ref(0)
const loading = ref(false)
const loadError = ref(false)

const query = reactive({ keyword: '', category: '', month: '', page: 1, pageSize: 10 })
const today = dayjs().format('YYYY-MM-DD')

const dialogVisible = ref(false)
const submitting = ref(false)
const formRef = ref(null)
const form = reactive({ category: '', amount: null, expenseDate: today, description: '' })

const rules = {
  category: [{ required: true, message: '请选择支出分类', trigger: 'change' }],
  amount: [
    { required: true, message: '请输入支出金额', trigger: 'change' },
    { type: 'number', min: 0.01, message: '支出金额必须大于 0', trigger: 'change' },
  ],
  expenseDate: [{ required: true, message: '请选择支出日期', trigger: 'change' }],
  description: [
    { required: true, message: '请输入支出说明', trigger: 'blur' },
    { max: 255, message: '支出说明不能超过 255 个字符', trigger: 'blur' },
  ],
}

const s = computed(() => summary.value || {})
const revenueTrend = computed(() => summary.value?.revenueTrend || [])
const categoryBreakdown = computed(() => summary.value?.categoryBreakdown || [])

function cleanParams(source) {
  const params = {}
  Object.entries(source).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) params[key] = value
  })
  return params
}

async function loadSummary() {
  summaryLoading.value = true
  summaryError.value = false
  try {
    summary.value = await http.get('/api/admin/finance/summary')
  } catch {
    summaryError.value = true
  } finally {
    summaryLoading.value = false
  }
}

async function loadList() {
  loading.value = true
  loadError.value = false
  try {
    const res = await http.get('/api/admin/finance/expenses', { params: cleanParams(query) })
    rows.value = res.items || []
    total.value = res.total || 0
    if (rows.value.length === 0 && total.value > 0 && query.page > 1) {
      query.page = Math.max(1, Math.ceil(total.value / query.pageSize))
      loading.value = false
      return loadList()
    }
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

async function refreshAll() {
  await Promise.all([loadSummary(), loadList()])
}

function search() {
  query.page = 1
  loadList()
}

function resetQuery() {
  query.keyword = ''
  query.category = ''
  query.month = ''
  query.page = 1
  loadList()
}

function onPageChange(page) {
  query.page = page
  loadList()
}

function disabledFutureDate(date) {
  return dayjs(date).startOf('day').isAfter(dayjs().startOf('day'))
}

function openCreate() {
  Object.assign(form, { category: '', amount: null, expenseDate: today, description: '' })
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
}

async function submit() {
  if (!formRef.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    await http.post('/api/admin/finance/expenses', {
      category: form.category,
      amount: Number(form.amount),
      expenseDate: form.expenseDate,
      description: form.description.trim(),
    })
    dialogVisible.value = false
    ElMessage.success('支出记录已添加')
    await refreshAll()
  } catch {
    // 错误已由 http 拦截器提示，保留弹窗供修改
  } finally {
    submitting.value = false
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除 ${row.expenseDate} 的「${row.category}」支出 ${formatCurrency(row.amount, 2)} 吗？删除后不可恢复。`,
      '删除支出记录',
      { type: 'warning', confirmButtonText: '确定删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.delete(`/api/admin/finance/expenses/${row.id}`)
    ElMessage.success('支出记录已删除')
    await refreshAll()
  } catch {
    // 错误已由 http 拦截器提示
  }
}

onMounted(refreshAll)

const revenueOption = computed(() => {
  const list = revenueTrend.value
  return {
    color: CHART_COLORS,
    tooltip: { trigger: 'axis', valueFormatter: (value) => formatCurrency(value) },
    legend: { ...chartLegend, data: ['收入', '支出', '利润'] },
    grid: chartGrid(),
    xAxis: categoryAxis(list.map((row) => row.label)),
    yAxis: valueAxis(),
    series: [
      { name: '收入', type: 'bar', barMaxWidth: 22, data: list.map((row) => row.income) },
      { name: '支出', type: 'bar', barMaxWidth: 22, data: list.map((row) => row.expense) },
      { name: '利润', type: 'line', symbol: 'circle', symbolSize: 6, data: list.map((row) => row.profit) },
    ],
  }
})

const categoryOption = computed(() => {
  const list = categoryBreakdown.value
  return {
    color: CHART_COLORS,
    tooltip: {
      trigger: 'item',
      formatter: (params) => `${params.name}：${formatCurrency(params.value)}（${params.percent}%）`,
    },
    legend: {
      bottom: 0,
      left: 'center',
      itemWidth: 14,
      itemHeight: 8,
      textStyle: { color: '#606266', fontSize: 12 },
    },
    series: [
      {
        name: '本月支出分类',
        type: 'pie',
        radius: '56%',
        center: ['50%', '44%'],
        label: { show: false },
        labelLine: { show: false },
        data: list.map((row) => ({ name: row.name, value: row.amount })),
      },
    ],
  }
})
</script>

<template>
  <div class="page">
    <PageHeader
      title="收支管理"
      :subtitle="summary?.month ? `当前统计月份：${summary.month}，记录每月收入、支出与利润` : '记录每月收入、支出与利润'"
    >
      <template #actions>
        <el-button type="primary" @click="openCreate">新增支出</el-button>
      </template>
    </PageHeader>

    <div v-loading="summaryLoading" class="summary-block">
      <el-alert
        v-if="summaryError"
        class="mb-16"
        type="error"
        :closable="false"
        show-icon
        title="收支汇总加载失败，请检查网络后重试"
      >
        <el-button link type="primary" @click="loadSummary">重新加载</el-button>
      </el-alert>

      <template v-if="summary">
        <el-row :gutter="16" class="mb-16">
          <el-col :span="8">
            <StatCard
              label="本月收入"
              prefix="¥"
              :value="formatNumber(s.income)"
              :hint="`共 ${s.incomeCount ?? 0} 笔收入`"
            />
          </el-col>
          <el-col :span="8">
            <StatCard
              label="本月支出"
              prefix="¥"
              :value="formatNumber(s.expense)"
              :hint="`共 ${s.expenseCount ?? 0} 笔支出`"
            />
          </el-col>
          <el-col :span="8">
            <StatCard
              label="本月利润"
              prefix="¥"
              :value="formatNumber(s.profit)"
              :hint="`统计月份 ${s.month || '—'} · 收入 − 支出`"
            />
          </el-col>
        </el-row>

        <el-row :gutter="16" class="mb-16">
          <el-col :span="14">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">收支趋势（近 6 个月）</span>
                  <span class="card-sub">单位：元</span>
                </div>
              </template>
              <EChart v-if="revenueTrend.length" :option="revenueOption" :height="300" />
              <EmptyState v-else title="暂无收支趋势数据" />
            </el-card>
          </el-col>
          <el-col :span="10">
            <el-card shadow="never" class="fill-card">
              <template #header>
                <div class="card-head">
                  <span class="card-title">本月支出分类</span>
                  <span class="card-sub">{{ s.month || '' }}</span>
                </div>
              </template>
              <EChart v-if="categoryBreakdown.length" :option="categoryOption" :height="300" />
              <EmptyState v-else title="本月暂无支出记录" />
            </el-card>
          </el-col>
        </el-row>
      </template>

      <EmptyState
        v-else-if="!summaryLoading && !summaryError"
        title="暂无收支汇总数据"
        description="暂无可展示的收支数据，请稍后重试"
      />
    </div>

    <el-card shadow="never" class="mt-16">
      <template #header>
        <div class="card-head">
          <span class="card-title">支出记录</span>
          <span class="card-sub">共 {{ total }} 条</span>
        </div>
      </template>

      <el-alert
        v-if="loadError"
        class="mb-12"
        type="error"
        :closable="false"
        show-icon
        title="支出记录加载失败，请检查网络后重试"
      >
        <el-button link type="primary" @click="loadList">重新加载</el-button>
      </el-alert>

      <div class="toolbar">
        <el-date-picker
          v-model="query.month"
          type="month"
          value-format="YYYY-MM"
          format="YYYY-MM"
          placeholder="全部月份"
          clearable
          style="width: 140px"
        />
        <el-select v-model="query.category" placeholder="全部分类" clearable style="width: 140px">
          <el-option v-for="item in EXPENSE_CATEGORIES" :key="item" :label="item" :value="item" />
        </el-select>
        <el-input
          v-model="query.keyword"
          placeholder="支出说明 / 分类 / 记录人"
          clearable
          style="width: 220px"
          @keyup.enter="search"
        />
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="resetQuery">重置</el-button>
      </div>

      <el-table v-loading="loading" :data="rows" border stripe empty-text="暂无支出记录" style="width: 100%">
        <el-table-column prop="expenseDate" label="支出日期" width="110" />
        <el-table-column prop="category" label="分类" width="110" />
        <el-table-column label="金额" width="120">
          <template #default="{ row }">{{ formatCurrency(row.amount, 2) }}</template>
        </el-table-column>
        <el-table-column prop="description" label="支出说明" min-width="220" show-overflow-tooltip />
        <el-table-column prop="createdBy" label="记录人" width="100" />
        <el-table-column label="创建时间" width="140">
          <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="80" fixed="right">
          <template #default="{ row }">
            <el-button link type="danger" size="small" @click="remove(row)">删除</el-button>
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
      v-model="dialogVisible"
      title="新增支出"
      width="560px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="92px">
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="支出分类" prop="category">
              <el-select v-model="form.category" placeholder="请选择分类" style="width: 100%">
                <el-option v-for="item in EXPENSE_CATEGORIES" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="支出金额" prop="amount">
              <el-input-number
                v-model="form.amount"
                :min="0.01"
                :max="99999999"
                :precision="2"
                :step="100"
                controls-position="right"
                placeholder="请输入金额"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="支出日期" prop="expenseDate">
              <el-date-picker
                v-model="form.expenseDate"
                type="date"
                value-format="YYYY-MM-DD"
                format="YYYY-MM-DD"
                placeholder="请选择日期"
                :disabled-date="disabledFutureDate"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="支出说明" prop="description">
              <el-input
                v-model="form.description"
                type="textarea"
                :rows="3"
                maxlength="255"
                show-word-limit
                placeholder="请填写支出说明，如：12 月场地房租"
              />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="dialogVisible = false">取消</el-button>
          <el-button type="primary" :loading="submitting" @click="submit">保存</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.summary-block {
  min-height: 220px;
}
.fill-card {
  height: 100%;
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
</style>
