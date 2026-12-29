<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import http, { cleanParams } from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { formatCurrency } from '@/utils/format'
import { CARD_STATUS, CARD_TYPE } from '@/utils/constants'

const expiring = useRoute().query.status === 'EXPIRING'
const activeTab = ref(expiring ? 'cards' : 'plans')

const plans = ref([])
const plansLoading = ref(false)
const plansError = ref(false)
const planKeyword = ref('')

const cardRows = ref([])
const cardTotal = ref(0)
const cardsLoading = ref(false)
const cardsError = ref(false)
const cardQuery = reactive({ keyword: '', status: expiring ? 'EXPIRING' : '', page: 1, pageSize: 10 })

const planDialogVisible = ref(false)
const editingPlanId = ref(null)
const planSubmitting = ref(false)
const planFormRef = ref(null)
const planForm = reactive(emptyPlanForm())

function emptyPlanForm() {
  return {
    name: '',
    cardType: 'DURATION',
    price: null,
    durationDays: 30,
    totalSessions: 10,
    tag: '',
    sortOrder: 0,
    recommended: false,
    status: 'ACTIVE',
    description: '',
    benefitsText: '',
    color: '',
  }
}

const planRules = {
  name: [
    { required: true, message: '请输入套餐名称', trigger: 'blur' },
    { max: 100, message: '套餐名称不能超过 100 个字符', trigger: 'blur' },
  ],
  cardType: [{ required: true, message: '请选择卡种类型', trigger: 'change' }],
  price: [
    { required: true, message: '请输入套餐价格', trigger: 'change' },
    { type: 'number', min: 0, message: '套餐价格不能为负数', trigger: 'change' },
  ],
  durationDays: [
    { required: true, message: '请输入有效期天数', trigger: 'change' },
    { type: 'number', min: 1, max: 3650, message: '有效期天数需在 1-3650 天之间', trigger: 'change' },
  ],
  totalSessions: [
    {
      validator: (rule, value, callback) => {
        if (planForm.cardType !== 'SESSION') return callback()
        if (value === null || value === undefined || value === '') return callback(new Error('请输入次卡总次数'))
        const num = Number(value)
        if (!Number.isInteger(num) || num < 1 || num > 1000) {
          return callback(new Error('次卡总次数需为 1-1000 的整数'))
        }
        callback()
      },
      trigger: 'change',
    },
  ],
  sortOrder: [
    {
      validator: (rule, value, callback) => {
        if (value === null || value === undefined || value === '') return callback()
        const num = Number(value)
        if (!Number.isInteger(num) || num < 0 || num > 9999) {
          return callback(new Error('排序需为 0-9999 的整数'))
        }
        callback()
      },
      trigger: 'change',
    },
  ],
  tag: [{ max: 30, message: '标签不能超过 30 个字符', trigger: 'blur' }],
  description: [{ max: 500, message: '套餐简介不能超过 500 个字符', trigger: 'blur' }],
  benefitsText: [{ max: 4000, message: '权益说明内容过长（最多 4000 字符）', trigger: 'blur' }],
}

const filteredPlans = computed(() => {
  const keyword = planKeyword.value.trim().toLowerCase()
  if (!keyword) return plans.value
  return plans.value.filter((plan) => {
    const tag = plan.tag || ''
    const desc = plan.description || ''
    return plan.name.toLowerCase().includes(keyword) || tag.toLowerCase().includes(keyword) || desc.toLowerCase().includes(keyword)
  })
})

async function loadPlans() {
  plansLoading.value = true
  plansError.value = false
  try {
    plans.value = (await http.get('/api/admin/card-plans')) || []
  } catch {
    plansError.value = true
  } finally {
    plansLoading.value = false
  }
}

async function loadCards() {
  cardsLoading.value = true
  cardsError.value = false
  try {
    const res = await http.get('/api/admin/member-cards', { params: cleanParams(cardQuery) })
    cardRows.value = res.items || []
    cardTotal.value = res.total || 0
    if (cardRows.value.length === 0 && cardTotal.value > 0 && cardQuery.page > 1) {
      cardQuery.page = Math.max(1, Math.ceil(cardTotal.value / cardQuery.pageSize))
      cardsLoading.value = false
      return loadCards()
    }
  } catch {
    cardsError.value = true
  } finally {
    cardsLoading.value = false
  }
}

async function refreshAll() {
  await Promise.all([loadPlans(), loadCards()])
}

function searchCards() {
  cardQuery.page = 1
  loadCards()
}

function resetCardQuery() {
  cardQuery.keyword = ''
  cardQuery.status = ''
  cardQuery.page = 1
  loadCards()
}

function onCardPageChange(page) {
  cardQuery.page = page
  loadCards()
}

function openCreatePlan() {
  editingPlanId.value = null
  Object.assign(planForm, emptyPlanForm())
  planDialogVisible.value = true
  nextTick(() => planFormRef.value?.clearValidate())
}

function openEditPlan(row) {
  editingPlanId.value = row.id
  Object.assign(planForm, {
    name: row.name || '',
    cardType: row.cardType || 'DURATION',
    price: row.price,
    durationDays: row.durationDays,
    totalSessions: row.totalSessions ?? 10,
    tag: row.tag || '',
    sortOrder: row.sortOrder ?? 0,
    recommended: !!row.recommended,
    status: row.status || 'ACTIVE',
    description: row.description || '',
    benefitsText: (row.benefits || []).join('\n'),
    color: row.color || '',
  })
  planDialogVisible.value = true
  nextTick(() => planFormRef.value?.clearValidate())
}

function onCardTypeChange(value) {
  if (value === 'SESSION' && (planForm.totalSessions === null || planForm.totalSessions === undefined)) {
    planForm.totalSessions = 10
  }
}

function buildPlanPayload(statusOverride) {
  return {
    name: planForm.name.trim(),
    cardType: planForm.cardType,
    price: Number(planForm.price),
    durationDays: Number(planForm.durationDays),
    totalSessions: planForm.cardType === 'SESSION' ? Number(planForm.totalSessions) : null,
    description: planForm.description.trim() || null,
    benefits: planForm.benefitsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
    color: planForm.color || '#409EFF',
    tag: planForm.tag.trim() || null,
    recommended: planForm.recommended,
    status: statusOverride || planForm.status,
    sortOrder:
      planForm.sortOrder === null || planForm.sortOrder === undefined || planForm.sortOrder === ''
        ? 0
        : Number(planForm.sortOrder),
  }
}

async function submitPlan() {
  if (!planFormRef.value) return
  const valid = await planFormRef.value.validate().catch(() => false)
  if (!valid) return
  planSubmitting.value = true
  try {
    if (editingPlanId.value) {
      await http.put(`/api/admin/card-plans/${editingPlanId.value}`, buildPlanPayload())
      ElMessage.success('套餐已更新')
    } else {
      await http.post('/api/admin/card-plans', buildPlanPayload())
      ElMessage.success('套餐已创建')
    }
    planDialogVisible.value = false
    await refreshAll()
  } catch {
    // 错误已由 http 拦截器提示，保留弹窗供修改
  } finally {
    planSubmitting.value = false
  }
}

function planRowPayload(row, overrides = {}) {
  return {
    name: row.name,
    cardType: row.cardType,
    price: row.price,
    durationDays: row.durationDays,
    totalSessions: row.totalSessions,
    description: row.description,
    benefits: row.benefits || [],
    color: row.color,
    tag: row.tag,
    recommended: !!row.recommended,
    status: row.status,
    sortOrder: row.sortOrder,
    ...overrides,
  }
}

async function togglePlan(row) {
  const next = row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
  const isActive = next === 'ACTIVE'
  try {
    await ElMessageBox.confirm(
      isActive
        ? `确定上架套餐「${row.name}」吗？上架后会员可购买该套餐。`
        : `确定下架套餐「${row.name}」吗？下架后会员将无法购买，已发行的会员卡不受影响。`,
      isActive ? '上架套餐' : '下架套餐',
      { type: 'warning', confirmButtonText: isActive ? '确定上架' : '确定下架', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.put(`/api/admin/card-plans/${row.id}`, planRowPayload(row, { status: next }))
    ElMessage.success(isActive ? '套餐已上架' : '套餐已下架')
    await refreshAll()
  } catch {
    // 错误已由 http 拦截器提示
  }
}

async function removePlan(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除套餐「${row.name}」吗？仅未售出的套餐可删除，删除后不可恢复。`,
      '删除套餐',
      { type: 'warning', confirmButtonText: '确定删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.delete(`/api/admin/card-plans/${row.id}`)
    ElMessage.success('套餐已删除')
    await refreshAll()
  } catch {
    // 409 等冲突由 http 拦截器提示
  }
}

async function toggleCardStatus(row) {
  const isFreeze = row.status === 'ACTIVE'
  const next = isFreeze ? 'FROZEN' : 'ACTIVE'
  try {
    await ElMessageBox.confirm(
      isFreeze
        ? `确定冻结会员卡「${row.cardNo}」吗？冻结后该卡将无法使用。`
        : `确定解冻会员卡「${row.cardNo}」吗？解冻后该卡恢复生效。`,
      isFreeze ? '冻结会员卡' : '解冻会员卡',
      { type: 'warning', confirmButtonText: isFreeze ? '确定冻结' : '确定解冻', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.patch(`/api/admin/member-cards/${row.id}/status`, { status: next })
    ElMessage.success(isFreeze ? '会员卡已冻结' : '会员卡已解冻')
    await loadCards()
  } catch {
    // 过期/用完等不可恢复的情况由 http 拦截器提示
  }
}

function cardSessionsText(row) {
  if (row.cardType !== 'SESSION') return '不限'
  return `${row.remainingSessions ?? 0}/${row.totalSessions ?? 0}`
}

onMounted(refreshAll)
</script>

<template>
  <div class="page">
    <PageHeader title="会员卡" subtitle="维护会员卡套餐，管理已发行会员卡与冻结解冻">
      <template #actions>
        <el-button v-if="activeTab === 'plans'" type="primary" @click="openCreatePlan">新增套餐</el-button>
        <el-button v-else :loading="cardsLoading" @click="loadCards">刷新</el-button>
      </template>
    </PageHeader>

    <el-card shadow="never">
      <el-tabs v-model="activeTab">
        <el-tab-pane label="会员卡套餐" name="plans">
          <el-alert
            v-if="plansError"
            class="mb-12"
            type="error"
            :closable="false"
            show-icon
            title="套餐列表加载失败，请检查网络后重试"
          >
            <el-button link type="primary" @click="loadPlans">重新加载</el-button>
          </el-alert>

          <div class="toolbar">
            <el-input
              v-model="planKeyword"
              placeholder="搜索套餐名称 / 标签 / 简介"
              clearable
              style="width: 260px"
            />
            <el-button @click="planKeyword = ''">重置</el-button>
            <el-button :loading="plansLoading" @click="loadPlans">刷新</el-button>
            <span class="toolbar-tip muted">共 {{ filteredPlans.length }} 个套餐</span>
          </div>

          <el-table
            v-loading="plansLoading"
            :data="filteredPlans"
            border
            stripe
            row-key="id"
            empty-text="暂无套餐数据"
            style="width: 100%"
          >
            <el-table-column type="expand" width="46">
              <template #default="{ row }">
                <div class="plan-detail">
                  <div><span class="muted">套餐简介：</span>{{ row.description || '—' }}</div>
                  <div class="mt-12">
                    <span class="muted">权益说明：</span>
                    <template v-if="row.benefits && row.benefits.length">
                      <div v-for="(benefit, index) in row.benefits" :key="index" class="benefit-line">
                        {{ index + 1 }}. {{ benefit }}
                      </div>
                    </template>
                    <span v-else>暂无权益说明</span>
                  </div>
                </div>
              </template>
            </el-table-column>
            <el-table-column prop="sortOrder" label="排序" width="56" />
            <el-table-column prop="name" label="套餐名称" min-width="140" show-overflow-tooltip />
            <el-table-column label="卡种" width="84">
              <template #default="{ row }">{{ CARD_TYPE[row.cardType] || row.cardType }}</template>
            </el-table-column>
            <el-table-column label="价格" width="100">
              <template #default="{ row }">{{ formatCurrency(row.price, 2) }}</template>
            </el-table-column>
            <el-table-column label="有效期" width="82">
              <template #default="{ row }">{{ row.durationDays }} 天</template>
            </el-table-column>
            <el-table-column label="次数" width="76">
              <template #default="{ row }">{{ row.cardType === 'SESSION' ? `${row.totalSessions} 次` : '不限' }}</template>
            </el-table-column>
            <el-table-column label="标签 / 推荐" width="150">
              <template #default="{ row }">
                <el-tag v-if="row.tag" size="small" type="info" disable-transitions class="tag-gap">{{ row.tag }}</el-tag>
                <el-tag v-if="row.recommended" size="small" type="success" disable-transitions>推荐</el-tag>
                <span v-if="!row.tag && !row.recommended" class="muted">—</span>
              </template>
            </el-table-column>
            <el-table-column prop="issuedCount" label="已售" width="62" />
            <el-table-column label="状态" width="80">
              <template #default="{ row }"><StatusBadge :status="row.status" kind="plan" /></template>
            </el-table-column>
            <el-table-column label="操作" width="190" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" size="small" @click="openEditPlan(row)">编辑</el-button>
                <el-button
                  link
                  :type="row.status === 'ACTIVE' ? 'warning' : 'success'"
                  size="small"
                  @click="togglePlan(row)"
                >
                  {{ row.status === 'ACTIVE' ? '下架' : '上架' }}
                </el-button>
                <el-button link type="danger" size="small" @click="removePlan(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane :label="`已发行会员卡（${cardTotal}）`" name="cards">
          <el-alert
            v-if="cardsError"
            class="mb-12"
            type="error"
            :closable="false"
            show-icon
            title="已发行会员卡加载失败，请检查网络后重试"
          >
            <el-button link type="primary" @click="loadCards">重新加载</el-button>
          </el-alert>

          <div class="toolbar">
            <el-input
              v-model="cardQuery.keyword"
              placeholder="卡号 / 会员名 / 会员号 / 套餐名"
              clearable
              style="width: 250px"
              @keyup.enter="searchCards"
            />
            <el-select v-model="cardQuery.status" placeholder="全部状态" clearable style="width: 140px">
              <el-option label="7 天内到期" value="EXPIRING" />
              <el-option v-for="(info, key) in CARD_STATUS" :key="key" :label="info.label" :value="key" />
            </el-select>
            <el-button type="primary" @click="searchCards">查询</el-button>
            <el-button @click="resetCardQuery">重置</el-button>
          </div>

          <el-table
            v-loading="cardsLoading"
            :data="cardRows"
            border
            stripe
            empty-text="暂无已发行会员卡"
            style="width: 100%"
          >
            <el-table-column prop="cardNo" label="卡号" min-width="150" show-overflow-tooltip />
            <el-table-column label="会员" min-width="120">
              <template #default="{ row }">
                <div>{{ row.memberName }}</div>
                <div class="cell-sub">{{ row.memberNo }}</div>
              </template>
            </el-table-column>
            <el-table-column prop="planName" label="套餐" min-width="110" show-overflow-tooltip />
            <el-table-column label="卡种" width="76">
              <template #default="{ row }">{{ CARD_TYPE[row.cardType] || row.cardType }}</template>
            </el-table-column>
            <el-table-column label="有效期" min-width="178">
              <template #default="{ row }">{{ row.startDate }} ~ {{ row.endDate }}</template>
            </el-table-column>
            <el-table-column label="剩余次数" width="82">
              <template #default="{ row }">{{ cardSessionsText(row) }}</template>
            </el-table-column>
            <el-table-column label="实付金额" width="96">
              <template #default="{ row }">{{ formatCurrency(row.paidAmount, 2) }}</template>
            </el-table-column>
            <el-table-column label="状态" width="82">
              <template #default="{ row }"><StatusBadge :status="row.status" kind="card" /></template>
            </el-table-column>
            <el-table-column label="操作" width="94" fixed="right">
              <template #default="{ row }">
                <el-button
                  v-if="row.status === 'ACTIVE' || row.status === 'FROZEN'"
                  link
                  :type="row.status === 'ACTIVE' ? 'warning' : 'success'"
                  size="small"
                  @click="toggleCardStatus(row)"
                >
                  {{ row.status === 'ACTIVE' ? '冻结' : '解冻' }}
                </el-button>
                <span v-else class="muted">—</span>
              </template>
            </el-table-column>
          </el-table>

          <div class="table-pager">
            <el-pagination
              background
              layout="total, prev, pager, next"
              :total="cardTotal"
              :page-size="cardQuery.pageSize"
              :current-page="cardQuery.page"
              @current-change="onCardPageChange"
            />
          </div>
        </el-tab-pane>
      </el-tabs>
    </el-card>

    <el-dialog
      v-model="planDialogVisible"
      :title="editingPlanId ? '编辑套餐' : '新增套餐'"
      width="760px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form ref="planFormRef" :model="planForm" :rules="planRules" label-width="100px">
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="套餐名称" prop="name">
              <el-input v-model="planForm.name" maxlength="100" placeholder="请输入套餐名称" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="卡种类型" prop="cardType">
              <el-radio-group v-model="planForm.cardType" @change="onCardTypeChange">
                <el-radio value="DURATION">期限卡</el-radio>
                <el-radio value="SESSION">次卡</el-radio>
              </el-radio-group>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="套餐价格" prop="price">
              <el-input-number
                v-model="planForm.price"
                :min="0"
                :max="99999999.99"
                :precision="2"
                :step="50"
                controls-position="right"
                placeholder="0 表示免费"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="有效期天数" prop="durationDays">
              <el-input-number
                v-model="planForm.durationDays"
                :min="1"
                :max="3650"
                :precision="0"
                controls-position="right"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col v-if="planForm.cardType === 'SESSION'" :span="12">
            <el-form-item label="总次数" prop="totalSessions">
              <el-input-number
                v-model="planForm.totalSessions"
                :min="1"
                :max="1000"
                :precision="0"
                controls-position="right"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="排序" prop="sortOrder">
              <el-input-number
                v-model="planForm.sortOrder"
                :min="0"
                :max="9999"
                :precision="0"
                controls-position="right"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="标签" prop="tag">
              <el-input v-model="planForm.tag" maxlength="30" placeholder="如：入门首选" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="状态" prop="status">
              <el-select v-model="planForm.status" style="width: 100%">
                <el-option label="在售" value="ACTIVE" />
                <el-option label="已下架" value="INACTIVE" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="设为推荐">
              <el-switch v-model="planForm.recommended" />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="套餐简介" prop="description">
              <el-input
                v-model="planForm.description"
                type="textarea"
                :rows="2"
                maxlength="500"
                show-word-limit
                placeholder="选填，套餐的简短介绍"
              />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="权益说明" prop="benefitsText">
              <el-input
                v-model="planForm.benefitsText"
                type="textarea"
                :rows="4"
                maxlength="4000"
                placeholder="每行一条权益，例如：30 天全馆自由训练"
              />
              <div class="form-tip">每行填写一条权益，保存后将在套餐列表的展开行中展示</div>
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="planDialogVisible = false">取消</el-button>
          <el-button type="primary" :loading="planSubmitting" @click="submitPlan">保存</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.toolbar-tip {
  margin-left: auto;
  font-size: 12px;
}
.tag-gap {
  margin-right: 6px;
}
.cell-sub {
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.5;
  color: #909399;
}
.plan-detail {
  padding: 4px 16px 4px 48px;
  font-size: 13px;
  line-height: 1.8;
  color: #303133;
}
.benefit-line {
  padding-left: 12px;
}
</style>
