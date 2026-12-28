<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { authState, setStoredUser } from '@/stores/auth'
import { formatDate } from '@/utils/format'

const loading = ref(true)
const error = ref('')
const saving = ref(false)
const profile = ref(null)
const formRef = ref(null)

const account = computed(() => authState.user?.account || profile.value?.memberNo || '—')

const form = reactive({
  name: '',
  gender: '男',
  age: null,
  heightCm: null,
  weightKg: null,
  phone: '',
  email: '',
  emergencyContact: '',
  notes: '',
})

const rules = {
  name: [
    { required: true, message: '请填写姓名', trigger: 'blur' },
    { max: 50, message: '姓名不能超过 50 个字符', trigger: 'blur' },
  ],
  gender: [{ required: true, message: '请选择性别', trigger: 'change' }],
  age: [
    { required: true, message: '请填写年龄', trigger: 'change' },
    { type: 'number', min: 1, max: 120, message: '年龄需在 1-120 岁之间', trigger: 'change' },
  ],
  heightCm: [
    { required: true, message: '请填写身高', trigger: 'change' },
    { type: 'number', min: 100, max: 250, message: '身高需在 100-250cm 之间', trigger: 'change' },
  ],
  weightKg: [
    { required: true, message: '请填写体重', trigger: 'change' },
    { type: 'number', min: 20, max: 300, message: '体重需在 20-300kg 之间', trigger: 'change' },
  ],
  phone: [
    { required: true, message: '请填写手机号', trigger: 'blur' },
    { pattern: /^1[3-9]\d{9}$/, message: '请输入正确的 11 位手机号', trigger: 'blur' },
  ],
  email: [
    { max: 100, message: '邮箱长度不能超过 100 个字符', trigger: 'blur' },
    {
      validator: (rule, value, callback) => {
        if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
          callback(new Error('请输入正确的邮箱地址'))
        } else {
          callback()
        }
      },
      trigger: 'blur',
    },
  ],
  emergencyContact: [{ max: 100, message: '紧急联系人不能超过 100 个字符', trigger: 'blur' }],
  notes: [{ max: 500, message: '备注不能超过 500 个字符', trigger: 'blur' }],
}

function fillForm(data) {
  form.name = data?.name || ''
  form.gender = data?.gender || '男'
  form.age = data?.age ?? null
  form.heightCm = data?.heightCm != null ? Number(data.heightCm) : null
  form.weightKg = data?.weightKg != null ? Number(data.weightKg) : null
  form.phone = data?.phone || ''
  form.email = data?.email || ''
  form.emergencyContact = data?.emergencyContact || ''
  form.notes = data?.notes || ''
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const data = await http.get('/api/member/profile')
    profile.value = data
    fillForm(data)
    nextTick(() => formRef.value?.clearValidate())
  } catch (err) {
    error.value = err?.message || '个人资料加载失败'
  } finally {
    loading.value = false
  }
}

function resetForm() {
  if (!profile.value) return
  fillForm(profile.value)
  nextTick(() => formRef.value?.clearValidate())
}

async function save() {
  if (!formRef.value || saving.value) return
  try {
    await formRef.value.validate()
  } catch {
    return
  }
  saving.value = true
  try {
    const data = await http.put('/api/member/profile', {
      name: form.name.trim(),
      gender: form.gender,
      age: form.age,
      heightCm: form.heightCm,
      weightKg: form.weightKg,
      phone: form.phone.trim(),
      email: form.email.trim(),
      emergencyContact: form.emergencyContact.trim(),
      notes: form.notes.trim(),
    })
    profile.value = data
    fillForm(data)
    setStoredUser({ ...authState.user, name: data.name })
    ElMessage.success('个人资料已保存')
    formRef.value?.clearValidate()
  } catch {
    // 错误已由全局提示（如手机号已被使用），保留表单内容
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader title="个人资料" subtitle="维护个人资料与联系方式，保存后立即生效" />

    <div v-if="error" class="mb-16">
      <el-alert :title="`加载失败：${error}`" type="error" :closable="false" show-icon />
      <el-button type="primary" class="mt-12" @click="load">重新加载</el-button>
    </div>

    <div v-loading="loading" class="profile-body">
      <template v-if="profile">
        <el-card shadow="never" class="mb-16">
          <template #header>
            <div class="card-head">
              <span>基本信息</span>
              <span class="muted small">会员号、账号、加入日期与状态不可修改</span>
            </div>
          </template>
          <el-descriptions class="profile-summary" :column="4" border>
            <el-descriptions-item label="会员号">{{ profile.memberNo }}</el-descriptions-item>
            <el-descriptions-item label="账号">{{ account }}</el-descriptions-item>
            <el-descriptions-item label="加入日期">{{ formatDate(profile.joinedAt) }}</el-descriptions-item>
            <el-descriptions-item label="状态">
              <StatusBadge kind="member" :status="profile.status" />
            </el-descriptions-item>
            <el-descriptions-item label="当前会员卡">
              {{ profile.activeCardName || '暂无有效会员卡' }}
            </el-descriptions-item>
            <el-descriptions-item label="卡到期日">
              {{ profile.cardExpireDate || '—' }}
            </el-descriptions-item>
            <el-descriptions-item label="累计打卡">{{ profile.totalCheckins }} 次</el-descriptions-item>
            <el-descriptions-item label="剩余次数">
              {{ profile.remainingSessions != null ? `${profile.remainingSessions} 次` : '—' }}
            </el-descriptions-item>
          </el-descriptions>
        </el-card>

        <el-card shadow="never">
          <template #header>
            <div class="card-head">
              <span>编辑资料</span>
              <span class="muted small">带 * 为必填项，手机号需为 11 位且未被其他会员使用</span>
            </div>
          </template>

          <el-form ref="formRef" :model="form" :rules="rules" label-width="110px">
            <el-row :gutter="20">
              <el-col :xs="24" :md="12">
                <el-form-item label="姓名" prop="name">
                  <el-input v-model="form.name" maxlength="50" placeholder="请输入姓名" />
                </el-form-item>
              </el-col>
              <el-col :xs="24" :md="12">
                <el-form-item label="性别" prop="gender">
                  <el-radio-group v-model="form.gender">
                    <el-radio-button value="男">男</el-radio-button>
                    <el-radio-button value="女">女</el-radio-button>
                  </el-radio-group>
                </el-form-item>
              </el-col>
              <el-col :xs="24" :md="12">
                <el-form-item label="年龄" prop="age">
                  <el-input-number
                    v-model="form.age"
                    :min="1"
                    :max="120"
                    :step="1"
                    controls-position="right"
                    style="width: 100%"
                  />
                </el-form-item>
              </el-col>
              <el-col :xs="24" :md="12">
                <el-form-item label="手机号" prop="phone">
                  <el-input v-model="form.phone" maxlength="11" placeholder="请输入 11 位手机号" />
                </el-form-item>
              </el-col>
              <el-col :xs="24" :md="12">
                <el-form-item label="身高（cm）" prop="heightCm">
                  <el-input-number
                    v-model="form.heightCm"
                    :min="100"
                    :max="250"
                    :step="1"
                    :precision="1"
                    controls-position="right"
                    style="width: 100%"
                  />
                </el-form-item>
              </el-col>
              <el-col :xs="24" :md="12">
                <el-form-item label="体重（kg）" prop="weightKg">
                  <el-input-number
                    v-model="form.weightKg"
                    :min="20"
                    :max="300"
                    :step="0.5"
                    :precision="1"
                    controls-position="right"
                    style="width: 100%"
                  />
                </el-form-item>
              </el-col>
              <el-col :xs="24" :md="12">
                <el-form-item label="邮箱" prop="email">
                  <el-input v-model="form.email" maxlength="100" placeholder="选填，如 zhouwei@yuefit.cn" />
                </el-form-item>
              </el-col>
              <el-col :xs="24" :md="12">
                <el-form-item label="紧急联系人" prop="emergencyContact">
                  <el-input
                    v-model="form.emergencyContact"
                    maxlength="100"
                    placeholder="选填，如 姓名（关系）手机号"
                  />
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
                    placeholder="选填：训练目标、身体情况或其它需要说明的信息"
                  />
                </el-form-item>
              </el-col>
            </el-row>

            <el-form-item>
              <el-button type="primary" :loading="saving" @click="save">保存修改</el-button>
              <el-button :disabled="saving" @click="resetForm">重置</el-button>
            </el-form-item>
          </el-form>
        </el-card>
      </template>
    </div>
  </div>
</template>

<style scoped>
.profile-summary { container-type:inline-size; }
@container (max-width: 960px) {
  .profile-summary :deep(.el-descriptions__table tr) {
    display:grid;
    grid-template-columns:repeat(2, 94px minmax(0,1fr));
  }
  .profile-summary :deep(.el-descriptions__cell) { overflow-wrap:anywhere; }
}
@container (max-width: 580px) {
  .profile-summary :deep(.el-descriptions__table tr) {
    grid-template-columns:94px minmax(0,1fr);
  }
}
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
.profile-body {
  min-height: 200px;
}
</style>
