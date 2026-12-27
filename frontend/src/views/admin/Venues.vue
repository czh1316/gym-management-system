<script setup>
import { nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { VENUE_TYPES } from '@/utils/constants'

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

function emptyForm() {
  return {
    name: '',
    type: '',
    location: '',
    capacity: 20,
    status: 'ACTIVE',
    openTime: '06:00:00',
    closeTime: '23:00:00',
    description: '',
  }
}

function closeTimeValidator(rule, value, callback) {
  if (!value) return callback(new Error('请选择关闭时间'))
  if (form.openTime && form.closeTime && form.closeTime <= form.openTime) {
    return callback(new Error('关闭时间必须晚于开放时间'))
  }
  callback()
}

const rules = {
  name: [
    { required: true, message: '请输入场地名称', trigger: 'blur' },
    { max: 100, message: '场地名称不能超过 100 个字符', trigger: 'blur' },
  ],
  type: [{ required: true, message: '请选择场地类型', trigger: 'change' }],
  location: [
    { required: true, message: '请输入场地位置', trigger: 'blur' },
    { max: 100, message: '位置不能超过 100 个字符', trigger: 'blur' },
  ],
  capacity: [
    { required: true, message: '请输入场地容量', trigger: 'change' },
    { type: 'number', min: 1, max: 1000, message: '场地容量需在 1-1000 之间', trigger: 'change' },
  ],
  status: [{ required: true, message: '请选择场地状态', trigger: 'change' }],
  openTime: [{ required: true, message: '请选择开放时间', trigger: 'change' }],
  closeTime: [
    { required: true, message: '请选择关闭时间', trigger: 'change' },
    { validator: closeTimeValidator, trigger: 'change' },
  ],
  description: [{ max: 500, message: '场地简介不能超过 500 个字符', trigger: 'blur' }],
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
    const res = await http.get('/api/admin/venues', { params: cleanParams(query) })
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
    type: row.type || '',
    location: row.location || '',
    capacity: row.capacity,
    status: row.status || 'ACTIVE',
    openTime: row.openTime || '06:00:00',
    closeTime: row.closeTime || '23:00:00',
    description: row.description || '',
  })
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
}

function onOpenTimeChange() {
  if (form.closeTime) {
    formRef.value?.validateField('closeTime').catch(() => {})
  }
}

function buildPayload() {
  return {
    name: form.name.trim(),
    type: form.type,
    location: form.location.trim(),
    capacity: Number(form.capacity),
    status: form.status,
    openTime: form.openTime,
    closeTime: form.closeTime,
    description: form.description.trim() || null,
  }
}

async function submit() {
  if (!formRef.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    if (editingId.value) {
      await http.put(`/api/admin/venues/${editingId.value}`, buildPayload())
      ElMessage.success('场地信息已更新')
    } else {
      await http.post('/api/admin/venues', buildPayload())
      ElMessage.success('场地已新增')
    }
    dialogVisible.value = false
    await load()
  } catch {
    // 409 / 400 已由 http 拦截器提示，保留弹窗供修改
  } finally {
    submitting.value = false
  }
}

function rowPayload(row, overrides = {}) {
  return {
    name: row.name,
    type: row.type,
    location: row.location,
    capacity: row.capacity,
    status: row.status,
    openTime: row.openTime,
    closeTime: row.closeTime,
    description: row.description,
    ...overrides,
  }
}

async function toggleVenueStatus(row) {
  const isActive = row.status === 'ACTIVE'
  const next = isActive ? 'MAINTENANCE' : 'ACTIVE'
  try {
    await ElMessageBox.confirm(
      isActive
        ? `确定将场地「${row.name}」设为维护中吗？维护中的场地不可用于排课，若仍有未来课程将无法设置。`
        : `确定将场地「${row.name}」恢复为可用状态吗？恢复后可正常排课。`,
      isActive ? '设为维护中' : '恢复可用',
      { type: 'warning', confirmButtonText: isActive ? '确定设为维护' : '确定恢复', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.put(`/api/admin/venues/${row.id}`, rowPayload(row, { status: next }))
    ElMessage.success(isActive ? '场地已设为维护中' : '场地已恢复可用')
    await load()
  } catch {
    // 仍有排期课程等冲突由 http 拦截器提示
  }
}

async function removeVenue(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除场地「${row.name}」吗？仅未被课程或器械引用的场地可删除，删除后不可恢复。`,
      '删除场地',
      { type: 'warning', confirmButtonText: '确定删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.delete(`/api/admin/venues/${row.id}`)
    ElMessage.success('场地已删除')
    await load()
  } catch {
    // 409 等冲突由 http 拦截器提示
  }
}

function timeText(value) {
  return value ? String(value).slice(0, 5) : '—'
}

onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader title="场地管理" subtitle="维护场馆场地档案，管理开放时间、容量、状态与排课可用性">
      <template #actions>
        <el-button type="primary" @click="openCreate">新增场地</el-button>
      </template>
    </PageHeader>

    <el-card shadow="never">
      <el-alert
        v-if="loadError"
        class="mb-12"
        type="error"
        :closable="false"
        show-icon
        title="场地列表加载失败，请检查网络后重试"
      >
        <el-button link type="primary" @click="load">重新加载</el-button>
      </el-alert>

      <div class="toolbar">
        <el-input
          v-model="query.keyword"
          placeholder="场地名称 / 位置"
          clearable
          style="width: 220px"
          @keyup.enter="search"
        />
        <el-select v-model="query.status" placeholder="全部状态" clearable style="width: 130px">
          <el-option label="可用" value="ACTIVE" />
          <el-option label="维护中" value="MAINTENANCE" />
          <el-option label="已停用" value="INACTIVE" />
        </el-select>
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="resetQuery">重置</el-button>
      </div>

      <el-table v-loading="loading" :data="rows" border stripe empty-text="暂无场地数据" style="width: 100%">
        <el-table-column prop="name" label="场地名称" min-width="120" show-overflow-tooltip />
        <el-table-column prop="type" label="类型" width="90" />
        <el-table-column prop="location" label="位置" min-width="100" show-overflow-tooltip />
        <el-table-column label="容量" width="72">
          <template #default="{ row }">{{ row.capacity }} 人</template>
        </el-table-column>
        <el-table-column label="开放时间" width="116">
          <template #default="{ row }">{{ timeText(row.openTime) }} - {{ timeText(row.closeTime) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="82">
          <template #default="{ row }"><StatusBadge :status="row.status" kind="venue" /></template>
        </el-table-column>
        <el-table-column label="未来课程" width="84">
          <template #default="{ row }">{{ row.upcomingClasses }} 节</template>
        </el-table-column>
        <el-table-column label="器械数" width="76">
          <template #default="{ row }">{{ row.equipmentCount }} 件</template>
        </el-table-column>
        <el-table-column label="操作" width="220" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
            <el-button
              link
              :type="row.status === 'ACTIVE' ? 'warning' : 'success'"
              size="small"
              @click="toggleVenueStatus(row)"
            >
              {{ row.status === 'ACTIVE' ? '设为维护' : '恢复可用' }}
            </el-button>
            <el-button link type="danger" size="small" @click="removeVenue(row)">删除</el-button>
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
      :title="editingId ? '编辑场地' : '新增场地'"
      width="680px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="场地名称" prop="name">
              <el-input v-model="form.name" maxlength="100" placeholder="请输入场地名称" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="场地类型" prop="type">
              <el-select v-model="form.type" placeholder="请选择场地类型" style="width: 100%">
                <el-option v-for="item in VENUE_TYPES" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="场地位置" prop="location">
              <el-input v-model="form.location" maxlength="100" placeholder="如：1F 东侧" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="场地容量" prop="capacity">
              <el-input-number
                v-model="form.capacity"
                :min="1"
                :max="1000"
                :precision="0"
                controls-position="right"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="开放时间" prop="openTime">
              <el-time-picker
                v-model="form.openTime"
                value-format="HH:mm:ss"
                format="HH:mm"
                placeholder="选择开放时间"
                :clearable="false"
                style="width: 100%"
                @change="onOpenTimeChange"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="关闭时间" prop="closeTime">
              <el-time-picker
                v-model="form.closeTime"
                value-format="HH:mm:ss"
                format="HH:mm"
                placeholder="选择关闭时间"
                :clearable="false"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="场地状态" prop="status">
              <el-select v-model="form.status" placeholder="请选择状态" style="width: 100%">
                <el-option label="可用" value="ACTIVE" />
                <el-option label="维护中" value="MAINTENANCE" />
                <el-option label="已停用" value="INACTIVE" />
              </el-select>
              <div class="form-tip">设为维护中或停用前，请先调整该场地的未来排期课程</div>
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="场地简介" prop="description">
              <el-input
                v-model="form.description"
                type="textarea"
                :rows="3"
                maxlength="500"
                show-word-limit
                placeholder="选填，场地设施与使用说明"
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
