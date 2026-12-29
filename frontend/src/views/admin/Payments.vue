<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import http, { cleanParams } from '@/api/http'
import { Plus } from '@element-plus/icons-vue'
import StatCard from '@/components/StatCard.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import EmptyState from '@/components/EmptyState.vue'
import { formatCurrency, formatDateTime, formatNumber } from '@/utils/format'
import { CARD_TYPE, PAYMENT_METHOD } from '@/utils/constants'

const route = useRoute()

const stats = ref(null)
const statsLoading = ref(false)
const statsError = ref(false)

const rows = ref([])
const total = ref(0)
const loading = ref(false)
const loadError = ref(false)
const initialKeyword = typeof route.query.keyword === 'string' ? route.query.keyword : ''
const initialStatus = route.query.status === 'PENDING' ? 'PENDING' : ''
const query = reactive({ keyword: initialKeyword, status: initialStatus, method: '', page: 1, pageSize: 10 })

const createVisible = ref(false)
const createSubmitting = ref(false)
const createFormRef = ref(null)
const createForm = reactive({ memberId: null, planId: null, paymentMethod: '', remark: '' })
const createRules = {
  memberId: [{ required: true, message: '请选择会员', trigger: 'change' }],
  planId: [{ required: true, message: '请选择会员卡套餐', trigger: 'change' }],
}

const memberOptions = ref([])
const memberLoading = ref(false)
let memberSeq = 0
const planOptions = ref([])
const plansLoading = ref(false)
const plansError = ref(false)

const confirmVisible = ref(false)
const confirming = ref(false)
const confirmFormRef = ref(null)
const confirmTarget = ref(null)
const confirmForm = reactive({ paymentMethod: 'CASH' })
const confirmRules = {
  paymentMethod: [{ required: true, message: '请选择收款方式', trigger: 'change' }],
}

const detailVisible = ref(false)
const detailRow = ref(null)

const s = computed(() => stats.value || {})
const selectedPlan = computed(() => planOptions.value.find((plan) => plan.id === createForm.planId) || null)

async function loadStats() {
  statsLoading.value = true
  statsError.value = false
  try {
    stats.value = await http.get('/api/admin/payments/stats')
  } catch {
    statsError.value = true
  } finally {
    statsLoading.value = false
  }
}

async function load() {
  loading.value = true
  loadError.value = false
  try {
    const res = await http.get('/api/admin/payments', { params: cleanParams(query) })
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

async function refreshAll() {
  await Promise.all([loadStats(), load()])
}

function search() {
  query.page = 1
  return load()
}

function resetQuery() {
  query.keyword = ''
  query.status = ''
  query.method = ''
  query.page = 1
  return load()
}

function onPageChange(page) {
  query.page = page
  return load()
}

function paymentMethodText(row) {
  if (!row.paymentMethod) return '—'
  return PAYMENT_METHOD[row.paymentMethod] || row.paymentMethod
}

async function searchMembers(keyword = '') {
  const seq = ++memberSeq
  memberLoading.value = true
  try {
    const res = await http.get('/api/admin/members/options', { params: keyword ? { keyword } : {} })
    if (seq === memberSeq) memberOptions.value = res || []
  } catch {
    if (seq === memberSeq) memberOptions.value = []
  } finally {
    if (seq === memberSeq) memberLoading.value = false
  }
}

async function loadPlanOptions() {
  plansLoading.value = true
  plansError.value = false
  try {
    const res = await http.get('/api/admin/card-plans')
    planOptions.value = (res || []).filter((plan) => plan.status === 'ACTIVE')
  } catch {
    plansError.value = true
  } finally {
    plansLoading.value = false
  }
}

function openCreate() {
  Object.assign(createForm, { memberId: null, planId: null, paymentMethod: '', remark: '' })
  createVisible.value = true
  nextTick(() => createFormRef.value?.clearValidate())
  return Promise.all([searchMembers(''), loadPlanOptions()])
}

async function submitCreate() {
  if (!createFormRef.value) return
  const valid = await createFormRef.value.validate().catch(() => false)
  if (!valid) return
  createSubmitting.value = true
  try {
    const payload = {
      memberId: createForm.memberId,
      planId: createForm.planId,
      remark: createForm.remark.trim() || null,
    }
    if (createForm.paymentMethod) payload.paymentMethod = createForm.paymentMethod
    const res = await http.post('/api/admin/payments', payload)
    createVisible.value = false
    if (createForm.paymentMethod) {
      ElMessage.success({
        message: `缴费成功，订单 ${res.orderNo} 已支付${res.cardNo ? `，会员卡 ${res.cardNo} 已开通` : ''}`,
        duration: 6000,
      })
    } else {
      ElMessage.success(`待支付订单 ${res.orderNo} 已创建，可稍后确认收款或取消`)
    }
    await refreshAll()
  } catch {
    // 错误已由 http 拦截器提示，保留弹窗供修改
  } finally {
    createSubmitting.value = false
  }
}

function openConfirm(row) {
  confirmTarget.value = row
  confirmForm.paymentMethod = 'CASH'
  confirmVisible.value = true
  nextTick(() => confirmFormRef.value?.clearValidate())
}

async function submitConfirm() {
  if (!confirmFormRef.value || !confirmTarget.value) return
  const valid = await confirmFormRef.value.validate().catch(() => false)
  if (!valid) return
  confirming.value = true
  try {
    await http.post(`/api/admin/payments/${confirmTarget.value.id}/confirm`, {
      paymentMethod: confirmForm.paymentMethod,
    })
    confirmVisible.value = false
    ElMessage.success('已确认收款，会员卡已开通')
    await refreshAll()
  } catch {
    // 错误已由 http 拦截器提示，保留弹窗供修改
  } finally {
    confirming.value = false
  }
}

async function cancelPayment(row) {
  try {
    await ElMessageBox.confirm(
      `确定取消订单 ${row.orderNo} 吗？取消后该待支付订单不可恢复。`,
      '取消订单',
      { type: 'warning', confirmButtonText: '确定取消', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.post(`/api/admin/payments/${row.id}/cancel`, null)
    ElMessage.success('订单已取消')
    await refreshAll()
  } catch {
    // 错误已由 http 拦截器提示
  }
}

async function refundPayment(row) {
  try {
    await ElMessageBox.confirm(
      `确定对订单 ${row.orderNo}（${formatCurrency(row.amount, 2)}）退款吗？退款后订单变为「已退款」，关联会员卡同时作废，且不可恢复。`,
      '订单退款',
      { type: 'warning', confirmButtonText: '确认退款', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.post(`/api/admin/payments/${row.id}/refund`, null)
    ElMessage.success('退款成功，关联会员卡已作废')
    await refreshAll()
  } catch {
    // 错误已由 http 拦截器提示
  }
}

function openDetail(row) {
  detailRow.value = row
  detailVisible.value = true
}

onMounted(refreshAll)
</script>

<template>
  <div class="page">
    <div v-loading="statsLoading" class="mb-16">
      <el-alert
        v-if="statsError"
        class="mb-16"
        type="error"
        :closable="false"
        show-icon
        title="缴费统计加载失败，请检查网络后重试"
      >
        <el-button link type="primary" @click="loadStats">重新加载</el-button>
      </el-alert>

      <el-row v-if="stats" :gutter="12">
        <el-col :xs="12" :sm="8" :lg="4">
          <StatCard label="累计收入" icon="chart-line" prefix="¥" :value="formatNumber(s.totalIncome)" />
        </el-col>
        <el-col :xs="12" :sm="8" :lg="4">
          <StatCard label="本月收入" icon="wallet" prefix="¥" :value="formatNumber(s.monthIncome)" />
        </el-col>
        <el-col :xs="12" :sm="8" :lg="4">
          <StatCard label="待确认订单" icon="clipboard-list" :value="formatNumber(s.pendingCount)" suffix="笔" />
        </el-col>
        <el-col :xs="12" :sm="8" :lg="4">
          <StatCard label="待收金额" icon="currency-yen" prefix="¥" :value="formatNumber(s.pendingAmount)" />
        </el-col>
        <el-col :xs="12" :sm="8" :lg="4">
          <StatCard label="已支付订单" icon="credit-card" :value="formatNumber(s.paidCount)" suffix="笔" />
        </el-col>
        <el-col :xs="12" :sm="8" :lg="4">
          <StatCard label="已退款金额" icon="arrow-down-right" prefix="¥" :value="formatNumber(s.refundedAmount)" />
        </el-col>
      </el-row>

      <EmptyState v-else-if="!statsLoading && !statsError" title="暂无缴费统计数据" />
    </div>

    <el-card shadow="never">
      <el-alert
        v-if="loadError"
        class="mb-12"
        type="error"
        :closable="false"
        show-icon
        title="缴费记录加载失败，请检查网络后重试"
      >
        <el-button link type="primary" @click="load">重新加载</el-button>
      </el-alert>

      <div class="toolbar">
        <el-input
          v-model="query.keyword"
          placeholder="订单号 / 会员 / 套餐"
          clearable
          style="width: 230px"
          @keyup.enter="search"
        />
        <el-select v-model="query.status" placeholder="全部状态" clearable style="width: 130px">
          <el-option label="待支付" value="PENDING" />
          <el-option label="已支付" value="PAID" />
          <el-option label="已取消" value="CANCELLED" />
          <el-option label="已退款" value="REFUNDED" />
        </el-select>
        <el-select v-model="query.method" placeholder="全部支付方式" clearable style="width: 140px">
          <el-option v-for="(label, key) in PAYMENT_METHOD" :key="key" :label="label" :value="key" />
        </el-select>
        <el-button type="primary" plain @click="search">查询</el-button>
        <el-button @click="resetQuery">重置</el-button>
        <span class="spacer" />
        <el-button type="primary" :icon="Plus" @click="openCreate">新增线下缴费</el-button>
      </div>

      <el-table v-loading="loading" :data="rows" border empty-text="暂无缴费记录" style="width: 100%">
        <el-table-column prop="orderNo" label="订单号" min-width="184" show-overflow-tooltip />
        <el-table-column prop="memberName" label="会员" min-width="90" show-overflow-tooltip />
        <el-table-column prop="planName" label="套餐" min-width="100" show-overflow-tooltip />
        <el-table-column label="金额" width="106">
          <template #default="{ row }">{{ formatCurrency(row.amount, 2) }}</template>
        </el-table-column>
        <el-table-column label="支付方式" width="88">
          <template #default="{ row }">{{ paymentMethodText(row) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }"><StatusBadge :status="row.status" kind="payment" /></template>
        </el-table-column>
        <el-table-column label="下单时间" width="120">
          <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="支付时间" width="120">
          <template #default="{ row }">{{ row.paidAt ? formatDateTime(row.paidAt) : '—' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="184" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDetail(row)">详情</el-button>
            <template v-if="row.status === 'PENDING'">
              <el-button link type="primary" @click="openConfirm(row)">确认收款</el-button>
              <el-button link type="warning" @click="cancelPayment(row)">取消</el-button>
            </template>
            <el-button v-if="row.status === 'PAID'" link type="danger" @click="refundPayment(row)">
              退款
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="table-pager">
        <el-pagination
          background
          layout="total, prev, pager, next"
          :pager-count="5"
          :total="total"
          :page-size="query.pageSize"
          :current-page="query.page"
          @current-change="onPageChange"
        />
      </div>
    </el-card>

    <el-dialog
      v-model="createVisible"
      title="新增线下缴费"
      width="640px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-alert
        v-if="plansError"
        class="mb-12"
        type="error"
        :closable="false"
        show-icon
        title="在售套餐加载失败，暂时无法选择套餐"
      >
        <el-button link type="primary" @click="loadPlanOptions">重新加载</el-button>
      </el-alert>
      <el-form ref="createFormRef" :model="createForm" :rules="createRules" label-width="100px">
        <el-form-item label="会员" prop="memberId">
          <el-select
            v-model="createForm.memberId"
            filterable
            remote
            :remote-method="searchMembers"
            :loading="memberLoading"
            placeholder="输入姓名 / 会员号 / 手机号搜索"
            clearable
            style="width: 100%"
          >
            <el-option
              v-for="member in memberOptions"
              :key="member.id"
              :label="`${member.name}（${member.memberNo} · ${member.phone}）${member.status === 'FROZEN' ? '（已冻结）' : ''}`"
              :value="member.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="会员卡套餐" prop="planId">
          <el-select
            v-model="createForm.planId"
            :loading="plansLoading"
            placeholder="请选择在售套餐"
            style="width: 100%"
          >
            <el-option
              v-for="plan in planOptions"
              :key="plan.id"
              :label="`${plan.name}（${formatCurrency(plan.price, 2)}）`"
              :value="plan.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item v-if="selectedPlan" label="套餐内容">
          <el-space wrap>
            <span>{{ CARD_TYPE[selectedPlan.cardType] || selectedPlan.cardType }} · {{ selectedPlan.durationDays }} 天</span>
            <span v-if="selectedPlan.cardType === 'SESSION'">{{ selectedPlan.totalSessions }} 次</span>
            <el-popover v-if="selectedPlan.benefits?.length" trigger="click" :width="240">
              <template #reference><el-button link type="primary">查看权益</el-button></template>
              <div v-for="(benefit, index) in selectedPlan.benefits" :key="index">{{ benefit }}</div>
            </el-popover>
          </el-space>
        </el-form-item>
        <el-form-item label="收款方式" prop="paymentMethod">
          <el-select v-model="createForm.paymentMethod" placeholder="请选择收款方式" style="width: 100%">
            <el-option label="暂不收款（生成待支付订单）" value="" />
            <el-option v-for="(label, key) in PAYMENT_METHOD" :key="key" :label="label" :value="key" />
          </el-select>
        </el-form-item>
        <el-form-item label="备注" prop="remark">
          <el-input v-model="createForm.remark" maxlength="255" placeholder="选填，如：门店现金收款" />
        </el-form-item>
        <el-alert
          type="info"
          :closable="false"
          show-icon
          :title="createForm.paymentMethod ? '保存后立即确认收款并开卡。' : '保存后生成待支付订单，确认收款后开卡。'"
        />
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="createVisible = false">取消</el-button>
          <el-button type="primary" :loading="createSubmitting" @click="submitCreate">保存</el-button>
        </div>
      </template>
    </el-dialog>

    <el-dialog
      v-model="confirmVisible"
      title="确认收款"
      width="560px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <template v-if="confirmTarget">
        <el-descriptions :column="2" border class="mb-16">
          <el-descriptions-item label="订单号" :span="2">{{ confirmTarget.orderNo }}</el-descriptions-item>
          <el-descriptions-item label="会员">
            {{ confirmTarget.memberName }}（{{ confirmTarget.memberNo }}）
          </el-descriptions-item>
          <el-descriptions-item label="套餐">{{ confirmTarget.planName }}</el-descriptions-item>
          <el-descriptions-item label="订单金额">{{ formatCurrency(confirmTarget.amount, 2) }}</el-descriptions-item>
          <el-descriptions-item label="下单时间">{{ formatDateTime(confirmTarget.createdAt) }}</el-descriptions-item>
        </el-descriptions>
        <el-alert
          class="mb-12"
          type="info"
          :closable="false"
          show-icon
          title="确认收款后自动为会员开卡。"
        />
        <el-form ref="confirmFormRef" :model="confirmForm" :rules="confirmRules" label-width="92px">
          <el-form-item label="收款方式" prop="paymentMethod">
            <el-select v-model="confirmForm.paymentMethod" placeholder="请选择收款方式" style="width: 100%">
              <el-option v-for="(label, key) in PAYMENT_METHOD" :key="key" :label="label" :value="key" />
            </el-select>
          </el-form-item>
        </el-form>
      </template>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="confirmVisible = false">取消</el-button>
          <el-button type="primary" :loading="confirming" @click="submitConfirm">确认收款</el-button>
        </div>
      </template>
    </el-dialog>

    <el-dialog v-model="detailVisible" title="缴费订单详情" width="640px">
      <template v-if="detailRow">
        <el-descriptions :column="2" border>
          <el-descriptions-item label="订单号" :span="2">{{ detailRow.orderNo }}</el-descriptions-item>
          <el-descriptions-item label="订单状态">
            <StatusBadge :status="detailRow.status" kind="payment" />
          </el-descriptions-item>
          <el-descriptions-item label="订单金额">{{ formatCurrency(detailRow.amount, 2) }}</el-descriptions-item>
          <el-descriptions-item label="会员">{{ detailRow.memberName }}</el-descriptions-item>
          <el-descriptions-item label="会员号">{{ detailRow.memberNo }}</el-descriptions-item>
          <el-descriptions-item label="套餐">{{ detailRow.planName }}</el-descriptions-item>
          <el-descriptions-item label="支付方式">{{ paymentMethodText(detailRow) }}</el-descriptions-item>
          <el-descriptions-item label="流水号" :span="2">{{ detailRow.transactionNo || '—' }}</el-descriptions-item>
          <el-descriptions-item label="会员卡号">{{ detailRow.cardNo || '—' }}</el-descriptions-item>
          <el-descriptions-item label="支付时间">
            {{ detailRow.paidAt ? formatDateTime(detailRow.paidAt) : '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="下单时间">
            {{ formatDateTime(detailRow.createdAt) }}
          </el-descriptions-item>
          <el-descriptions-item label="备注" :span="2">{{ detailRow.remark || '—' }}</el-descriptions-item>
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
