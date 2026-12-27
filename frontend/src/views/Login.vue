<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import http from '@/api/http'
import { authState, getLastRole, homeForRole, setStoredUser } from '@/stores/auth'

const route = useRoute()
const router = useRouter()

const roleOptions = [
  {
    value: 'ADMIN',
    label: '管理员',
    account: 'admin',
    password: '123456',
    placeholder: '请输入管理员账号',
  },
  {
    value: 'COACH',
    label: '教练',
    account: 'coach01',
    password: '123456',
    placeholder: '请输入教练账号',
  },
  {
    value: 'MEMBER',
    label: '会员',
    account: 'M1001',
    password: '123456',
    placeholder: '请输入会员号或手机号',
  },
]

const validRoles = roleOptions.map((item) => item.value)
const queryRole = String(route.query.role || '').toUpperCase()
const initialRole = validRoles.includes(queryRole)
  ? queryRole
  : validRoles.includes(getLastRole())
    ? getLastRole()
    : 'ADMIN'

const role = ref(initialRole)
const loading = ref(false)
const error = ref('')
const form = reactive({ account: '', password: '' })
const currentRole = computed(() => roleOptions.find((item) => item.value === role.value) || roleOptions[0])

function fillDemo(value) {
  const item = roleOptions.find((option) => option.value === value) || roleOptions[0]
  form.account = item.account
  form.password = item.password
  error.value = ''
}

function onRoleChange(value) {
  role.value = value
  fillDemo(value)
}

async function submit() {
  if (loading.value) return
  error.value = ''
  if (!form.account.trim()) {
    error.value = '请输入账号'
    return
  }
  if (!form.password) {
    error.value = '请输入密码'
    return
  }
  loading.value = true
  try {
    const data = await http.post(
      '/api/auth/login',
      { role: role.value, account: form.account.trim(), password: form.password },
      { silent: true },
    )
    setStoredUser(data)
    authState.verified = true
    ElMessage.success(`欢迎回来，${data.name}`)
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : ''
    const home = homeForRole(data.role)
    await router.replace(redirect && redirect.startsWith(home) ? redirect : home)
  } catch (err) {
    error.value = err?.message || '登录失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

onMounted(() => fillDemo(role.value))
</script>

<template>
  <div class="login-page">
    <el-card class="login-card">
      <h2 class="login-title">健身房管理系统</h2>
      <p class="login-subtitle">{{ currentRole.label }}登录</p>

      <el-radio-group v-model="role" class="role-group" @change="onRoleChange">
        <el-radio-button v-for="item in roleOptions" :key="item.value" :value="item.value">
          {{ item.label }}
        </el-radio-button>
      </el-radio-group>

      <el-form :model="form" class="login-form" @submit.prevent="submit">
        <el-form-item>
          <el-input
            v-model="form.account"
            size="large"
            :placeholder="currentRole.placeholder"
            autocomplete="username"
            @keyup.enter="submit"
          />
        </el-form-item>
        <el-form-item>
          <el-input
            v-model="form.password"
            size="large"
            type="password"
            show-password
            placeholder="请输入密码"
            autocomplete="current-password"
            @keyup.enter="submit"
          />
        </el-form-item>

        <div v-if="error" class="login-error">{{ error }}</div>

        <el-button
          type="primary"
          size="large"
          class="login-button"
          native-type="submit"
          :loading="loading"
        >
          登录
        </el-button>
      </el-form>

    </el-card>
    <div class="login-foot">© 2026 健身房管理系统 · 数据驱动智能健身俱乐部管理系统</div>
  </div>
</template>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: #f0f2f5;
}
.login-card {
  width: 420px;
  max-width: 100%;
}
.login-card :deep(.el-card__body) {
  padding: 28px 32px 24px;
}
.login-title {
  margin: 0 0 6px;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.5;
  text-align: center;
  color: #303133;
}
.login-subtitle {
  margin: 0 0 20px;
  font-size: 13px;
  color: #909399;
  text-align: center;
}
.role-group {
  display: flex;
  width: 100%;
  margin-bottom: 18px;
}
.role-group :deep(.el-radio-button) {
  flex: 1;
}
.role-group :deep(.el-radio-button__inner) {
  width: 100%;
}
.login-form :deep(.el-form-item) {
  margin-bottom: 16px;
}
.login-error {
  margin: -4px 0 12px;
  font-size: 13px;
  line-height: 1.5;
  color: #f56c6c;
}
.login-button {
  width: 100%;
}
.demo-tip {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid #ebeef5;
  font-size: 12px;
  line-height: 1.7;
  color: #909399;
}
.login-foot {
  margin-top: 16px;
  font-size: 12px;
  color: #909399;
}
</style>
