<script setup>
import { nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { formatCurrency, dayjs } from '@/utils/format'

const rows = ref([])
const total = ref(0)
const loading = ref(false)
const loadError = ref(false)
const query = reactive({ keyword: '', status: '', page: 1, pageSize: 10 })

const dialogVisible = ref(false)
const editingId = ref(null)
const editingUsername = ref('')
const submitting = ref(false)
const formRef = ref(null)
const form = reactive(emptyForm())

function emptyForm() {
  return {
    name: '',
    gender: '男',
    phone: '',
    email: '',
    username: '',
    password: '123456',
    specialty: '',
    title: '',
    yearsExperience: 0,
    hourlyRate: 0,
    hireDate: dayjs().format('YYYY-MM-DD'),
    bio: '',
    status: 'ACTIVE',
  }
}

function rangeRule(label, min, max) {
  return {
    validator: (rule, value, callback) => {
      if (value === null || value === undefined || value === '') return callback()
      const num = Number(value)
      if (!Number.isFinite(num) || num < min || num > max) {
        return callback(new Error(`${label}需在 ${min}-${max} 之间`))
      }
      callback()
    },
    trigger: 'change',
  }
}

const rules = {
  name: [
    { required: true, message: '请输入姓名', trigger: 'blur' },
    { max: 50, message: '姓名不能超过 50 个字符', trigger: 'blur' },
  ],
  gender: [{ required: true, message: '请选择性别', trigger: 'change' }],
  phone: [
    { required: true, message: '请输入手机号', trigger: 'blur' },
    { max: 20, message: '手机号不能超过 20 个字符', trigger: 'blur' },
  ],
  email: [{ max: 100, message: '邮箱不能超过 100 个字符', trigger: 'blur' }],
  username: [
    {
      validator: (rule, value, callback) => {
        if (editingId.value) return callback()
        const text = (value || '').trim()
        if (text && (text.length < 3 || text.length > 50)) {
          return callback(new Error('登录账号长度需为 3-50 位'))
        }
        callback()
      },
      trigger: 'blur',
    },
  ],
  password: [
    {
      validator: (rule, value, callback) => {
        if (editingId.value) return callback()
        const text = (value || '').trim()
        if (text && (text.length < 6 || text.length > 50)) {
          return callback(new Error('登录密码长度需为 6-50 位'))
        }
        callback()
      },
      trigger: 'blur',
    },
  ],
  specialty: [
    { required: true, message: '请输入擅长领域', trigger: 'blur' },
    { max: 100, message: '擅长领域不能超过 100 个字符', trigger: 'blur' },
  ],
  title: [
    { required: true, message: '请输入职称', trigger: 'blur' },
    { max: 100, message: '职称不能超过 100 个字符', trigger: 'blur' },
  ],
  yearsExperience: [rangeRule('从业年限', 0, 60)],
  hourlyRate: [rangeRule('课时费', 0, 99999.99)],
  bio: [{ max: 1000, message: '个人简介不能超过 1000 个字符', trigger: 'blur' }],
}

function cleanParams(source) {
  const params = {}
  Object.entries(source).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) params[key] = value
  })
  return params
}

async function load() {
  loading.value = true
  loadError.value = false
  try {
    const res = await http.get('/api/admin/coaches', { params: cleanParams(query) })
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
  editingUsername.value = ''
  Object.assign(form, emptyForm())
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
}

function openEdit(row) {
  editingId.value = row.id
  editingUsername.value = row.username || ''
  Object.assign(form, {
    name: row.name || '',
    gender: row.gender || '男',
    phone: row.phone || '',
    email: row.email || '',
    username: '',
    password: '',
    specialty: row.specialty || '',
    title: row.title || '',
    yearsExperience: row.yearsExperience ?? 0,
    hourlyRate: row.hourlyRate ?? 0,
    hireDate: row.hireDate || '',
    bio: row.bio || '',
    status: row.status || 'ACTIVE',
  })
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
}

function buildPayload() {
  const payload = {
    name: form.name.trim(),
    gender: form.gender,
    phone: form.phone.trim(),
    email: form.email.trim() || null,
    specialty: form.specialty.trim(),
    title: form.title.trim(),
    yearsExperience: form.yearsExperience === null || form.yearsExperience === undefined ? 0 : Number(form.yearsExperience),
    hourlyRate: form.hourlyRate === null || form.hourlyRate === undefined ? 0 : Number(form.hourlyRate),
    hireDate: form.hireDate || null,
    bio: form.bio.trim() || null,
    status: form.status,
  }
  if (!editingId.value) {
    const username = form.username.trim()
    const password = (form.password || '').trim()
    if (username) payload.username = username
    if (password) payload.password = password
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
      await http.put(`/api/admin/coaches/${editingId.value}`, buildPayload())
      ElMessage.success('教练信息已更新')
    } else {
      const pwd = (form.password || '').trim() || '123456'
      const created = await http.post('/api/admin/coaches', buildPayload())
      ElMessage.success({
        message: `教练创建成功，登录账号：${created.username}，初始密码：${pwd}`,
        duration: 6000,
      })
    }
    dialogVisible.value = false
    await load()
  } catch {
    // 错误已由 http 拦截器提示，保留弹窗供修改
  } finally {
    submitting.value = false
  }
}

async function toggleStatus(row) {
  const isActive = row.status === 'ACTIVE'
  const next = isActive ? 'INACTIVE' : 'ACTIVE'
  try {
    await ElMessageBox.confirm(
      isActive
        ? `确定停用教练「${row.name}」（${row.coachNo}）吗？停用后该教练将无法登录，且不可被排入新课程。`
        : `确定恢复教练「${row.name}」（${row.coachNo}）为在职状态吗？恢复后可正常登录并被排课。`,
      isActive ? '停用教练' : '恢复在职',
      { type: 'warning', confirmButtonText: isActive ? '确定停用' : '确定恢复', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.patch(`/api/admin/coaches/${row.id}/status`, { status: next })
    ElMessage.success(isActive ? '教练已停用' : '教练已恢复在职')
    await load()
  } catch {
    // 错误已由 http 拦截器提示
  }
}

async function resetPassword(row) {
  try {
    await ElMessageBox.confirm(
      `确定重置教练「${row.name}」的登录密码吗？重置后原密码立即失效。`,
      '重置密码',
      { type: 'warning', confirmButtonText: '确定重置', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    const res = await http.post(`/api/admin/coaches/${row.id}/reset-password`, null)
    ElMessage.success({
      message: `密码已重置，登录账号：${row.username}，新密码：${res?.password || '123456'}`,
      duration: 6000,
    })
  } catch {
    // 错误已由 http 拦截器提示
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除教练「${row.name}」（${row.coachNo}）吗？仅无业务记录的教练可删除，删除后不可恢复。`,
      '删除教练',
      { type: 'warning', confirmButtonText: '确定删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.delete(`/api/admin/coaches/${row.id}`)
    ElMessage.success('教练已删除')
    await load()
  } catch {
    // 409 等冲突由 http 拦截器提示
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader title="教练管理" subtitle="维护教练档案与登录账号，管理在职状态和排课资格">
      <template #actions>
        <el-button type="primary" @click="openCreate">新增教练</el-button>
      </template>
    </PageHeader>

    <el-card shadow="never">
      <el-alert
        v-if="loadError"
        class="mb-12"
        type="error"
        :closable="false"
        show-icon
        title="教练列表加载失败，请检查网络后重试"
      >
        <el-button link type="primary" @click="load">重新加载</el-button>
      </el-alert>

      <div class="toolbar">
        <el-input
          v-model="query.keyword"
          placeholder="姓名 / 教练编号 / 手机号 / 账号"
          clearable
          style="width: 260px"
          @keyup.enter="search"
        />
        <el-select v-model="query.status" placeholder="全部状态" clearable style="width: 130px">
          <el-option label="在职" value="ACTIVE" />
          <el-option label="已停用" value="INACTIVE" />
        </el-select>
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="resetQuery">重置</el-button>
      </div>

      <el-table v-loading="loading" :data="rows" border stripe empty-text="暂无教练数据" style="width: 100%">
        <el-table-column prop="coachNo" label="教练编号" width="80" />
        <el-table-column label="姓名 / 职称" min-width="122">
          <template #default="{ row }">
            <div>{{ row.name }}</div>
            <div class="cell-sub">{{ row.gender }} · {{ row.title }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="username" label="登录账号" width="96" show-overflow-tooltip />
        <el-table-column prop="phone" label="手机号" width="112" />
        <el-table-column prop="specialty" label="擅长领域" min-width="112" show-overflow-tooltip />
        <el-table-column label="从业年限" width="76">
          <template #default="{ row }">{{ row.yearsExperience }} 年</template>
        </el-table-column>
        <el-table-column label="课时费" width="92">
          <template #default="{ row }">{{ formatCurrency(row.hourlyRate, 2) }}</template>
        </el-table-column>
        <el-table-column prop="studentCount" label="学员数" width="70" />
        <el-table-column label="状态" width="78">
          <template #default="{ row }"><StatusBadge :status="row.status" kind="coach" /></template>
        </el-table-column>
        <el-table-column label="操作" width="232" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
            <el-button
              link
              :type="row.status === 'ACTIVE' ? 'warning' : 'success'"
              size="small"
              @click="toggleStatus(row)"
            >
              {{ row.status === 'ACTIVE' ? '停用' : '恢复在职' }}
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
      :title="editingId ? '编辑教练' : '新增教练'"
      width="760px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="姓名" prop="name">
              <el-input v-model="form.name" maxlength="50" placeholder="请输入教练姓名" />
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
            <el-form-item label="手机号" prop="phone">
              <el-input v-model="form.phone" maxlength="20" placeholder="请输入手机号" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="邮箱" prop="email">
              <el-input v-model="form.email" maxlength="100" placeholder="选填" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="擅长领域" prop="specialty">
              <el-input v-model="form.specialty" maxlength="100" placeholder="如：瑜伽普拉提 / 力量塑形" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="职称" prop="title">
              <el-input v-model="form.title" maxlength="100" placeholder="如：高级瑜伽导师" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="从业年限" prop="yearsExperience">
              <el-input-number
                v-model="form.yearsExperience"
                :min="0"
                :max="60"
                :precision="0"
                controls-position="right"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="课时费" prop="hourlyRate">
              <el-input-number
                v-model="form.hourlyRate"
                :min="0"
                :max="99999.99"
                :precision="2"
                :step="50"
                controls-position="right"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="入职日期" prop="hireDate">
              <el-date-picker
                v-model="form.hireDate"
                type="date"
                value-format="YYYY-MM-DD"
                format="YYYY-MM-DD"
                placeholder="请选择入职日期"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="状态" prop="status">
              <el-select v-model="form.status" style="width: 100%">
                <el-option label="在职" value="ACTIVE" />
                <el-option label="已停用" value="INACTIVE" />
              </el-select>
            </el-form-item>
          </el-col>
          <template v-if="editingId">
            <el-col :span="12">
              <el-form-item label="登录账号">
                <el-input :model-value="editingUsername" disabled />
                <div class="form-tip">登录账号创建后不可修改</div>
              </el-form-item>
            </el-col>
          </template>
          <template v-else>
            <el-col :span="12">
              <el-form-item label="登录账号" prop="username">
                <el-input v-model="form.username" maxlength="50" placeholder="留空自动生成（如 coach06）" />
                <div class="form-tip">留空则由系统自动生成，创建后不可修改</div>
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="登录密码" prop="password">
                <el-input v-model="form.password" maxlength="50" show-password placeholder="留空默认 123456" />
                <div class="form-tip">留空默认密码为 123456</div>
              </el-form-item>
            </el-col>
          </template>
          <el-col :span="24">
            <el-form-item label="个人简介" prop="bio">
              <el-input
                v-model="form.bio"
                type="textarea"
                :rows="3"
                maxlength="1000"
                show-word-limit
                placeholder="选填，教练资历与教学风格"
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
.cell-sub {
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.5;
  color: #909399;
}
</style>
