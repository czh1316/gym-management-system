<script setup>
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import { nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import http, { cleanParams } from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { formatCurrency, formatDateTime, dayjs } from '@/utils/format'
import { CARD_TYPE, CHECKIN_TYPE, INTENSITY } from '@/utils/constants'

const rows = ref([])
const total = ref(0)
const loading = ref(false)
const loadError = ref(false)
const query = reactive({ keyword: '', status: '', page: 1, pageSize: 10 })

const dialogVisible = ref(false)
const editingId = ref(null)
const submitting = ref(false)
const formRef = ref(null)
const form = reactive(emptyForm())

const detailVisible = ref(false)
const detailLoading = ref(false)
const detailError = ref(false)
const detail = ref(null)
const detailId = ref(null)
let detailSeq = 0

function emptyForm() {
  return {
    name: '',
    gender: '男',
    age: null,
    heightCm: null,
    weightKg: null,
    phone: '',
    email: '',
    status: 'ACTIVE',
    joinedAt: dayjs().format('YYYY-MM-DD'),
    emergencyContact: '',
    notes: '',
    initialPassword: '123456',
  }
}

const rules = {
  name: [
    { required: true, message: '请输入姓名', trigger: 'blur' },
    { max: 50, message: '姓名不能超过 50 个字符', trigger: 'blur' },
  ],
  gender: [{ required: true, message: '请选择性别', trigger: 'change' }],
  age: [
    { required: true, message: '请输入年龄', trigger: 'change' },
    { type: 'number', min: 1, max: 120, message: '年龄需在 1-120 之间', trigger: 'change' },
  ],
  heightCm: [
    { required: true, message: '请输入身高', trigger: 'change' },
    { type: 'number', min: 100, max: 250, message: '身高需在 100-250cm 之间', trigger: 'change' },
  ],
  weightKg: [
    { required: true, message: '请输入体重', trigger: 'change' },
    { type: 'number', min: 20, max: 300, message: '体重需在 20-300kg 之间', trigger: 'change' },
  ],
  phone: [
    { required: true, message: '请输入手机号', trigger: 'blur' },
    { max: 20, message: '手机号不能超过 20 个字符', trigger: 'blur' },
  ],
  email: [{ max: 100, message: '邮箱不能超过 100 个字符', trigger: 'blur' }],
  emergencyContact: [{ max: 100, message: '紧急联系人不能超过 100 个字符', trigger: 'blur' }],
  notes: [{ max: 500, message: '备注不能超过 500 个字符', trigger: 'blur' }],
  initialPassword: [
    {
      validator: (rule, value, callback) => {
        if (editingId.value) return callback()
        if (value && (value.length < 6 || value.length > 50)) {
          return callback(new Error('初始密码长度需为 6-50 位'))
        }
        callback()
      },
      trigger: 'blur',
    },
  ],
}

async function load() {
  loading.value = true
  loadError.value = false
  try {
    const res = await http.get('/api/admin/members', { params: cleanParams(query) })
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

function resetQuery() {
  query.keyword = ''
  query.status = ''
  query.page = 1
  load()
}

function onPageChange(page) {
  query.page = page
  load()
}

function openCreate() {
  editingId.value = null
  Object.assign(form, emptyForm())
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
}

function openEdit(row) {
  editingId.value = row.id
  Object.assign(form, {
    name: row.name || '',
    gender: row.gender || '男',
    age: row.age,
    heightCm: row.heightCm,
    weightKg: row.weightKg,
    phone: row.phone || '',
    email: row.email || '',
    status: row.status || 'ACTIVE',
    joinedAt: row.joinedAt || '',
    emergencyContact: row.emergencyContact || '',
    notes: row.notes || '',
    initialPassword: '',
  })
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
}

function buildPayload() {
  const payload = {
    name: form.name.trim(),
    gender: form.gender,
    age: Number(form.age),
    heightCm: Number(form.heightCm),
    weightKg: Number(form.weightKg),
    phone: form.phone.trim(),
    email: form.email.trim() || null,
    status: form.status,
    joinedAt: form.joinedAt || null,
    emergencyContact: form.emergencyContact.trim() || null,
    notes: form.notes.trim() || null,
  }
  if (!editingId.value) {
    payload.initialPassword = (form.initialPassword || '').trim() || '123456'
  }
  return payload
}

async function submit() {
  if (!formRef.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    if (editingId.value) {
      await http.put(`/api/admin/members/${editingId.value}`, buildPayload())
      ElMessage.success('会员信息已更新')
    } else {
      const pwd = (form.initialPassword || '').trim() || '123456'
      const created = await http.post('/api/admin/members', buildPayload())
      ElMessage.success({
        message: `会员创建成功，登录账号：${created.memberNo}，初始密码：${pwd}`,
        duration: 6000,
      })
    }
    dialogVisible.value = false
    await load()
    if (detailVisible.value && detailId.value) fetchDetail()
  } catch {
    // 错误已由 http 拦截器提示，保留弹窗供修改
  } finally {
    submitting.value = false
  }
}

async function toggleStatus(row) {
  const next = row.status === 'ACTIVE' ? 'FROZEN' : 'ACTIVE'
  const isFreeze = next === 'FROZEN'
  try {
    await ElMessageBox.confirm(
      isFreeze
        ? `确定冻结会员「${row.name}」（${row.memberNo}）吗？冻结后该会员将无法登录。`
        : `确定解冻会员「${row.name}」（${row.memberNo}）吗？解冻后该会员可正常登录。`,
      isFreeze ? '冻结会员' : '解冻会员',
      { type: 'warning', confirmButtonText: isFreeze ? '确定冻结' : '确定解冻', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.patch(`/api/admin/members/${row.id}/status`, { status: next })
    ElMessage.success(isFreeze ? '会员已冻结' : '会员已解冻')
    await load()
    if (detailVisible.value && detailId.value === row.id) fetchDetail()
  } catch {
    // 错误已由 http 拦截器提示
  }
}

async function resetPassword(row) {
  try {
    await ElMessageBox.confirm(
      `确定重置会员「${row.name}」（${row.memberNo}）的登录密码吗？重置后原密码立即失效。`,
      '重置密码',
      { type: 'warning', confirmButtonText: '确定重置', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    const res = await http.post(`/api/admin/members/${row.id}/reset-password`, null)
    ElMessage.success({
      message: `密码已重置，登录账号：${row.memberNo}，新密码：${res?.password || '123456'}`,
      duration: 6000,
    })
  } catch {
    // 错误已由 http 拦截器提示
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除会员「${row.name}」（${row.memberNo}）吗？仅无业务记录的会员可删除，删除后不可恢复。`,
      '删除会员',
      { type: 'warning', confirmButtonText: '确定删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.delete(`/api/admin/members/${row.id}`)
    ElMessage.success('会员已删除')
    if (detailVisible.value && detailId.value === row.id) detailVisible.value = false
    await load()
  } catch {
    // 409 等冲突由 http 拦截器提示
  }
}

async function openDetail(row) {
  detailId.value = row.id
  detail.value = null
  detailError.value = false
  detailVisible.value = true
  await fetchDetail()
}

async function fetchDetail() {
  const id = detailId.value
  if (!id) return
  const seq = ++detailSeq
  detailLoading.value = true
  detailError.value = false
  try {
    const res = await http.get(`/api/admin/members/${id}`)
    if (seq !== detailSeq) return
    detail.value = res
  } catch {
    if (seq === detailSeq) detailError.value = true
  } finally {
    if (seq === detailSeq) detailLoading.value = false
  }
}

function remainingText(member) {
  if (!member.activeCardName) return '—'
  if (member.remainingSessions === null || member.remainingSessions === undefined) return '不限'
  return `${member.remainingSessions} 次`
}

function equipmentText(row) {
  const names = (row.equipment || []).map((item) => item.name)
  return names.length ? names.join('、') : '—'
}

const route = useRoute()
const router = useRouter()
onMounted(() => {
  load()
  if (route.query.action === 'new') {
    openCreate()
    const { action, ...rest } = route.query
    router.replace({ query: rest })
  }
})
</script>

<template>
  <div class="page">
    <PageHeader title="会员管理" subtitle="维护会员档案，管理会员状态、会员卡与登录密码">
      <template #actions>
        <el-button type="primary" @click="openCreate"><AppIcon name="plus" :size="17" />新增会员</el-button>
      </template>
    </PageHeader>

    <el-card shadow="never">
      <el-alert
        v-if="loadError"
        class="mb-12"
        type="error"
        :closable="false"
        show-icon
        title="会员列表加载失败，请检查网络后重试"
      >
        <el-button link type="primary" @click="load">重新加载</el-button>
      </el-alert>

      <div class="toolbar">
        <el-input
          v-model="query.keyword"
          placeholder="姓名 / 会员号 / 手机号"
          clearable
          style="width: 260px"
          @keyup.enter="search"
        >
          <template #prefix><AppIcon name="search" :size="17" /></template>
        </el-input>
        <el-select v-model="query.status" placeholder="全部状态" clearable style="width: 130px">
          <el-option label="正常" value="ACTIVE" />
          <el-option label="已冻结" value="FROZEN" />
        </el-select>
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="resetQuery">重置</el-button>
      </div>

      <el-table v-loading="loading" :data="rows" border stripe empty-text="暂无会员数据" style="width: 100%">
        <el-table-column label="姓名 / 会员号" min-width="132">
          <template #default="{ row, $index }">
            <div class="member-cell">
              <span class="initial" :class="'initial-' + $index % 4" aria-hidden="true">{{ row.name?.[0] }}</span>
              <div><strong>{{ row.name }}</strong><div class="cell-sub">{{ row.memberNo }}</div></div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="性别 / 年龄" width="94">
          <template #default="{ row }">{{ row.gender }} / {{ row.age }} 岁</template>
        </el-table-column>
        <el-table-column prop="phone" label="手机号" width="116" />
        <el-table-column label="当前会员卡" min-width="150">
          <template #default="{ row }">
            <template v-if="row.activeCardName">
              <div>{{ row.activeCardName }}</div>
              <div class="cell-sub">
                至 {{ row.cardExpireDate || '—' }}
                <template v-if="row.remainingSessions !== null && row.remainingSessions !== undefined">
                  · 剩 {{ row.remainingSessions }} 次
                </template>
              </div>
            </template>
            <span v-else class="muted">无有效卡</span>
          </template>
        </el-table-column>
        <el-table-column prop="totalCheckins" label="累计打卡" width="84" />
        <el-table-column label="状态" width="80">
          <template #default="{ row }"><StatusBadge :status="row.status" kind="member" /></template>
        </el-table-column>
        <el-table-column prop="joinedAt" label="加入日期" width="106" />
        <el-table-column label="操作" width="232" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openDetail(row)">详情</el-button>
            <el-button link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
            <el-button
              link
              :type="row.status === 'ACTIVE' ? 'warning' : 'success'"
              size="small"
              @click="toggleStatus(row)"
            >
              {{ row.status === 'ACTIVE' ? '冻结' : '解冻' }}
            </el-button>
            <el-button link type="primary" size="small" @click="resetPassword(row)">重置密码</el-button>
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
      :title="editingId ? '编辑会员' : '新增会员'"
      width="720px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="姓名" prop="name">
              <el-input v-model="form.name" maxlength="50" placeholder="请输入会员姓名" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="性别" prop="gender">
              <el-radio-group v-model="form.gender">
                <el-radio value="男">男</el-radio>
                <el-radio value="女">女</el-radio>
              </el-radio-group>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="年龄" prop="age">
              <el-input-number
                v-model="form.age"
                :min="1"
                :max="120"
                :precision="0"
                controls-position="right"
                placeholder="1-120"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="手机号" prop="phone">
              <el-input v-model="form.phone" maxlength="20" placeholder="请输入手机号" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="身高（cm）" prop="heightCm">
              <el-input-number
                v-model="form.heightCm"
                :min="100"
                :max="250"
                :precision="1"
                :step="1"
                controls-position="right"
                placeholder="100-250"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="体重（kg）" prop="weightKg">
              <el-input-number
                v-model="form.weightKg"
                :min="20"
                :max="300"
                :precision="1"
                :step="1"
                controls-position="right"
                placeholder="20-300"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="邮箱" prop="email">
              <el-input v-model="form.email" maxlength="100" placeholder="选填" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="加入日期" prop="joinedAt">
              <el-date-picker
                v-model="form.joinedAt"
                type="date"
                value-format="YYYY-MM-DD"
                format="YYYY-MM-DD"
                placeholder="请选择加入日期"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="会员状态" prop="status">
              <el-select v-model="form.status" style="width: 100%">
                <el-option label="正常" value="ACTIVE" />
                <el-option label="已冻结" value="FROZEN" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="紧急联系人" prop="emergencyContact">
              <el-input v-model="form.emergencyContact" maxlength="100" placeholder="选填，姓名及电话" />
            </el-form-item>
          </el-col>
          <el-col v-if="!editingId" :span="12">
            <el-form-item label="初始密码" prop="initialPassword">
              <el-input
                v-model="form.initialPassword"
                maxlength="50"
                show-password
                placeholder="默认 123456"
              />
              <div class="form-tip">登录账号为系统生成的会员号，留空默认密码 123456</div>
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="备注" prop="notes">
              <el-input
                v-model="form.notes"
                type="textarea"
                :rows="3"
                maxlength="500"
                show-word-limit
                placeholder="选填，如训练目标、身体情况等"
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

    <el-drawer v-model="detailVisible" title="会员详情" size="760px" destroy-on-close>
      <div v-loading="detailLoading" class="detail-body">
        <el-alert
          v-if="detailError"
          class="mb-12"
          type="error"
          :closable="false"
          show-icon
          title="会员详情加载失败，请检查网络后重试"
        >
          <el-button link type="primary" @click="fetchDetail">重新加载</el-button>
        </el-alert>

        <template v-if="detail">
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="会员号">{{ detail.member.memberNo }}</el-descriptions-item>
            <el-descriptions-item label="姓名">{{ detail.member.name }}</el-descriptions-item>
            <el-descriptions-item label="性别 / 年龄">
              {{ detail.member.gender }} / {{ detail.member.age }} 岁
            </el-descriptions-item>
            <el-descriptions-item label="会员状态">
              <StatusBadge :status="detail.member.status" kind="member" />
            </el-descriptions-item>
            <el-descriptions-item label="手机号">{{ detail.member.phone }}</el-descriptions-item>
            <el-descriptions-item label="邮箱">{{ detail.member.email || '—' }}</el-descriptions-item>
            <el-descriptions-item label="身高 / 体重">
              {{ detail.member.heightCm }} cm / {{ detail.member.weightKg }} kg
            </el-descriptions-item>
            <el-descriptions-item label="加入日期">{{ detail.member.joinedAt }}</el-descriptions-item>
            <el-descriptions-item label="当前会员卡">
              {{ detail.member.activeCardName || '无有效卡' }}
            </el-descriptions-item>
            <el-descriptions-item label="卡到期日">{{ detail.member.cardExpireDate || '—' }}</el-descriptions-item>
            <el-descriptions-item label="剩余次数">
              {{ remainingText(detail.member) }}
            </el-descriptions-item>
            <el-descriptions-item label="累计打卡">{{ detail.member.totalCheckins }} 次</el-descriptions-item>
            <el-descriptions-item label="紧急联系人" :span="2">
              {{ detail.member.emergencyContact || '—' }}
            </el-descriptions-item>
            <el-descriptions-item label="备注" :span="2">{{ detail.member.notes || '—' }}</el-descriptions-item>
          </el-descriptions>

          <el-divider content-position="left">会员卡（{{ detail.cards?.length || 0 }}）</el-divider>
          <el-table :data="detail.cards || []" border stripe size="small" empty-text="暂无会员卡">
            <el-table-column prop="cardNo" label="卡号" min-width="124" show-overflow-tooltip />
            <el-table-column prop="planName" label="套餐" min-width="96" show-overflow-tooltip />
            <el-table-column label="类型" width="68">
              <template #default="{ row }">{{ CARD_TYPE[row.cardType] || row.cardType }}</template>
            </el-table-column>
            <el-table-column label="有效期" min-width="168">
              <template #default="{ row }">{{ row.startDate }} ~ {{ row.endDate }}</template>
            </el-table-column>
            <el-table-column label="次数" width="70">
              <template #default="{ row }">
                {{ row.cardType === 'SESSION' ? `${row.usedSessions ?? 0}/${row.totalSessions}` : '不限' }}
              </template>
            </el-table-column>
            <el-table-column label="状态" width="82">
              <template #default="{ row }"><StatusBadge :status="row.status" kind="card" /></template>
            </el-table-column>
            <el-table-column label="实付" width="88">
              <template #default="{ row }">{{ formatCurrency(row.paidAmount, 2) }}</template>
            </el-table-column>
          </el-table>

          <el-divider content-position="left">最近打卡（{{ detail.checkins?.length || 0 }}）</el-divider>
          <el-table :data="detail.checkins || []" border stripe size="small" empty-text="暂无打卡记录">
            <el-table-column label="打卡时间" width="104">
              <template #default="{ row }">{{ formatDateTime(row.checkinTime) }}</template>
            </el-table-column>
            <el-table-column prop="venueName" label="场地" min-width="98" show-overflow-tooltip />
            <el-table-column label="类型" width="78">
              <template #default="{ row }">{{ CHECKIN_TYPE[row.checkinType] || row.checkinType }}</template>
            </el-table-column>
            <el-table-column label="时长" width="68">
              <template #default="{ row }">{{ row.durationMinutes }} 分钟</template>
            </el-table-column>
            <el-table-column label="强度" width="64">
              <template #default="{ row }">{{ INTENSITY[row.intensity] || row.intensity }}</template>
            </el-table-column>
            <el-table-column label="使用器械" min-width="140" show-overflow-tooltip>
              <template #default="{ row }">{{ equipmentText(row) }}</template>
            </el-table-column>
          </el-table>

          <el-divider content-position="left">最近预约（{{ detail.bookings?.length || 0 }}）</el-divider>
          <el-table :data="detail.bookings || []" border stripe size="small" empty-text="暂无预约记录">
            <el-table-column label="预约时间" width="104">
              <template #default="{ row }">{{ formatDateTime(row.startTime) }}</template>
            </el-table-column>
            <el-table-column label="类型" width="64">
              <template #default="{ row }">{{ row.type === 'CLASS' ? '团课' : '私教' }}</template>
            </el-table-column>
            <el-table-column prop="itemName" label="项目" min-width="110" show-overflow-tooltip />
            <el-table-column prop="coachName" label="教练" width="76" show-overflow-tooltip />
            <el-table-column label="状态" width="80">
              <template #default="{ row }"><StatusBadge :status="row.status" kind="booking" /></template>
            </el-table-column>
          </el-table>
        </template>
      </div>
    </el-drawer>
  </div>
</template>

<style scoped>
.member-cell { display:flex; gap:9px; align-items:center; }
.member-cell strong { font-size:14px; color:var(--ink); }
.initial { flex:none; width:34px; height:34px; border-radius:50%; display:grid; place-items:center; font-weight:650; background:#dff4e9; color:#0c765f; }
.initial-1 { background:#eeebfa; color:#5b4ea5; }
.initial-2 { background:#fbeedc; color:#925114; }
.initial-3 { background:#e4f0fa; color:#366695; }
.cell-sub {
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.5;
  color: #909399;
}
.detail-body {
  min-height: 260px;
}
</style>
