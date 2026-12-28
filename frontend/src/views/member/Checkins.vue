<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import { INTENSITY } from '@/utils/constants'
import { formatFullDateTime } from '@/utils/format'

const router = useRouter()

const DURATION_PRESETS = [30, 45, 60, 90, 120]

// ---------- 统计 / 会员卡状态 ----------
const dashboard = ref(null)
const dashboardLoading = ref(true)
const dashboardError = ref('')

const hasActiveCard = computed(() => Boolean(dashboard.value?.activeCard))
const formDisabled = computed(() => !hasActiveCard.value)

async function loadDashboard() {
  dashboardLoading.value = true
  dashboardError.value = ''
  try {
    dashboard.value = await http.get('/api/member/dashboard')
  } catch (err) {
    dashboardError.value = err?.message || '统计信息加载失败'
  } finally {
    dashboardLoading.value = false
  }
}

// ---------- 场地 ----------
const venues = ref([])
const venuesLoading = ref(false)
const venuesError = ref('')

async function loadVenues() {
  venuesLoading.value = true
  venuesError.value = ''
  try {
    venues.value = (await http.get('/api/member/venues')) || []
  } catch (err) {
    venuesError.value = err?.message || '场地加载失败'
    venues.value = []
  } finally {
    venuesLoading.value = false
  }
}

// ---------- 器械 ----------
const equipmentScope = ref('current')
const equipmentOptions = ref([])
const equipmentLoading = ref(false)
const equipmentError = ref('')
let equipmentSeq = 0

async function loadEquipment() {
  const seq = ++equipmentSeq
  equipmentError.value = ''
  if (equipmentScope.value === 'current' && !form.venueId) {
    equipmentOptions.value = []
    equipmentLoading.value = false
    return
  }
  equipmentLoading.value = true
  try {
    let data
    if (equipmentScope.value === 'current') {
      data = await http.get('/api/member/equipment', { params: { venueId: form.venueId } })
    } else {
      data = await http.get('/api/member/equipment')
    }
    if (seq !== equipmentSeq) return
    equipmentOptions.value = data || []
    const validIds = new Set(equipmentOptions.value.map((item) => item.id))
    form.equipmentIds = form.equipmentIds.filter((id) => validIds.has(id))
  } catch (err) {
    if (seq !== equipmentSeq) return
    equipmentError.value = err?.message || '器械加载失败'
    equipmentOptions.value = []
    form.equipmentIds = []
  } finally {
    if (seq === equipmentSeq) equipmentLoading.value = false
  }
}

const equipmentPlaceholder = computed(() => {
  if (equipmentScope.value === 'current' && !form.venueId) return '请先选择打卡场地'
  return '请选择使用的器械（可多选，最多 5 件）'
})

function equipmentLabel(item) {
  return equipmentScope.value === 'all' ? `${item.name}（${item.venueName}）` : item.name
}

// ---------- 打卡表单 ----------
const formRef = ref(null)
const submitting = ref(false)
const form = reactive({
  venueId: null,
  durationMinutes: 60,
  intensity: 'MEDIUM',
  equipmentIds: [],
  note: '',
})

const rules = {
  venueId: [{ required: true, message: '请选择打卡场地', trigger: 'change' }],
  durationMinutes: [
    { required: true, message: '请填写打卡时长', trigger: 'change' },
    {
      type: 'number',
      min: 15,
      max: 240,
      message: '打卡时长需在 15-240 分钟之间',
      trigger: 'change',
    },
  ],
  intensity: [{ required: true, message: '请选择运动强度', trigger: 'change' }],
  equipmentIds: [
    {
      validator: (rule, value, callback) => {
        if (Array.isArray(value) && value.length > 5) {
          callback(new Error('最多选择 5 件器械'))
        } else {
          callback()
        }
      },
      trigger: 'change',
    },
  ],
}

function onVenueChange() {
  form.equipmentIds = []
  loadEquipment()
  formRef.value?.validateField('venueId').catch(() => {})
}

function onScopeChange() {
  form.equipmentIds = []
  loadEquipment()
}

function applyDuration(minutes) {
  form.durationMinutes = minutes
}

function resetForm() {
  form.venueId = null
  form.durationMinutes = 60
  form.intensity = 'MEDIUM'
  form.equipmentIds = []
  form.note = ''
  equipmentScope.value = 'current'
  equipmentOptions.value = []
  equipmentError.value = ''
  equipmentSeq += 1
  equipmentLoading.value = false
  nextTick(() => formRef.value?.clearValidate())
}

async function submitCheckin() {
  if (formDisabled.value || submitting.value) return
  if (!formRef.value) return
  try {
    await formRef.value.validate()
  } catch {
    return
  }
  submitting.value = true
  try {
    await http.post('/api/member/checkins', {
      venueId: form.venueId,
      durationMinutes: form.durationMinutes,
      intensity: form.intensity,
      equipmentIds: [...form.equipmentIds],
      note: form.note.trim(),
    })
    ElMessage.success('打卡成功，已记录本次训练')
    resetForm()
    historyQuery.page = 1
    await Promise.all([loadDashboard(), loadHistory()])
  } catch {
    // 错误已由全局提示（如无有效卡、器械失效等），保留表单内容供调整
  } finally {
    submitting.value = false
  }
}

// ---------- 打卡历史 ----------
const history = ref([])
const historyTotal = ref(0)
const historyLoading = ref(true)
const historyError = ref('')
const historyQuery = reactive({ page: 1, pageSize: 10 })

async function loadHistory() {
  historyLoading.value = true
  historyError.value = ''
  try {
    const result = await http.get('/api/member/checkins', {
      params: { page: historyQuery.page, pageSize: historyQuery.pageSize },
    })
    history.value = result?.items || []
    historyTotal.value = result?.total || 0
  } catch (err) {
    historyError.value = err?.message || '打卡记录加载失败'
  } finally {
    historyLoading.value = false
  }
}

function onHistoryPageChange(page) {
  historyQuery.page = page
  loadHistory()
}

function intensityTag(intensity) {
  if (intensity === 'LOW') return 'success'
  if (intensity === 'HIGH') return 'danger'
  return 'warning'
}

function equipmentText(row) {
  if (!row.equipment || !row.equipment.length) return '—'
  return row.equipment.map((item) => item.name).join('、')
}

function loadAll() {
  loadDashboard()
  loadVenues()
  loadHistory()
  loadEquipment()
}

onMounted(loadAll)
</script>

<template>
  <div class="page">
    <PageHeader title="健身打卡" subtitle="记录每一次训练，提交后将自动累计打卡次数与训练时长" />

    <div v-if="dashboardError" class="mb-16">
      <el-alert :title="`加载失败：${dashboardError}`" type="error" :closable="false" show-icon />
      <el-button type="primary" class="mt-12" @click="loadAll">重新加载</el-button>
    </div>

    <el-alert
      v-if="dashboard && !hasActiveCard"
      type="warning"
      :closable="false"
      show-icon
      class="mb-16"
    >
      <template #title>当前没有有效的会员卡，暂时无法打卡</template>
      <span>
        请先前往会员卡页面购买或续费会员卡，
        <el-button link type="primary" @click="router.push('/member/cards')">去会员卡</el-button>
      </span>
    </el-alert>

    <div v-loading="dashboardLoading" class="stats-wrap mb-16">
      <el-row v-if="dashboard" :gutter="16">
        <el-col :xs="12" :sm="12" :md="6">
          <StatCard label="累计打卡" icon="fingerprint" :value="dashboard.stats.totalCheckins" suffix="次" hint="全部已记录的打卡" />
        </el-col>
        <el-col :xs="12" :sm="12" :md="6">
          <StatCard label="本月打卡" icon="calendar-check" :value="dashboard.stats.monthCheckins" suffix="次" hint="本月已完成的打卡" />
        </el-col>
        <el-col :xs="12" :sm="12" :md="6">
          <StatCard
            label="累计训练时长" icon="clock"
            :value="dashboard.stats.trainingMinutes"
            suffix="分钟"
            hint="全部打卡累计分钟数"
          />
        </el-col>
        <el-col :xs="12" :sm="12" :md="6">
          <StatCard
            label="连续打卡" icon="activity"
            :value="dashboard.stats.streakDays"
            suffix="天"
            hint="截至今天 / 昨天的连续打卡"
          />
        </el-col>
      </el-row>
    </div>

    <el-card shadow="never" class="mb-16">
      <template #header>
        <div class="card-head">
          <span>填写打卡</span>
          <span class="muted small">带 * 为必填项，提交后自动计算消耗热量</span>
        </div>
      </template>

      <div v-if="venuesError" class="mb-12">
        <el-alert :title="`场地加载失败：${venuesError}`" type="error" :closable="false" show-icon />
        <el-button type="primary" size="small" class="mt-12" @click="loadVenues">重试</el-button>
      </div>

      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-width="96px"
        :disabled="formDisabled"
        @submit.prevent
      >
        <el-row :gutter="20">
          <el-col :xs="24" :md="12">
            <el-form-item label="打卡场地" prop="venueId">
              <el-select
                v-model="form.venueId"
                placeholder="请选择打卡场地"
                clearable
                :loading="venuesLoading"
                style="width: 100%"
                @change="onVenueChange"
              >
                <el-option
                  v-for="venue in venues"
                  :key="venue.id"
                  :label="`${venue.name}（${venue.type}）`"
                  :value="venue.id"
                >
                  <span>{{ venue.name }}</span>
                  <span class="option-meta">{{ venue.type }} · {{ venue.location }}</span>
                </el-option>
              </el-select>
              <div class="form-tip">仅展示当前可用于打卡的场地。</div>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :md="12">
            <el-form-item label="运动强度" prop="intensity">
              <el-radio-group v-model="form.intensity">
                <el-radio-button v-for="(label, key) in INTENSITY" :key="key" :value="key">
                  {{ label }}
                </el-radio-button>
              </el-radio-group>
              <div class="form-tip">轻松约 5 千卡/分钟，适中约 7 千卡/分钟，高强度约 9 千卡/分钟。</div>
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="打卡时长" prop="durationMinutes">
              <div class="duration-row">
                <el-input-number
                  v-model="form.durationMinutes"
                  :min="15"
                  :max="240"
                  :step="5"
                  controls-position="right"
                  style="width: 150px"
                />
                <span class="muted">分钟</span>
                <el-button
                  v-for="minutes in DURATION_PRESETS"
                  :key="minutes"
                  size="small"
                  :type="form.durationMinutes === minutes ? 'primary' : ''"
                  @click="applyDuration(minutes)"
                >
                  {{ minutes }} 分钟
                </el-button>
              </div>
              <div class="form-tip">时长范围 15–240 分钟，可直接输入或点击预设时长。</div>
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="使用器械" prop="equipmentIds">
              <div class="equipment-head">
                <el-radio-group v-model="equipmentScope" size="small" @change="onScopeChange">
                  <el-radio-button value="current">仅当前场地</el-radio-button>
                  <el-radio-button value="all">全部器械</el-radio-button>
                </el-radio-group>
                <span class="muted small">最多选择 5 件，可不选</span>
              </div>
              <el-select
                v-model="form.equipmentIds"
                multiple
                filterable
                :multiple-limit="5"
                :loading="equipmentLoading"
                :placeholder="equipmentPlaceholder"
                style="width: 100%"
              >
                <el-option
                  v-for="item in equipmentOptions"
                  :key="item.id"
                  :label="equipmentLabel(item)"
                  :value="item.id"
                >
                  <span>{{ item.name }}</span>
                  <span class="option-meta">{{ item.category }} · {{ item.venueName }}</span>
                </el-option>
              </el-select>
              <div v-if="equipmentError" class="form-tip">
                <span class="error-text">器械加载失败：{{ equipmentError }}</span>
                <el-button link type="primary" size="small" @click="loadEquipment">重试</el-button>
              </div>
              <div v-else class="form-tip">
                {{
                  equipmentScope === 'current'
                    ? '当前展示所选场地的正常可用器械，可切换为“全部器械”。'
                    : '当前展示全部场地的正常可用器械。'
                }}
              </div>
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="备注" prop="note">
              <el-input
                v-model="form.note"
                type="textarea"
                :rows="3"
                maxlength="500"
                show-word-limit
                placeholder="选填：本次训练的内容、感受或需要记录的信息"
              />
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item>
          <el-button
            type="primary"
            :loading="submitting"
            :disabled="formDisabled"
            @click="submitCheckin"
          >
            提交打卡
          </el-button>
          <el-button :disabled="submitting" @click="resetForm">重置</el-button>
          <span v-if="dashboard && !hasActiveCard" class="muted small">
            当前无有效会员卡，暂不能提交打卡
          </span>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <div class="card-head">
          <span>打卡历史</span>
          <span class="muted small">共 {{ historyTotal }} 条</span>
        </div>
      </template>

      <div v-if="historyError" class="mb-12">
        <el-alert :title="`打卡记录加载失败：${historyError}`" type="error" :closable="false" show-icon />
        <el-button type="primary" size="small" class="mt-12" @click="loadHistory">重试</el-button>
      </div>

      <el-table
        v-loading="historyLoading"
        :data="history"
        border
        stripe
        style="width: 100%"
        empty-text="暂无打卡记录，完成一次训练后就来打卡吧"
      >
        <el-table-column label="打卡时间" width="160">
          <template #default="{ row }">{{ formatFullDateTime(row.checkinTime) }}</template>
        </el-table-column>
        <el-table-column prop="venueName" label="场地" min-width="130" />
        <el-table-column label="时长" width="90">
          <template #default="{ row }">{{ row.durationMinutes }} 分钟</template>
        </el-table-column>
        <el-table-column label="强度" width="90">
          <template #default="{ row }">
            <el-tag :type="intensityTag(row.intensity)" size="small">
              {{ INTENSITY[row.intensity] || row.intensity }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="热量" width="90">
          <template #default="{ row }">{{ row.calories }} 千卡</template>
        </el-table-column>
        <el-table-column label="器械" min-width="170">
          <template #default="{ row }">{{ equipmentText(row) }}</template>
        </el-table-column>
        <el-table-column label="备注" min-width="170" show-overflow-tooltip>
          <template #default="{ row }">{{ row.note || '—' }}</template>
        </el-table-column>
      </el-table>

      <div class="table-pager">
        <el-pagination
          background
          layout="total, prev, pager, next"
          :total="historyTotal"
          :page-size="historyQuery.pageSize"
          :current-page="historyQuery.page"
          @current-change="onHistoryPageChange"
        />
      </div>
    </el-card>
  </div>
</template>

<style scoped>
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.small {
  font-size: 12px;
  line-height: 1.6;
}
.stats-wrap {
  min-height: 96px;
}
.duration-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  width: 100%;
}
.duration-row .el-button + .el-button {
  margin-left: 0;
}
.equipment-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 8px;
  width: 100%;
}
.option-meta {
  margin-left: 10px;
  font-size: 12px;
  color: #909399;
}
.error-text {
  color: #f56c6c;
}
</style>
