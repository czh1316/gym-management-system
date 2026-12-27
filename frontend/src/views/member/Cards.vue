<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { CARD_TYPE, PAYMENT_METHOD, PAYMENT_STATUS } from '@/utils/constants'
import { formatCurrency, formatFullDateTime } from '@/utils/format'

const payMethods = Object.entries(PAYMENT_METHOD)
  .filter(([value]) => value !== 'CASH')
  .map(([value, label]) => ({ value, label }))

const paymentStatusOptions = Object.entries(PAYMENT_STATUS).map(([value, item]) => ({
  value,
  label: item.label,
}))

// ---------- 我的会员卡 / 套餐 ----------
const cards = ref([])
const plans = ref([])
const cardsLoading = ref(true)
const plansLoading = ref(true)
const cardsError = ref('')
const plansError = ref('')

async function loadCards() {
  cardsLoading.value = true
  cardsError.value = ''
  try {
    cards.value = (await http.get('/api/member/cards')) || []
  } catch (err) {
    cardsError.value = err?.message || '会员卡加载失败'
  } finally {
    cardsLoading.value = false
  }
}

async function loadPlans() {
  plansLoading.value = true
  plansError.value = ''
  try {
    plans.value = (await http.get('/api/member/card-plans')) || []
  } catch (err) {
    plansError.value = err?.message || '会员卡套餐加载失败'
  } finally {
    plansLoading.value = false
  }
}

async function loadBase() {
  await Promise.all([loadCards(), loadPlans()])
}

// ---------- 待支付订单 ----------
const pending = ref([])
const pendingLoading = ref(false)

async function loadPending() {
  pendingLoading.value = true
  try {
    const result = await http.get('/api/member/payments', {
      params: { status: 'PENDING', page: 1, pageSize: 50 },
      silent: true,
    })
    pending.value = result?.items || []
  } catch {
    pending.value = []
  } finally {
    pendingLoading.value = false
  }
}

// ---------- 支付记录 ----------
const payments = ref([])
const paymentTotal = ref(0)
const paymentsLoading = ref(true)
const paymentsError = ref('')
const query = reactive({ status: '', page: 1, pageSize: 10 })

async function loadPayments() {
  paymentsLoading.value = true
  paymentsError.value = ''
  try {
    const result = await http.get('/api/member/payments', {
      params: {
        status: query.status || undefined,
        page: query.page,
        pageSize: query.pageSize,
      },
    })
    payments.value = result?.items || []
    paymentTotal.value = result?.total || 0
  } catch (err) {
    paymentsError.value = err?.message || '支付记录加载失败'
  } finally {
    paymentsLoading.value = false
  }
}

function searchPayments() {
  query.page = 1
  loadPayments()
}

function resetPayments() {
  query.status = ''
  query.page = 1
  loadPayments()
}

function onPaymentPageChange(page) {
  query.page = page
  loadPayments()
}

// ---------- 购买：确认套餐 → 创建订单 → 收银台 ----------
const purchaseVisible = ref(false)
const purchasePlan = ref(null)
const creating = ref(false)

function openPurchase(plan) {
  purchasePlan.value = plan
  purchaseVisible.value = true
}

async function confirmOrder() {
  if (!purchasePlan.value || creating.value) return
  creating.value = true
  try {
    const payment = await http.post('/api/member/payments', { planId: purchasePlan.value.id })
    purchaseVisible.value = false
    currentPayment.value = payment
    payForm.paymentMethod = 'WECHAT'
    cashierVisible.value = true
    ElMessage.success('订单已创建，请在收银台完成支付')
    await Promise.all([loadPending(), loadPayments()])
  } catch {
    // 错误已由全局拦截器提示，保留弹窗供重试
  } finally {
    creating.value = false
  }
}

const cashierVisible = ref(false)
const currentPayment = ref(null)
const paying = ref(false)
const payForm = reactive({ paymentMethod: 'WECHAT' })

function openCashier(payment) {
  currentPayment.value = payment
  payForm.paymentMethod = 'WECHAT'
  cashierVisible.value = true
}

function onCashierClosed() {
  currentPayment.value = null
  paying.value = false
}

async function confirmPay() {
  if (!currentPayment.value || paying.value) return
  paying.value = true
  try {
    await http.post(`/api/member/payments/${currentPayment.value.id}/pay`, {
      paymentMethod: payForm.paymentMethod,
    })
    cashierVisible.value = false
    ElMessage.success('支付成功，会员卡已开通')
    await Promise.all([loadBase(), loadPending(), loadPayments()])
  } catch {
    // 错误已由全局拦截器提示，保留收银台供重试
  } finally {
    paying.value = false
  }
}

async function refreshAfterOrderChange() {
  await Promise.all([loadBase(), loadPending(), loadPayments()])
}

// ---------- 取消待支付订单 ----------
const cancellingId = ref(null)

async function cancelOrder(order) {
  try {
    await ElMessageBox.confirm(
      `确定取消订单 ${order.orderNo} 吗？取消后需要重新下单购买。`,
      '取消订单',
      { confirmButtonText: '确定取消', cancelButtonText: '再想想', type: 'warning' },
    )
  } catch {
    return
  }
  cancellingId.value = order.id
  try {
    await http.post(`/api/member/payments/${order.id}/cancel`)
    ElMessage.success('订单已取消')
    if (query.page > 1 && payments.value.length === 1) query.page -= 1
    await refreshAfterOrderChange()
  } catch {
    // 全局已提示
  } finally {
    cancellingId.value = null
  }
}

function planDuration(row) {
  if (row.cardType === 'SESSION') {
    return `${row.durationDays} 天内 ${row.totalSessions} 次`
  }
  return `${row.durationDays} 天`
}

function planTimes(row) {
  return row.cardType === 'SESSION' ? `${row.totalSessions} 次` : '不限次'
}

function init() {
  loadBase()
  loadPending()
  loadPayments()
}

onMounted(init)
</script>

<template>
  <div class="page">
    <PageHeader title="会员卡" subtitle="查看我的会员卡、选购套餐并完成模拟支付" />

    <div v-if="cardsError || plansError" class="mb-16">
      <el-alert
        :title="`加载失败：${cardsError || plansError}`"
        type="error"
        :closable="false"
        show-icon
      />
      <el-button type="primary" class="mt-12" @click="loadBase">重新加载</el-button>
    </div>

    <el-card shadow="never" class="mb-16">
      <template #header>
        <div class="card-head">
          <span>我的会员卡</span>
          <span class="muted small">共 {{ cards.length }} 张</span>
        </div>
      </template>
      <el-table
        v-loading="cardsLoading"
        :data="cards"
        border
        stripe
        style="width: 100%"
        empty-text="暂无会员卡，可在下方选购套餐"
      >
        <el-table-column prop="cardNo" label="卡号" min-width="170" />
        <el-table-column prop="planName" label="套餐" min-width="120" />
        <el-table-column label="类型" width="90">
          <template #default="{ row }">{{ CARD_TYPE[row.cardType] || row.cardType }}</template>
        </el-table-column>
        <el-table-column label="有效期" min-width="200">
          <template #default="{ row }">{{ row.startDate }} 至 {{ row.endDate }}</template>
        </el-table-column>
        <el-table-column label="次数" width="110">
          <template #default="{ row }">
            <template v-if="row.cardType === 'SESSION'">
              {{ row.remainingSessions }} / {{ row.totalSessions }} 次
            </template>
            <template v-else>不限次</template>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <StatusBadge kind="card" :status="row.status" />
          </template>
        </el-table-column>
        <el-table-column label="金额" width="110">
          <template #default="{ row }">{{ formatCurrency(row.paidAmount, 2) }}</template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-card shadow="never" class="mb-16">
      <template #header>
        <div class="card-head">
          <span>会员卡套餐</span>
          <span class="muted small">共 {{ plans.length }} 个在售套餐</span>
        </div>
      </template>
      <el-table
        v-loading="plansLoading"
        :data="plans"
        border
        stripe
        style="width: 100%"
        empty-text="暂无可购买的会员卡套餐"
      >
        <el-table-column label="名称" min-width="200">
          <template #default="{ row }">
            <div>{{ row.name }}</div>
            <div v-if="row.description" class="muted small">{{ row.description }}</div>
          </template>
        </el-table-column>
        <el-table-column label="类型" width="90">
          <template #default="{ row }">{{ CARD_TYPE[row.cardType] || row.cardType }}</template>
        </el-table-column>
        <el-table-column label="价格" width="110">
          <template #default="{ row }">{{ formatCurrency(row.price, 2) }}</template>
        </el-table-column>
        <el-table-column label="有效期" min-width="140">
          <template #default="{ row }">
            <div>{{ row.durationDays }} 天</div>
            <div class="muted small">{{ planTimes(row) }}</div>
          </template>
        </el-table-column>
        <el-table-column label="权益" min-width="260">
          <template #default="{ row }">
            <template v-if="row.benefits && row.benefits.length">
              <div v-for="(benefit, index) in row.benefits" :key="index" class="small">
                {{ benefit }}
              </div>
            </template>
            <span v-else class="muted">—</span>
          </template>
        </el-table-column>
        <el-table-column label="标签" width="140">
          <template #default="{ row }">
            <div class="tag-row">
              <el-tag v-if="row.recommended" type="danger" size="small">推荐</el-tag>
              <el-tag v-if="row.tag" type="info" size="small">{{ row.tag }}</el-tag>
              <span v-if="!row.recommended && !row.tag" class="muted">—</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="90" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" size="small" @click="openPurchase(row)">购买</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="form-tip">
        购买流程：确认套餐 → 创建待支付订单 → 收银台选择支付方式 → 模拟支付成功并自动开卡。
      </div>
    </el-card>

    <el-card v-if="pending.length" v-loading="pendingLoading" shadow="never" class="mb-16">
      <template #header>
        <div class="card-head">
          <span>待支付订单</span>
          <span class="muted small">共 {{ pending.length }} 笔，可继续支付或取消</span>
        </div>
      </template>
      <el-table :data="pending" border stripe style="width: 100%" empty-text="暂无待支付订单">
        <el-table-column prop="orderNo" label="订单号" min-width="190" />
        <el-table-column prop="planName" label="套餐" min-width="120" />
        <el-table-column label="金额" width="110">
          <template #default="{ row }">{{ formatCurrency(row.amount, 2) }}</template>
        </el-table-column>
        <el-table-column label="创建时间" min-width="160">
          <template #default="{ row }">{{ formatFullDateTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <StatusBadge kind="payment" :status="row.status" />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="170" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openCashier(row)">继续支付</el-button>
            <el-button
              link
              type="danger"
              size="small"
              :loading="cancellingId === row.id"
              @click="cancelOrder(row)"
            >
              取消订单
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <div class="card-head">
          <span>支付记录</span>
          <span class="muted small">共 {{ paymentTotal }} 条</span>
        </div>
      </template>

      <div class="toolbar">
        <el-select
          v-model="query.status"
          placeholder="全部状态"
          clearable
          style="width: 140px"
          @change="searchPayments"
        >
          <el-option
            v-for="item in paymentStatusOptions"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
        <el-button type="primary" @click="searchPayments">查询</el-button>
        <el-button @click="resetPayments">重置</el-button>
      </div>

      <div v-if="paymentsError" class="mb-12">
        <el-alert :title="`支付记录加载失败：${paymentsError}`" type="error" :closable="false" show-icon />
        <el-button type="primary" size="small" class="mt-12" @click="loadPayments">重试</el-button>
      </div>

      <el-table
        v-loading="paymentsLoading"
        :data="payments"
        border
        stripe
        style="width: 100%"
        empty-text="暂无支付记录"
      >
        <el-table-column prop="orderNo" label="订单号" min-width="190" />
        <el-table-column prop="planName" label="套餐" min-width="120" />
        <el-table-column label="金额" width="110">
          <template #default="{ row }">{{ formatCurrency(row.amount, 2) }}</template>
        </el-table-column>
        <el-table-column label="支付方式" width="100">
          <template #default="{ row }">
            {{ row.paymentMethod ? PAYMENT_METHOD[row.paymentMethod] || row.paymentMethod : '—' }}
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <StatusBadge kind="payment" :status="row.status" />
          </template>
        </el-table-column>
        <el-table-column label="创建时间" min-width="160">
          <template #default="{ row }">{{ formatFullDateTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="支付时间" min-width="160">
          <template #default="{ row }">
            {{ row.paidAt ? formatFullDateTime(row.paidAt) : '—' }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="170" fixed="right">
          <template #default="{ row }">
            <template v-if="row.status === 'PENDING'">
              <el-button link type="primary" size="small" @click="openCashier(row)">继续支付</el-button>
              <el-button
                link
                type="danger"
                size="small"
                :loading="cancellingId === row.id"
                @click="cancelOrder(row)"
              >
                取消订单
              </el-button>
            </template>
            <span v-else class="muted">—</span>
          </template>
        </el-table-column>
      </el-table>

      <div class="table-pager">
        <el-pagination
          background
          layout="total, prev, pager, next"
          :total="paymentTotal"
          :page-size="query.pageSize"
          :current-page="query.page"
          @current-change="onPaymentPageChange"
        />
      </div>
    </el-card>

    <!-- 购买确认 -->
    <el-dialog
      v-model="purchaseVisible"
      title="确认购买套餐"
      width="620px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <template v-if="purchasePlan">
        <el-alert
          type="info"
          :closable="false"
          show-icon
          class="mb-16"
          title="确认套餐后将生成一笔待支付订单，请在收银台完成模拟支付。"
        />
        <el-descriptions :column="2" border>
          <el-descriptions-item label="套餐名称">{{ purchasePlan.name }}</el-descriptions-item>
          <el-descriptions-item label="套餐类型">
            {{ CARD_TYPE[purchasePlan.cardType] || purchasePlan.cardType }}
          </el-descriptions-item>
          <el-descriptions-item label="套餐价格">
            {{ formatCurrency(purchasePlan.price, 2) }}
          </el-descriptions-item>
          <el-descriptions-item label="有效期">
            {{ planDuration(purchasePlan) }}
          </el-descriptions-item>
          <el-descriptions-item label="套餐标签" :span="2">
            <template v-if="purchasePlan.recommended || purchasePlan.tag">
              <el-tag v-if="purchasePlan.recommended" type="danger" size="small">推荐</el-tag>
              <el-tag v-if="purchasePlan.tag" type="info" size="small" class="ml-8">
                {{ purchasePlan.tag }}
              </el-tag>
            </template>
            <span v-else class="muted">—</span>
          </el-descriptions-item>
          <el-descriptions-item label="套餐权益" :span="2">
            <template v-if="purchasePlan.benefits && purchasePlan.benefits.length">
              <div v-for="(benefit, index) in purchasePlan.benefits" :key="index">
                {{ index + 1 }}. {{ benefit }}
              </div>
            </template>
            <span v-else class="muted">—</span>
          </el-descriptions-item>
          <el-descriptions-item label="套餐说明" :span="2">
            {{ purchasePlan.description || '—' }}
          </el-descriptions-item>
        </el-descriptions>
      </template>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="purchaseVisible = false">取消</el-button>
          <el-button type="primary" :loading="creating" @click="confirmOrder">确认下单</el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 收银台 -->
    <el-dialog
      v-model="cashierVisible"
      title="收银台"
      width="560px"
      :close-on-click-modal="false"
      @closed="onCashierClosed"
    >
      <template v-if="currentPayment">
        <el-alert
          type="warning"
          :closable="false"
          show-icon
          class="mb-16"
          title="模拟支付，不会产生真实扣款"
          description="本收银台仅用于功能演示，不会调用真实支付渠道，也不会产生任何真实扣款。"
        />
        <el-descriptions :column="2" border class="mb-16">
          <el-descriptions-item label="订单号" :span="2">
            {{ currentPayment.orderNo }}
          </el-descriptions-item>
          <el-descriptions-item label="购买套餐">{{ currentPayment.planName }}</el-descriptions-item>
          <el-descriptions-item label="应付金额">
            <span class="pay-amount">{{ formatCurrency(currentPayment.amount, 2) }}</span>
          </el-descriptions-item>
        </el-descriptions>
        <el-form label-width="80px">
          <el-form-item label="支付方式">
            <el-radio-group v-model="payForm.paymentMethod">
              <el-radio-button
                v-for="method in payMethods"
                :key="method.value"
                :value="method.value"
              >
                {{ method.label }}
              </el-radio-button>
            </el-radio-group>
          </el-form-item>
        </el-form>
        <div class="form-tip">
          支付成功后系统将自动开通会员卡；如暂不支付，可关闭收银台，订单会保留在“待支付订单”中。
        </div>
      </template>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="cashierVisible = false">稍后支付</el-button>
          <el-button type="primary" :loading="paying" @click="confirmPay">确认支付</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.small {
  font-size: 12px;
  line-height: 1.7;
}
.tag-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.pay-amount {
  font-weight: 600;
  color: #303133;
}
.ml-8 {
  margin-left: 6px;
}
</style>
