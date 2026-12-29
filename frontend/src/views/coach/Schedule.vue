<script setup>
import { nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import {
  dayjs,
  formatDate,
  formatTimeRange,
  toApiDateTime,
} from '@/utils/format'

// ---------- 时段列表 ----------
const scope = ref('upcoming')
const loading = ref(true)
const error = ref('')
const rows = ref([])
const deletingId = ref(null)

async function loadSlots() {
  loading.value = true
  error.value = ''
  try {
    rows.value = (await http.get('/api/coach/slots', { params: { scope: scope.value } })) || []
  } catch (err) {
    error.value = err?.message || '可约时段加载失败'
  } finally {
    loading.value = false
  }
}

function onScopeChange() {
  loadSlots()
}

function slotMinutes(row) {
  if (!row?.startTime || !row?.endTime) return 0
  return Math.max(0, dayjs(row.endTime).diff(dayjs(row.startTime), 'minute'))
}

function isFuture(row) {
  return dayjs(row.startTime).isAfter(dayjs())
}

function canDelete(row) {
  return row.status !== 'BOOKED' && isFuture(row)
}

function slotStatus(row) {
  if (row.status === 'BOOKED') return { label: '已预约', type: 'primary' }
  if (!isFuture(row)) return { label: '已开始', type: 'info' }
  return { label: '可预约', type: 'success' }
}

async function removeSlot(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除 ${formatDate(row.startTime)} ${formatTimeRange(row.startTime, row.endTime)} 的可约时段吗？删除后学员将无法预约该时段。`,
      '删除可约时段',
      { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  deletingId.value = row.id
  try {
    await http.delete(`/api/coach/slots/${row.id}`)
    ElMessage.success('可约时段已删除')
    await loadSlots()
  } catch {
    // 409 / 400（已被预约或已开始）由全局提示；刷新列表以展示最新状态
    await loadSlots()
  } finally {
    deletingId.value = null
  }
}

// ---------- 新增可约时段 ----------
const createVisible = ref(false)
const createSubmitting = ref(false)
const createFormRef = ref(null)
const createForm = reactive({
  startTime: '',
  endTime: '',
  note: '',
})

function disablePastDate(date) {
  return dayjs(date).isBefore(dayjs(), 'day')
}

function validateStart(rule, value, callback) {
  if (!value) {
    callback(new Error('请选择开始时间'))
    return
  }
  const start = dayjs(value)
  if (!start.isValid()) {
    callback(new Error('开始时间格式不正确'))
    return
  }
  if (!start.isAfter(dayjs())) {
    callback(new Error('开始时间需晚于当前时间'))
    return
  }
  callback()
}

function validateEnd(rule, value, callback) {
  if (!value) {
    callback(new Error('请选择结束时间'))
    return
  }
  if (!createForm.startTime) {
    callback(new Error('请先选择开始时间'))
    return
  }
  const start = dayjs(createForm.startTime)
  const end = dayjs(value)
  if (!end.isValid()) {
    callback(new Error('结束时间格式不正确'))
    return
  }
  if (!end.isAfter(start)) {
    callback(new Error('结束时间必须晚于开始时间'))
    return
  }
  const minutes = end.diff(start, 'minute')
  if (minutes < 30 || minutes > 240) {
    callback(new Error('可约时段时长需在 30-240 分钟之间'))
    return
  }
  callback()
}

const createRules = {
  startTime: [{ required: true, validator: validateStart, trigger: 'change' }],
  endTime: [{ required: true, validator: validateEnd, trigger: 'change' }],
  note: [{ max: 255, message: '备注不能超过 255 个字符', trigger: 'blur' }],
}

function openCreate() {
  // 默认预填：下一个整点开始，时长 1 小时，可自行调整
  const base = dayjs().add(1, 'hour').startOf('hour')
  createForm.startTime = base.format('YYYY-MM-DDTHH:mm:ss')
  createForm.endTime = base.add(1, 'hour').format('YYYY-MM-DDTHH:mm:ss')
  createForm.note = ''
  createVisible.value = true
  nextTick(() => createFormRef.value?.clearValidate())
}

function onStartChange() {
  if (createForm.endTime) {
    createFormRef.value?.validateField('endTime').catch(() => {})
  }
}

async function submitCreate() {
  if (!createFormRef.value || createSubmitting.value) return
  try {
    await createFormRef.value.validate()
  } catch {
    return
  }
  createSubmitting.value = true
  try {
    await http.post('/api/coach/slots', {
      startTime: toApiDateTime(createForm.startTime),
      endTime: toApiDateTime(createForm.endTime),
      note: createForm.note.trim(),
    })
    ElMessage.success('可约时段已添加')
    createVisible.value = false
    await loadSlots()
  } catch {
    // 409 重叠冲突 / 与课程冲突由全局提示，保留弹窗供调整时间
  } finally {
    createSubmitting.value = false
  }
}

onMounted(loadSlots)
</script>

<template>
  <div class="page">
    <div v-if="error" class="mb-16">
      <el-alert :title="`加载失败：${error}`" type="error" :closable="false" show-icon />
      <el-button type="primary" class="mt-12" @click="loadSlots">重新加载</el-button>
    </div>

    <el-card shadow="never">
      <div class="toolbar">
        <el-radio-group v-model="scope" @change="onScopeChange">
          <el-radio-button value="upcoming">即将开始</el-radio-button>
          <el-radio-button value="all">全部</el-radio-button>
        </el-radio-group>
        <span class="spacer"></span>
        <el-button type="primary" @click="openCreate">新增可约时段</el-button>
        <el-button @click="loadSlots">刷新</el-button>
      </div>

      <el-table
        v-loading="loading"
        :data="rows"
        border
        style="width: 100%"
        :empty-text="scope === 'upcoming' ? '暂无可约时段' : '暂无时段记录'"
      >
        <el-table-column label="日期" width="150">
          <template #default="{ row }">{{ formatDate(row.startTime) }}</template>
        </el-table-column>
        <el-table-column label="时间" width="150">
          <template #default="{ row }">{{ formatTimeRange(row.startTime, row.endTime) }}</template>
        </el-table-column>
        <el-table-column label="时长" width="100">
          <template #default="{ row }">{{ slotMinutes(row) }} 分钟</template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag :type="slotStatus(row).type">{{ slotStatus(row).label }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="学员" width="110">
          <template #default="{ row }">{{ row.memberName || '—' }}</template>
        </el-table-column>
        <el-table-column label="备注" min-width="200">
          <template #default="{ row }">{{ row.note || '—' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="canDelete(row)"
              link
              type="danger"
              :loading="deletingId === row.id"
              @click="removeSlot(row)"
            >
              删除
            </el-button>
            <span v-else class="muted">—</span>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-dialog
      v-model="createVisible"
      title="新增可约时段"
      width="600px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form ref="createFormRef" :model="createForm" :rules="createRules" label-width="92px">
        <el-form-item label="开始时间" prop="startTime">
          <el-date-picker
            v-model="createForm.startTime"
            type="datetime"
            value-format="YYYY-MM-DDTHH:mm:ss"
            format="YYYY-MM-DD HH:mm"
            placeholder="选择开始时间"
            :disabled-date="disablePastDate"
            style="width: 100%"
            @change="onStartChange"
          />
        </el-form-item>
        <el-form-item label="结束时间" prop="endTime">
          <el-date-picker
            v-model="createForm.endTime"
            type="datetime"
            value-format="YYYY-MM-DDTHH:mm:ss"
            format="YYYY-MM-DD HH:mm"
            placeholder="选择结束时间"
            :disabled-date="disablePastDate"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="备注" prop="note">
          <el-input
            v-model="createForm.note"
            maxlength="255"
            show-word-limit
            placeholder="选填，如：瑜伽私教 · 体态评估"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button :disabled="createSubmitting" @click="createVisible = false">取消</el-button>
          <el-button type="primary" :loading="createSubmitting" @click="submitCreate">保存</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>
