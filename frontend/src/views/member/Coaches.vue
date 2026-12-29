<script setup>
import { nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import http from '@/api/http'
import {
  dayjs,
  formatCurrency,
  formatDate,
  formatTimeRange,
} from '@/utils/format'

const FOCUS_SUGGESTIONS = [
  '增肌塑形',
  '减脂燃脂',
  '体态矫正',
  '肩颈放松',
  '核心力量',
  '下肢力量',
  '运动康复',
  '体能提升',
]

// ---------- 教练列表 ----------
const coaches = ref([])
const coachesLoading = ref(true)
const coachesError = ref('')
const query = reactive({ keyword: '' })

async function loadCoaches() {
  coachesLoading.value = true
  coachesError.value = ''
  try {
    const data = await http.get('/api/member/coaches', {
      params: { keyword: query.keyword.trim() || undefined },
    })
    coaches.value = data || []
    if (selectedCoach.value) {
      const updated = coaches.value.find((item) => item.id === selectedCoach.value.id)
      if (updated) selectedCoach.value = updated
    }
  } catch (err) {
    coachesError.value = err?.message || '教练列表加载失败'
  } finally {
    coachesLoading.value = false
  }
}

function searchCoaches() {
  loadCoaches()
}

function resetCoaches() {
  query.keyword = ''
  loadCoaches()
}

// ---------- 可约时段 ----------
const selectedCoach = ref(null)
const slots = ref([])
const slotsLoading = ref(false)
const slotsError = ref('')

async function loadSlots(coachId) {
  if (!coachId) return
  slotsLoading.value = true
  slotsError.value = ''
  try {
    slots.value = (await http.get(`/api/member/coaches/${coachId}/slots`)) || []
  } catch (err) {
    slotsError.value = err?.message || '可约时段加载失败'
    slots.value = []
  } finally {
    slotsLoading.value = false
  }
}

async function chooseCoach(row) {
  selectedCoach.value = row
  await loadSlots(row.id)
}

function slotMinutes(slot) {
  if (!slot?.startTime || !slot?.endTime) return 0
  return Math.max(0, dayjs(slot.endTime).diff(dayjs(slot.startTime), 'minute'))
}

// ---------- 预约私教 ----------
const bookingVisible = ref(false)
const bookingSlot = ref(null)
const bookingSubmitting = ref(false)
const bookingFormRef = ref(null)
const bookingForm = reactive({
  slotId: null,
  focus: '',
  note: '',
})

const bookingRules = {
  focus: [
    { required: true, message: '请填写训练目标', trigger: 'blur' },
    { max: 200, message: '训练目标不能超过 200 个字符', trigger: 'blur' },
  ],
  note: [{ max: 500, message: '备注不能超过 500 个字符', trigger: 'blur' }],
}

function openBooking(slot) {
  bookingSlot.value = slot
  bookingForm.slotId = slot.id
  bookingForm.focus = ''
  bookingForm.note = ''
  bookingVisible.value = true
  nextTick(() => bookingFormRef.value?.clearValidate())
}

function suggestFocus(query, callback) {
  callback(FOCUS_SUGGESTIONS.filter(goal => goal.includes(query.trim())).map(value => ({ value })))
}

function closeBooking() {
  if (bookingSubmitting.value) return
  bookingVisible.value = false
}

async function submitBooking() {
  if (!bookingFormRef.value || bookingSubmitting.value) return
  try {
    await bookingFormRef.value.validate()
  } catch {
    return
  }
  bookingSubmitting.value = true
  try {
    await http.post('/api/member/coach-bookings', {
      slotId: bookingForm.slotId,
      focus: bookingForm.focus.trim(),
      note: bookingForm.note.trim(),
    })
    ElMessage.success('私教预约成功')
    bookingVisible.value = false
    const coachId = selectedCoach.value?.id || bookingSlot.value?.coachId
    await Promise.all([loadCoaches(), loadSlots(coachId)])
  } catch {
    // 409 冲突 / 时段已被占用等由全局提示，刷新时段供重新选择
    const coachId = selectedCoach.value?.id || bookingSlot.value?.coachId
    if (coachId) await loadSlots(coachId)
  } finally {
    bookingSubmitting.value = false
  }
}

onMounted(loadCoaches)
</script>

<template>
  <div class="page">
    <div v-if="coachesError" class="mb-16">
      <el-alert :title="`加载失败：${coachesError}`" type="error" :closable="false" show-icon />
      <el-button type="primary" class="mt-12" @click="loadCoaches">重新加载</el-button>
    </div>

    <el-card shadow="never" header="教练列表">
      <div class="toolbar">
        <el-input
          v-model="query.keyword"
          placeholder="搜索教练姓名 / 擅长领域"
          clearable
          style="width: 220px"
          @keyup.enter="searchCoaches"
          @clear="searchCoaches"
        />
        <el-button type="primary" @click="searchCoaches">查询</el-button>
        <el-button @click="resetCoaches">重置</el-button>
      </div>

      <el-table
        v-loading="coachesLoading"
        :data="coaches"
        border
        style="width: 100%"
        empty-text="暂无符合条件的在职教练"
      >
        <el-table-column prop="name" label="姓名" min-width="130" show-overflow-tooltip />
        <el-table-column prop="title" label="头衔" min-width="140" show-overflow-tooltip />
        <el-table-column prop="specialty" label="擅长" min-width="110" />
        <el-table-column label="年限" width="90">
          <template #default="{ row }">{{ row.yearsExperience }} 年</template>
        </el-table-column>
        <el-table-column label="课时费" width="110">
          <template #default="{ row }">{{ formatCurrency(row.hourlyRate) }}/节</template>
        </el-table-column>
        <el-table-column label="可约时段数" width="110">
          <template #default="{ row }">
            <el-tag :type="row.availableSlots > 0 ? 'success' : 'info'">
              {{ row.availableSlots }} 个
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }">
            <el-button
              :type="selectedCoach && selectedCoach.id === row.id ? 'primary' : ''"
              @click="chooseCoach(row)"
            >
              选择
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-card
      v-if="selectedCoach"
      v-loading="slotsLoading"
      shadow="never"
      class="mt-16"
      :header="`${selectedCoach.name}的可约时段`"
    >
      <div v-if="slotsError" class="mb-12">
        <el-alert :title="`可约时段加载失败：${slotsError}`" type="error" :closable="false" show-icon />
        <el-button
          type="primary"
          class="mt-12"
          @click="loadSlots(selectedCoach && selectedCoach.id)"
        >
          重试
        </el-button>
      </div>

      <div v-if="selectedCoach.bio" class="coach-bio">
        {{ selectedCoach.bio }}
      </div>
      <el-table
        :data="slots"
        border
        style="width: 100%"
        empty-text="该教练暂无可约时段，请选择其他教练"
      >
        <el-table-column label="日期" width="160">
          <template #default="{ row }">{{ formatDate(row.startTime) }}</template>
        </el-table-column>
        <el-table-column label="时间" width="150">
          <template #default="{ row }">{{ formatTimeRange(row.startTime, row.endTime) }}</template>
        </el-table-column>
        <el-table-column label="时长" width="100">
          <template #default="{ row }">{{ slotMinutes(row) }} 分钟</template>
        </el-table-column>
        <el-table-column label="备注" min-width="200">
          <template #default="{ row }">{{ row.note || '—' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" @click="openBooking(row)">预约</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 预约私教弹窗 -->
    <el-dialog
      v-model="bookingVisible"
      title="预约私教"
      width="600px"
      :close-on-click-modal="false"
      @closed="bookingSlot = null"
    >
      <template v-if="bookingSlot">
        <el-descriptions :column="2" border class="mb-16">
          <el-descriptions-item label="教练">
            {{ selectedCoach ? selectedCoach.name : '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="课时费">
            {{ selectedCoach ? formatCurrency(selectedCoach.hourlyRate) + '/节' : '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="预约时间" :span="2">
            {{ formatDate(bookingSlot.startTime) }}
            {{ formatTimeRange(bookingSlot.startTime, bookingSlot.endTime) }}
            （{{ slotMinutes(bookingSlot) }} 分钟）
          </el-descriptions-item>
          <el-descriptions-item label="时段备注" :span="2">
            {{ bookingSlot.note || '—' }}
          </el-descriptions-item>
        </el-descriptions>

        <el-form ref="bookingFormRef" :model="bookingForm" :rules="bookingRules" label-width="88px">
          <el-form-item label="训练目标" prop="focus">
            <el-autocomplete
              v-model="bookingForm.focus"
              :fetch-suggestions="suggestFocus"
              placeholder="例如：增肌塑形、体态矫正"
              maxlength="200"
              clearable
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="备注" prop="note">
            <el-input
              v-model="bookingForm.note"
              type="textarea"
              :rows="3"
              maxlength="500"
              show-word-limit
              placeholder="训练偏好或注意事项（选填）"
            />
          </el-form-item>
        </el-form>
      </template>
      <template #footer>
        <div class="dialog-footer">
          <el-button :disabled="bookingSubmitting" @click="closeBooking">取消</el-button>
          <el-button type="primary" :loading="bookingSubmitting" @click="submitBooking">提交预约</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.coach-bio {
  margin-bottom: 12px;
  line-height: 1.7;
}
</style>
