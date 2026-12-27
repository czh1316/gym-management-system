<script setup>
import { nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { formatDateTime, toApiDateTime, dayjs } from '@/utils/format'
import { CLASS_CATEGORIES, DIFFICULTIES } from '@/utils/constants'

const rows = ref([])
const total = ref(0)
const loading = ref(false)
const loadError = ref(false)
const query = reactive({ keyword: '', scope: 'all', page: 1, pageSize: 10 })

const dialogVisible = ref(false)
const editingId = ref(null)
const editingRow = ref(null)
const submitting = ref(false)
const formRef = ref(null)
const form = reactive(emptyForm())

const coachOptions = ref([])
const venueOptions = ref([])
const optionsLoading = ref(false)
const optionsError = ref(false)

function emptyForm() {
  const start = dayjs().add(1, 'hour').startOf('hour')
  return {
    name: '',
    category: '',
    coachId: null,
    venueId: null,
    startTime: start.format('YYYY-MM-DDTHH:mm:ss'),
    endTime: start.add(1, 'hour').format('YYYY-MM-DDTHH:mm:ss'),
    capacity: 12,
    calories: 250,
    difficulty: '初级',
    description: '',
  }
}

function endTimeValidator(rule, value, callback) {
  if (!value) return callback(new Error('请选择下课时间'))
  if (form.startTime && dayjs(value).valueOf() <= dayjs(form.startTime).valueOf()) {
    return callback(new Error('下课时间必须晚于上课时间'))
  }
  callback()
}

const rules = {
  name: [
    { required: true, message: '请输入课程名称', trigger: 'blur' },
    { max: 100, message: '课程名称不能超过 100 个字符', trigger: 'blur' },
  ],
  category: [{ required: true, message: '请选择课程分类', trigger: 'change' }],
  difficulty: [{ required: true, message: '请选择课程难度', trigger: 'change' }],
  coachId: [{ required: true, message: '请选择授课教练', trigger: 'change' }],
  venueId: [{ required: true, message: '请选择上课场地', trigger: 'change' }],
  startTime: [{ required: true, message: '请选择上课时间', trigger: 'change' }],
  endTime: [
    { required: true, message: '请选择下课时间', trigger: 'change' },
    { validator: endTimeValidator, trigger: 'change' },
  ],
  capacity: [
    { required: true, message: '请输入课程容量', trigger: 'change' },
    { type: 'number', min: 1, max: 200, message: '课程容量需在 1-200 之间', trigger: 'change' },
  ],
  calories: [
    { required: true, message: '请输入消耗热量', trigger: 'change' },
    { type: 'number', min: 0, max: 5000, message: '消耗热量需在 0-5000 千卡之间', trigger: 'change' },
  ],
  description: [{ max: 1000, message: '课程简介不能超过 1000 个字符', trigger: 'blur' }],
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
    const res = await http.get('/api/admin/classes', { params: cleanParams(query) })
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
  query.scope = 'all'
  query.page = 1
  load()
}

function onScopeChange() {
  query.page = 1
  load()
}

function onPageChange(page) {
  query.page = page
  load()
}

async function loadOptions(current = null) {
  optionsLoading.value = true
  optionsError.value = false
  try {
    const [coaches, venues] = await Promise.all([
      http.get('/api/admin/coaches/options'),
      http.get('/api/admin/venues/options'),
    ])
    const activeCoaches = (coaches || [])
      .filter((coach) => coach.status === 'ACTIVE')
      .map((coach) => ({ ...coach, disabled: false }))
    const activeVenues = (venues || [])
      .filter((venue) => venue.status === 'ACTIVE')
      .map((venue) => ({ ...venue, disabled: false }))
    if (current && current.coachId && !activeCoaches.some((coach) => coach.id === current.coachId)) {
      activeCoaches.push({
        id: current.coachId,
        name: `${current.coachName}（已停用）`,
        specialty: '',
        disabled: true,
      })
    }
    if (current && current.venueId && !activeVenues.some((venue) => venue.id === current.venueId)) {
      activeVenues.push({
        id: current.venueId,
        name: `${current.venueName}（不可用）`,
        type: '',
        disabled: true,
      })
    }
    coachOptions.value = activeCoaches
    venueOptions.value = activeVenues
  } catch {
    optionsError.value = true
  } finally {
    optionsLoading.value = false
  }
}

function openCreate() {
  editingId.value = null
  editingRow.value = null
  Object.assign(form, emptyForm())
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
  loadOptions()
}

function openEdit(row) {
  editingId.value = row.id
  editingRow.value = row
  Object.assign(form, {
    name: row.name || '',
    category: row.category || '',
    coachId: row.coachId,
    venueId: row.venueId,
    startTime: row.startTime || '',
    endTime: row.endTime || '',
    capacity: row.capacity,
    calories: row.calories,
    difficulty: row.difficulty || '初级',
    description: row.description || '',
  })
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
  loadOptions(row)
}

function onStartChange() {
  if (form.endTime) {
    formRef.value?.validateField('endTime').catch(() => {})
  }
}

function buildPayload() {
  return {
    name: form.name.trim(),
    category: form.category,
    coachId: form.coachId,
    venueId: form.venueId,
    startTime: toApiDateTime(form.startTime),
    endTime: toApiDateTime(form.endTime),
    capacity: Number(form.capacity),
    calories: Number(form.calories),
    difficulty: form.difficulty,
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
      await http.put(`/api/admin/classes/${editingId.value}`, buildPayload())
      ElMessage.success('课程已更新')
    } else {
      await http.post('/api/admin/classes', buildPayload())
      ElMessage.success('课程已创建')
    }
    dialogVisible.value = false
    await load()
  } catch {
    // 409 冲突 / 400 校验错误已由 http 拦截器提示，保留弹窗供修改
  } finally {
    submitting.value = false
  }
}

function isEditable(row) {
  return row.status === 'OPEN' || row.status === 'FULL'
}

function isCancellable(row) {
  return row.status === 'OPEN' || row.status === 'FULL'
}

async function cancelClass(row) {
  try {
    await ElMessageBox.confirm(
      `确定取消课程「${row.name}」（${formatDateTime(row.startTime)}）吗？取消后该课程所有已确认预约将一并取消，且不可恢复。`,
      '取消课程',
      { type: 'warning', confirmButtonText: '确定取消课程', cancelButtonText: '再想想' },
    )
  } catch {
    return
  }
  try {
    await http.post(`/api/admin/classes/${row.id}/cancel`, null)
    ElMessage.success('课程已取消，相关已确认预约已同步取消')
    await load()
  } catch {
    // 错误已由 http 拦截器提示
  }
}

async function removeClass(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除课程「${row.name}」吗？仅无有效预约的课程可删除，删除后不可恢复。`,
      '删除课程',
      { type: 'warning', confirmButtonText: '确定删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.delete(`/api/admin/classes/${row.id}`)
    ElMessage.success('课程已删除')
    await load()
  } catch {
    // 409 等冲突由 http 拦截器提示
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader title="健身项目" subtitle="维护团课排期，支持新增、编辑、取消课程与删除无预约课程">
      <template #actions>
        <el-button type="primary" @click="openCreate">新增课程</el-button>
      </template>
    </PageHeader>

    <el-card shadow="never">
      <el-alert
        v-if="loadError"
        class="mb-12"
        type="error"
        :closable="false"
        show-icon
        title="课程列表加载失败，请检查网络后重试"
      >
        <el-button link type="primary" @click="load">重新加载</el-button>
      </el-alert>

      <div class="toolbar">
        <el-radio-group v-model="query.scope" @change="onScopeChange">
          <el-radio-button value="all">全部</el-radio-button>
          <el-radio-button value="upcoming">即将开课</el-radio-button>
          <el-radio-button value="history">历史课程</el-radio-button>
        </el-radio-group>
        <el-input
          v-model="query.keyword"
          placeholder="课程名称 / 编号 / 教练 / 场地"
          clearable
          style="width: 250px"
          @keyup.enter="search"
        />
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="resetQuery">重置</el-button>
      </div>

      <el-table v-loading="loading" :data="rows" border stripe empty-text="暂无课程数据" style="width: 100%">
        <el-table-column prop="classNo" label="课程编号" width="84" />
        <el-table-column label="课程名称" min-width="140">
          <template #default="{ row }">
            <div>{{ row.name }}</div>
            <div class="cell-sub">{{ row.category }} · {{ row.difficulty }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="coachName" label="教练" width="80" show-overflow-tooltip />
        <el-table-column prop="venueName" label="场地" min-width="100" show-overflow-tooltip />
        <el-table-column label="上课时间" width="116">
          <template #default="{ row }">
            <div>{{ formatDateTime(row.startTime) }}</div>
            <div class="cell-sub">至 {{ formatDateTime(row.endTime) }}</div>
          </template>
        </el-table-column>
        <el-table-column label="已约 / 容量" width="96">
          <template #default="{ row }">
            <div>{{ row.bookedCount }} / {{ row.capacity }}</div>
            <div class="cell-sub">余 {{ row.availableSeats }} 位</div>
          </template>
        </el-table-column>
        <el-table-column label="消耗热量" width="82">
          <template #default="{ row }">{{ row.calories }} 千卡</template>
        </el-table-column>
        <el-table-column label="状态" width="82">
          <template #default="{ row }"><StatusBadge :status="row.status" kind="class" /></template>
        </el-table-column>
        <el-table-column label="操作" width="164" fixed="right">
          <template #default="{ row }">
            <el-button v-if="isEditable(row)" link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
            <el-button v-if="isCancellable(row)" link type="warning" size="small" @click="cancelClass(row)">
              取消
            </el-button>
            <el-button v-if="row.bookedCount === 0" link type="danger" size="small" @click="removeClass(row)">
              删除
            </el-button>
            <span v-if="!isEditable(row) && row.bookedCount > 0" class="muted">—</span>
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
      :title="editingId ? '编辑课程' : '新增课程'"
      width="760px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-alert
        v-if="optionsError"
        class="mb-12"
        type="error"
        :closable="false"
        show-icon
        title="教练或场地选项加载失败，请重试后再排课"
      >
        <el-button link type="primary" @click="loadOptions(editingRow)">重新加载选项</el-button>
      </el-alert>
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="课程名称" prop="name">
              <el-input v-model="form.name" maxlength="100" placeholder="请输入课程名称" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="课程分类" prop="category">
              <el-select v-model="form.category" placeholder="请选择课程分类" style="width: 100%">
                <el-option v-for="item in CLASS_CATEGORIES" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="授课教练" prop="coachId">
              <el-select
                v-model="form.coachId"
                :loading="optionsLoading"
                placeholder="请选择在职教练"
                style="width: 100%"
              >
                <el-option
                  v-for="coach in coachOptions"
                  :key="coach.id"
                  :label="coach.disabled ? coach.name : `${coach.name}（${coach.specialty}）`"
                  :value="coach.id"
                  :disabled="coach.disabled"
                />
              </el-select>
              <div class="form-tip">仅在职教练可排课</div>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="上课场地" prop="venueId">
              <el-select
                v-model="form.venueId"
                :loading="optionsLoading"
                placeholder="请选择可用场地"
                style="width: 100%"
              >
                <el-option
                  v-for="venue in venueOptions"
                  :key="venue.id"
                  :label="venue.disabled ? venue.name : `${venue.name}（${venue.type}）`"
                  :value="venue.id"
                  :disabled="venue.disabled"
                />
              </el-select>
              <div class="form-tip">仅状态为可用的场地可排课</div>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="上课时间" prop="startTime">
              <el-date-picker
                v-model="form.startTime"
                type="datetime"
                value-format="YYYY-MM-DDTHH:mm:ss"
                format="YYYY-MM-DD HH:mm"
                placeholder="选择开始时间"
                style="width: 100%"
                @change="onStartChange"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="下课时间" prop="endTime">
              <el-date-picker
                v-model="form.endTime"
                type="datetime"
                value-format="YYYY-MM-DDTHH:mm:ss"
                format="YYYY-MM-DD HH:mm"
                placeholder="选择结束时间"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="课程容量" prop="capacity">
              <el-input-number
                v-model="form.capacity"
                :min="1"
                :max="200"
                :precision="0"
                controls-position="right"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="消耗热量" prop="calories">
              <el-input-number
                v-model="form.calories"
                :min="0"
                :max="5000"
                :precision="0"
                :step="50"
                controls-position="right"
                style="width: 100%"
              />
              <div class="form-tip">单位：千卡</div>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="课程难度" prop="difficulty">
              <el-select v-model="form.difficulty" placeholder="请选择课程难度" style="width: 100%">
                <el-option v-for="item in DIFFICULTIES" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="课程简介" prop="description">
              <el-input
                v-model="form.description"
                type="textarea"
                :rows="3"
                maxlength="1000"
                show-word-limit
                placeholder="选填，课程内容与适合人群"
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
