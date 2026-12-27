<script setup>
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import http from '@/api/http'
import { authState, homeForRole, setStoredUser } from '@/stores/auth'

const router = useRouter()
const formRef = ref(null)
const loading = ref(false)
const error = ref('')

const form = reactive({
  username: '',
  name: '',
  gender: '男',
  phone: '',
  password: '',
  confirmPassword: '',
})

const rules = {
  username: [
    { required: true, message: '请输入账号', trigger: 'blur' },
    {
      pattern: /^[A-Za-z\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]{2,19}$/,
      message: '账号需为 3-20 位字母、数字、下划线或中文，且以字母或中文开头',
      trigger: 'blur',
    },
  ],
  name: [
    { required: true, message: '请输入姓名', trigger: 'blur' },
    { max: 50, message: '姓名不能超过 50 个字符', trigger: 'blur' },
  ],
  gender: [{ required: true, message: '请选择性别', trigger: 'change' }],
  phone: [
    { required: true, message: '请输入手机号', trigger: 'blur' },
    { pattern: /^1[3-9]\d{9}$/, message: '请输入正确的 11 位手机号', trigger: 'blur' },
  ],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { min: 6, max: 50, message: '密码长度需为 6-50 位', trigger: 'blur' },
  ],
  confirmPassword: [
    { required: true, message: '请再次输入密码', trigger: 'blur' },
    {
      validator: (rule, value, callback) => {
        if (value !== form.password) callback(new Error('两次输入的密码不一致'))
        else callback()
      },
      trigger: 'blur',
    },
  ],
}

function revalidateConfirm() {
  if (form.confirmPassword) formRef.value?.validateField('confirmPassword').catch(() => {})
}

async function submit() {
  if (loading.value) return
  error.value = ''
  try {
    await formRef.value.validate()
  } catch {
    return
  }
  loading.value = true
  try {
    const data = await http.post(
      '/api/auth/register',
      {
        username: form.username.trim(),
        name: form.name.trim(),
        gender: form.gender,
        phone: form.phone.trim(),
        password: form.password,
      },
      { silent: true },
    )
    setStoredUser(data)
    authState.verified = true
    ElMessage.success('注册成功，已自动登录')
    await router.replace(homeForRole(data.role))
  } catch (err) {
    error.value = err?.message || '注册失败，请稍后重试'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="register-page">
    <el-card class="register-card">
      <h2 class="register-title">注册会员账号</h2>
      <p class="register-subtitle">账号、姓名和密码由你自己设定，注册后自动登录</p>

      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-position="top"
        class="register-form"
        @submit.prevent="submit"
      >
        <el-form-item label="账号" prop="username">
          <el-input
            v-model="form.username"
            maxlength="20"
            size="large"
            placeholder="3-20 位字母、数字、下划线或中文"
            autocomplete="username"
          />
        </el-form-item>

        <el-row :gutter="12">
          <el-col :xs="24" :sm="14">
            <el-form-item label="姓名" prop="name">
              <el-input v-model="form.name" maxlength="50" size="large" placeholder="请输入姓名" autocomplete="name" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="10">
            <el-form-item label="性别" prop="gender">
              <el-radio-group v-model="form.gender">
                <el-radio value="男">男</el-radio>
                <el-radio value="女">女</el-radio>
              </el-radio-group>
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="手机号" prop="phone">
          <el-input v-model="form.phone" maxlength="11" size="large" placeholder="请输入 11 位手机号" autocomplete="tel" />
        </el-form-item>

        <el-row :gutter="12">
          <el-col :xs="24" :sm="12">
            <el-form-item label="密码" prop="password">
              <el-input
                v-model="form.password"
                type="password"
                show-password
                size="large"
                maxlength="50"
                placeholder="6-50 位"
                autocomplete="new-password"
                @input="revalidateConfirm"
              />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item label="确认密码" prop="confirmPassword">
              <el-input
                v-model="form.confirmPassword"
                type="password"
                show-password
                size="large"
                maxlength="50"
                placeholder="请再次输入密码"
                autocomplete="new-password"
              />
            </el-form-item>
          </el-col>
        </el-row>

        <div v-if="error" class="register-error">{{ error }}</div>

        <el-button
          type="primary"
          size="large"
          class="register-button"
          native-type="submit"
          :loading="loading"
        >
          注册并登录
        </el-button>
      </el-form>

      <div class="register-login">
        <span>已有账号？</span>
        <router-link to="/login">返回登录</router-link>
      </div>
      <p class="register-note">管理员、教练账号由后台创建；会员可自助注册。</p>
    </el-card>
    <div class="register-foot">© 2026 健身房管理系统 · 数据驱动智能健身俱乐部管理系统</div>
  </div>
</template>

<style scoped>
.register-page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: #f0f2f5;
}
.register-card {
  width: 460px;
  max-width: 100%;
}
.register-card :deep(.el-card__body) {
  padding: 26px 32px 22px;
}
.register-title {
  margin: 0 0 6px;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.5;
  text-align: center;
  color: #303133;
}
.register-subtitle {
  margin: 0 0 16px;
  font-size: 13px;
  color: #909399;
  text-align: center;
}
.register-form :deep(.el-form-item) {
  margin-bottom: 14px;
}
.register-form :deep(.el-form-item__label) {
  margin-bottom: 4px;
  line-height: 20px;
}
.register-error {
  margin: -2px 0 10px;
  font-size: 13px;
  line-height: 1.5;
  color: #f56c6c;
}
.register-button {
  width: 100%;
}
.register-login {
  margin-top: 14px;
  font-size: 13px;
  color: #909399;
  text-align: center;
}
.register-login a {
  color: #409eff;
  text-decoration: none;
}
.register-login a:hover {
  text-decoration: underline;
}
.register-note {
  margin: 12px 0 0;
  padding-top: 12px;
  border-top: 1px solid #ebeef5;
  font-size: 12px;
  line-height: 1.6;
  color: #a8abb2;
  text-align: center;
}
.register-foot {
  margin-top: 16px;
  font-size: 12px;
  color: #909399;
}
</style>
