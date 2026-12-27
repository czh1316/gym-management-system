<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatCard from '@/components/StatCard.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { INTENSITY } from '@/utils/constants'
import {
  dayjs,
  formatDate,
  formatFullDateTime,
  formatTimeRange,
  toApiDate,
} from '@/utils/format'

// ---------- 学员列表 ----------
const loading = ref(true)
const error = ref('')
const rows = ref([])
const total = ref(0)
const query = reactive({ keyword: '', page: 1, pageSize: 10 })

const emptyText = computed(() =>
  query.keyword.trim() ? '没有符合条件的学员' : '暂无学员，学员预约你的课程或私教后会出现在这里',
)

async function loadStudents() {
  loading.value = true
  error.value = ''
  try {
    const result = await http.get('/api/coach/students', {
      params: {
        keyword: query.keyword.trim() || undefined,
        page: query.page,
        pageSize: query.pageSize,
      },
    })
    rows.value = result?.items || []
    total.value = result?.total || 0
  } catch (err) {
    error.value = err?.message || '学员列表加载失败'
  } finally {
    loading.value = false
  }
}

function search() {
  query.page = 1
  loadStudents()
}

function reset() {
  query.keyword = ''
  query.page = 1
  loadStudents()
}

function onPageChange(page) {
  query.page = page
  loadStudents()
}

// ---------- 学员详情抽屉 ----------
const drawerVisible = ref(false)
const detailLoading = ref(false)
const detailError = ref('')
const detail = ref(null)
const detailMemberId = ref(null)

const drawerTitle = computed(() =>
  detail.value?.member?.name ? `学员详情 · ${detail.value.member.name}` : '学员详情',
)

async function loadDetail(memberId) {
  if (!memberId) return
  detailLoading.value = true
  detailError.value = ''
  try {
    detail.value = await http.get(`/api/coach/students/${memberId}`)
  } catch (err) {
    detailError.value = err?.message || '学员详情加载失败'
    detail.value = null
  } finally {
    detailLoading.value = false
  }
}

function openDetail(row) {
  detailMemberId.value = row.memberId
  detail.value = null
  detailError.value = ''
  drawerVisible.value = true
  loadDetail(row.memberId)
}

function onDrawerClosed() {
  detail.value = null
  detailError.value = ''
  detailMemberId.value = null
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

function memberBookingsTypeLabel(type) {
  return type === 'COACH' ? '私教' : '团课'
}

// ---------- 删除训练记录（详情内） ----------
const deletingRecordId = ref(null)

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
  deletingRecordId.value = row.id
  try {
    await http.delete(`/api/coach/training-records/${row.id}`)
    ElMessage.success('训练记录已删除')
    await Promise.all([loadDetail(detailMemberId.value), loadStudents()])
  } catch {
    // 错误已由全局提示；刷新以展示最新数据
    await loadDetail(detailMemberId.value)
  } finally {
    deletingRecordId.value = null
  }
}

// ---------- 学员下拉（用于新增训练记录） ----------
const studentOptions = ref([])
const studentOptionsLoading = ref(false)

async function loadStudentOptions() {
  studentOptionsLoading.value = true
  try {
    const result = await http.get('/api/coach/students', {
      params: { page: 1, pageSize: 100 },
      silent: true,
    })
    studentOptions.value = result?.items || []
  } catch {
    studentOptions.value = []
  } finally {
    studentOptionsLoading.value = false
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

function openRecordDialog(memberId) {
  recordForm.memberId = memberId || null
  recordForm.recordDate = dayjs().format('YYYY-MM-DD')
  recordForm.trainingContent = ''
  recordForm.durationMinutes = 60
  recordForm.intensity = 'MEDIUM'
  recordForm.notes = ''
  recordVisible.value = true
  if (!studentOptions.value.length) loadStudentOptions()
  nextTick(() => recordFormRef.value?.clearValidate())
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
    await http.post('/api/coach/training-records', {
      memberId: recordForm.memberId,
      recordDate: toApiDate(recordForm.recordDate),
      trainingContent: recordForm.trainingContent.trim(),
      durationMinutes: recordForm.durationMinutes,
      intensity: recordForm.intensity,
      notes: recordForm.notes.trim(),
    })
    ElMessage.success('训练记录已添加')
    recordVisible.value = false
    await loadStudents()
    if (drawerVisible.value && detailMemberId.value) await loadDetail(detailMemberId.value)
  } catch {
    // 错误已由全局提示，保留弹窗内容
  } finally {
    recordSubmitting.value = false
  }
}

onMounted(() => {
  loadStudents()
  loadStudentOptions()
})
</script>

<template>
  <div class="page">
    <PageHeader
      title="我的学员"
      subtitle="查看与我有关联的学员，了解其会员卡、打卡与预约情况，并维护训练记录"
    />

    <div v-if="error" class="mb-16">
      <el-alert :title="`加载失败：${error}`" type="error" :closable="false" show-icon />
      <el-button type="primary" class="mt-12" @click="loadStudents">重新加载</el-button>
    </div>

    <el-card shadow="never">
      <div class="toolbar">
        <el-input
          v-model="query.keyword"
          placeholder="搜索姓名 / 会员号 / 手机号"
          clearable
          style="width: 220px"
          @keyup.enter="search"
          @clear="search"
        />
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="reset">重置</el-button>
        <span class="spacer"></span>
        <span class="muted small">共 {{ total }} 位学员</span>
      </div>

      <el-table
        v-loading="loading"
        :data="rows"
        border
        stripe
        style="width: 100%"
        :empty-text="emptyText"
      >
        <el-table-column label="会员" min-width="130">
          <template #default="{ row }">
            <div>{{ row.name }}</div>
            <div class="muted small">{{ row.memberNo }}</div>
          </template>
        </el-table-column>
        <el-table-column label="性别 / 年龄" width="110">
          <template #default="{ row }">
            {{ row.gender || '—' }} / {{ row.age != null ? `${row.age} 岁` : '—' }}
          </template>
        </el-table-column>
        <el-table-column prop="phone" label="手机" width="130" />
        <el-table-column label="当前会员卡" min-width="120">
          <template #default="{ row }">{{ row.activeCardName || '—' }}</template>
        </el-table-column>
        <el-table-column prop="checkinCount" label="累计打卡" width="90" />
        <el-table-column prop="coachSessions" label="私教次数" width="90" />
        <el-table-column prop="classSessions" label="团课次数" width="90" />
        <el-table-column prop="totalSessions" label="总课时" width="80" />
        <el-table-column label="最近训练" width="120">
          <template #default="{ row }">
            {{ row.lastTrainingAt ? formatDate(row.lastTrainingAt) : '—' }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openDetail(row)">查看详情</el-button>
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

    <!-- 学员详情抽屉 -->
    <el-drawer
      v-model="drawerVisible"
      :title="drawerTitle"
      size="70%"
      :close-on-click-modal="false"
      @closed="onDrawerClosed"
    >
      <div v-loading="detailLoading" class="detail-body">
        <div v-if="detailError" class="mb-16">
          <el-alert :title="`加载失败：${detailError}`" type="error" :closable="false" show-icon />
          <el-button type="primary" size="small" class="mt-12" @click="loadDetail(detailMemberId)">
            重试
          </el-button>
        </div>

        <template v-if="detail">
          <el-descriptions :column="3" border>
            <el-descriptions-item label="姓名">{{ detail.member.name }}</el-descriptions-item>
            <el-descriptions-item label="会员号">{{ detail.member.memberNo }}</el-descriptions-item>
            <el-descriptions-item label="会员状态">
              <StatusBadge kind="member" :status="detail.member.status" />
            </el-descriptions-item>
            <el-descriptions-item label="性别">{{ detail.member.gender || '—' }}</el-descriptions-item>
            <el-descriptions-item label="年龄">
              {{ detail.member.age != null ? `${detail.member.age} 岁` : '—' }}
            </el-descriptions-item>
            <el-descriptions-item label="手机号">{{ detail.member.phone || '—' }}</el-descriptions-item>
            <el-descriptions-item label="邮箱">{{ detail.member.email || '—' }}</el-descriptions-item>
            <el-descriptions-item label="加入日期">{{ formatDate(detail.member.joinedAt) }}</el-descriptions-item>
            <el-descriptions-item label="当前会员卡">
              {{ detail.member.activeCardName || '暂无有效会员卡' }}
            </el-descriptions-item>
            <el-descriptions-item label="身高 / 体重">
              {{ detail.member.heightCm != null ? `${detail.member.heightCm} cm` : '—' }} /
              {{ detail.member.weightKg != null ? `${detail.member.weightKg} kg` : '—' }}
            </el-descriptions-item>
            <el-descriptions-item label="紧急联系人" :span="2">
              {{ detail.member.emergencyContact || '—' }}
            </el-descriptions-item>
            <el-descriptions-item label="备注" :span="3">
              {{ detail.member.notes || '—' }}
            </el-descriptions-item>
          </el-descriptions>

          <div class="stat-grid">
            <StatCard label="累计打卡" :value="detail.stats.totalCheckins" suffix="次" />
            <StatCard label="平均时长" :value="detail.stats.avgDuration" suffix="分钟" />
            <StatCard label="私教次数" :value="detail.stats.coachSessions" suffix="次" />
            <StatCard label="团课次数" :value="detail.stats.classSessions" suffix="次" />
            <StatCard label="总课时" :value="detail.stats.totalSessions" suffix="节" />
          </div>

          <el-divider content-position="left">预约记录（{{ detail.bookings.length }}）</el-divider>
          <el-table
            :data="detail.bookings"
            border
            stripe
            style="width: 100%"
            empty-text="暂无预约记录"
          >
            <el-table-column label="类型" width="80">
              <template #default="{ row }">
                <el-tag :type="row.type === 'COACH' ? 'warning' : 'primary'" size="small">
                  {{ memberBookingsTypeLabel(row.type) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="itemName" label="项目" min-width="170" show-overflow-tooltip />
            <el-table-column label="时间" min-width="190">
              <template #default="{ row }">
                {{ formatDate(row.startTime) }} {{ formatTimeRange(row.startTime, row.endTime) }}
              </template>
            </el-table-column>
            <el-table-column label="场地" min-width="110">
              <template #default="{ row }">{{ row.venueName || '—' }}</template>
            </el-table-column>
            <el-table-column label="状态" width="95">
              <template #default="{ row }">
                <StatusBadge kind="booking" :status="row.status" />
              </template>
            </el-table-column>
          </el-table>

          <el-divider content-position="left">
            打卡记录（最近 {{ detail.checkins.length }} 条）
          </el-divider>
          <el-table
            :data="detail.checkins"
            border
            stripe
            style="width: 100%"
            empty-text="暂无打卡记录"
          >
            <el-table-column label="打卡时间" width="150">
              <template #default="{ row }">{{ formatFullDateTime(row.checkinTime) }}</template>
            </el-table-column>
            <el-table-column prop="venueName" label="场地" min-width="110" />
            <el-table-column label="时长" width="80">
              <template #default="{ row }">{{ row.durationMinutes }} 分钟</template>
            </el-table-column>
            <el-table-column label="强度" width="80">
              <template #default="{ row }">
                <el-tag :type="intensityTag(row.intensity)" size="small">
                  {{ INTENSITY[row.intensity] || row.intensity }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="热量" width="80">
              <template #default="{ row }">{{ row.calories }} 千卡</template>
            </el-table-column>
            <el-table-column label="器械" min-width="140">
              <template #default="{ row }">{{ equipmentText(row) }}</template>
            </el-table-column>
            <el-table-column label="备注" min-width="140" show-overflow-tooltip>
              <template #default="{ row }">{{ row.note || '—' }}</template>
            </el-table-column>
          </el-table>

          <div class="section-head">
            <span class="section-title">训练记录（{{ detail.trainingRecords.length }}）</span>
            <el-button type="primary" size="small" @click="openRecordDialog(detailMemberId)">
              新增训练记录
            </el-button>
          </div>
          <el-table
            :data="detail.trainingRecords"
            border
            stripe
            style="width: 100%"
            empty-text="暂无训练记录，可点击右上角“新增训练记录”"
          >
            <el-table-column prop="recordDate" label="日期" width="110" />
            <el-table-column prop="trainingContent" label="训练内容" min-width="180" show-overflow-tooltip />
            <el-table-column label="时长" width="80">
              <template #default="{ row }">{{ row.durationMinutes }} 分钟</template>
            </el-table-column>
            <el-table-column label="强度" width="80">
              <template #default="{ row }">
                <el-tag :type="intensityTag(row.intensity)" size="small">
                  {{ INTENSITY[row.intensity] || row.intensity }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="备注" min-width="160" show-overflow-tooltip>
              <template #default="{ row }">{{ row.notes || '—' }}</template>
            </el-table-column>
            <el-table-column label="操作" width="80" fixed="right">
              <template #default="{ row }">
                <el-button
                  link
                  type="danger"
                  size="small"
                  :loading="deletingRecordId === row.id"
                  @click="removeRecord(row)"
                >
                  删除
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </template>
      </div>
    </el-drawer>

    <!-- 新增训练记录弹窗 -->
    <el-dialog
      v-model="recordVisible"
      title="新增训练记录"
      width="640px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form ref="recordFormRef" :model="recordForm" :rules="recordRules" label-width="92px">
        <el-row :gutter="16">
          <el-col :span="24">
            <el-form-item label="学员" prop="memberId">
              <el-select
                v-model="recordForm.memberId"
                placeholder="请选择学员"
                filterable
                :loading="studentOptionsLoading"
                style="width: 100%"
              >
                <el-option
                  v-for="item in studentOptions"
                  :key="item.memberId"
                  :label="`${item.name}（${item.memberNo}）`"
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
.detail-body {
  min-height: 200px;
}
.stat-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
  margin: 16px 0 4px;
}
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 20px 0 12px;
}
.section-title {
  font-size: 15px;
  font-weight: 600;
  color: #303133;
}
</style>
