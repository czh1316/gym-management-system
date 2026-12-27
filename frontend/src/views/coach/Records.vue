<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import { INTENSITY } from '@/utils/constants'
import { dayjs, toApiDate } from '@/utils/format'

const route = useRoute()

// ---------- 学员下拉 ----------
const students = ref([])
const studentsLoading = ref(false)

async function loadStudents() {
  studentsLoading.value = true
  try {
    const result = await http.get('/api/coach/students', {
      params: { page: 1, pageSize: 100 },
      silent: true,
    })
    students.value = result?.items || []
  } catch {
    students.value = []
  } finally {
    studentsLoading.value = false
  }
}

function studentLabel(item) {
  return `${item.name}（${item.memberNo}）`
}

// ---------- 训练记录列表 ----------
const loading = ref(true)
const error = ref('')
const rows = ref([])
const total = ref(0)
const query = reactive({ memberId: '', page: 1, pageSize: 10 })

const emptyText = computed(() =>
  query.memberId ? '该学员暂无训练记录' : '暂无训练记录，点击右上角“新增训练记录”为学员添加',
)

async function loadRecords() {
  loading.value = true
  error.value = ''
  try {
    const result = await http.get('/api/coach/training-records', {
      params: {
        memberId: query.memberId || undefined,
        page: query.page,
        pageSize: query.pageSize,
      },
    })
    rows.value = result?.items || []
    total.value = result?.total || 0
  } catch (err) {
    error.value = err?.message || '训练记录加载失败'
  } finally {
    loading.value = false
  }
}

function search() {
  query.page = 1
  loadRecords()
}

function reset() {
  query.memberId = ''
  query.page = 1
  loadRecords()
}

function onPageChange(page) {
  query.page = page
  loadRecords()
}

// ---------- 删除训练记录 ----------
const deletingId = ref(null)

async function removeRecord(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除 ${row.memberName} 于 ${row.recordDate} 的训练记录「${row.trainingContent}」吗？删除后不可恢复。`,
      '删除训练记录',
      { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  deletingId.value = row.id
  try {
    await http.delete(`/api/coach/training-records/${row.id}`)
    ElMessage.success('训练记录已删除')
    if (query.page > 1 && rows.value.length === 1) query.page -= 1
    await loadRecords()
  } catch {
    // 错误已由全局提示；刷新以展示最新数据
    await loadRecords()
  } finally {
    deletingId.value = null
  }
}

// ---------- 新增训练记录弹窗 ----------
const recordVisible = ref(false)
const recordSubmitting = ref(false)
const recordFormRef = ref(null)
const recordForm = reactive({
  memberId: null,
  recordDate: '',
  trainingContent: '',
  durationMinutes: 60,
  intensity: 'MEDIUM',
  notes: '',
})

const recordRules = {
  memberId: [{ required: true, message: '请选择学员', trigger: 'change' }],
  recordDate: [{ required: true, message: '请选择训练日期', trigger: 'change' }],
  trainingContent: [
    { required: true, message: '请填写训练内容', trigger: 'blur' },
    { max: 500, message: '训练内容不能超过 500 个字符', trigger: 'blur' },
  ],
  durationMinutes: [
    { required: true, message: '请填写训练时长', trigger: 'change' },
    { type: 'number', min: 15, max: 240, message: '训练时长需在 15-240 分钟之间', trigger: 'change' },
  ],
  intensity: [{ required: true, message: '请选择训练强度', trigger: 'change' }],
  notes: [{ max: 500, message: '备注不能超过 500 个字符', trigger: 'blur' }],
}

function disableFutureDate(date) {
  return dayjs(date).isAfter(dayjs(), 'day')
}

function openCreate(presetMemberId) {
  recordForm.memberId = presetMemberId || query.memberId || null
  recordForm.recordDate = dayjs().format('YYYY-MM-DD')
  recordForm.trainingContent = ''
  recordForm.durationMinutes = 60
  recordForm.intensity = 'MEDIUM'
  recordForm.notes = ''
  recordVisible.value = true
  if (!students.value.length) loadStudents()
  nextTick(() => recordFormRef.value?.clearValidate())
}

function onRecordDialogClosed() {
  recordFormRef.value?.clearValidate()
}

async function submitRecord() {
  if (!recordFormRef.value || recordSubmitting.value) return
  try {
    await recordFormRef.value.validate()
  } catch {
    return
  }
  recordSubmitting.value = true
  try {
    const memberId = recordForm.memberId
    await http.post('/api/coach/training-records', {
      memberId,
      recordDate: toApiDate(recordForm.recordDate),
      trainingContent: recordForm.trainingContent.trim(),
      durationMinutes: recordForm.durationMinutes,
      intensity: recordForm.intensity,
      notes: recordForm.notes.trim(),
    })
    ElMessage.success('训练记录已添加')
    recordVisible.value = false
    if (query.memberId && Number(query.memberId) !== Number(memberId)) {
      query.memberId = memberId
    }
    query.page = 1
    await loadRecords()
  } catch {
    // 错误已由全局提示，保留弹窗内容
  } finally {
    recordSubmitting.value = false
  }
}

onMounted(() => {
  const memberId = Number(route.query.memberId)
  if (Number.isFinite(memberId) && memberId > 0) query.memberId = memberId
  loadStudents()
  loadRecords()
})
</script>

<template>
  <div class="page">
    <PageHeader
      title="训练记录"
      subtitle="为学员新增训练记录、查看历史训练反馈，可删除本人创建的记录"
    >
      <template #actions>
        <el-button type="primary" @click="openCreate()">新增训练记录</el-button>
      </template>
    </PageHeader>

    <div v-if="error" class="mb-16">
      <el-alert :title="`加载失败：${error}`" type="error" :closable="false" show-icon />
      <el-button type="primary" class="mt-12" @click="loadRecords">重新加载</el-button>
    </div>

    <el-card shadow="never">
      <div class="toolbar">
        <el-select
          v-model="query.memberId"
          placeholder="全部学员"
          clearable
          filterable
          :loading="studentsLoading"
          style="width: 240px"
          @change="search"
        >
          <el-option
            v-for="item in students"
            :key="item.memberId"
            :label="studentLabel(item)"
            :value="item.memberId"
          />
        </el-select>
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="reset">重置</el-button>
        <span class="spacer"></span>
        <span class="muted small">共 {{ total }} 条训练记录</span>
      </div>

      <el-table
        v-loading="loading"
        :data="rows"
        border
        stripe
        style="width: 100%"
        :empty-text="emptyText"
      >
        <el-table-column label="学员" min-width="130">
          <template #default="{ row }">
            <div>{{ row.memberName }}</div>
            <div class="muted small">{{ row.memberNo }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="recordDate" label="日期" width="110" />
        <el-table-column prop="trainingContent" label="训练内容" min-width="200" show-overflow-tooltip />
        <el-table-column label="时长" width="90">
          <template #default="{ row }">{{ row.durationMinutes }} 分钟</template>
        </el-table-column>
        <el-table-column label="强度" width="90">
          <template #default="{ row }">
            <el-tag :type="row.intensity === 'LOW' ? 'success' : row.intensity === 'HIGH' ? 'danger' : 'warning'" size="small">
              {{ INTENSITY[row.intensity] || row.intensity }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="备注" min-width="200" show-overflow-tooltip>
          <template #default="{ row }">{{ row.notes || '—' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="90" fixed="right">
          <template #default="{ row }">
            <el-button
              link
              type="danger"
              size="small"
              :loading="deletingId === row.id"
              @click="removeRecord(row)"
            >
              删除
            </el-button>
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
      v-model="recordVisible"
      title="新增训练记录"
      width="640px"
      :close-on-click-modal="false"
      destroy-on-close
      @closed="onRecordDialogClosed"
    >
      <el-form ref="recordFormRef" :model="recordForm" :rules="recordRules" label-width="92px">
        <el-row :gutter="16">
          <el-col :span="24">
            <el-form-item label="学员" prop="memberId">
              <el-select
                v-model="recordForm.memberId"
                placeholder="请选择学员"
                filterable
                :loading="studentsLoading"
                style="width: 100%"
              >
                <el-option
                  v-for="item in students"
                  :key="item.memberId"
                  :label="studentLabel(item)"
                  :value="item.memberId"
                />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="训练日期" prop="recordDate">
              <el-date-picker
                v-model="recordForm.recordDate"
                type="date"
                value-format="YYYY-MM-DD"
                format="YYYY-MM-DD"
                placeholder="选择训练日期"
                :disabled-date="disableFutureDate"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="训练时长" prop="durationMinutes">
              <el-input-number
                v-model="recordForm.durationMinutes"
                :min="15"
                :max="240"
                :step="5"
                controls-position="right"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="训练内容" prop="trainingContent">
              <el-input
                v-model="recordForm.trainingContent"
                maxlength="500"
                placeholder="例如：下肢力量基础：深蹲与硬拉"
              />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="训练强度" prop="intensity">
              <el-radio-group v-model="recordForm.intensity">
                <el-radio-button v-for="(label, key) in INTENSITY" :key="key" :value="key">
                  {{ label }}
                </el-radio-button>
              </el-radio-group>
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="备注" prop="notes">
              <el-input
                v-model="recordForm.notes"
                type="textarea"
                :rows="3"
                maxlength="500"
                show-word-limit
                placeholder="选填：动作完成情况、课后建议等"
              />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button :disabled="recordSubmitting" @click="recordVisible = false">取消</el-button>
          <el-button type="primary" :loading="recordSubmitting" @click="submitRecord">保存记录</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.small {
  font-size: 12px;
  line-height: 1.6;
}
</style>
