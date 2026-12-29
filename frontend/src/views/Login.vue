<script setup>
import AuthLayout from '@/layouts/AuthLayout.vue'
import { User, Lock } from '@element-plus/icons-vue'
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import http from '@/api/http'
import { authState, getLastRole, homeForRole, setStoredUser } from '@/stores/auth'

const route = useRoute()
const router = useRouter()

const roleOptions = [
  { value: 'ADMIN', label: '管理员', placeholder: '请输入管理员账号' },
  { value: 'COACH', label: '教练', placeholder: '请输入教练账号' },
  { value: 'MEMBER', label: '会员', placeholder: '请输入账号、会员号或手机号' },
]

const validRoles = roleOptions.map((item) => item.value)
const queryRole = String(route.query.role || '').toUpperCase()
const initialRole = validRoles.includes(queryRole)
  ? queryRole
  : validRoles.includes(getLastRole())
    ? getLastRole()
    : 'MEMBER'

const role = ref(initialRole)
const loading = ref(false)
const error = ref('')
const form = reactive({ account: '', password: '' })
const currentRole = computed(() => roleOptions.find((item) => item.value === role.value) || roleOptions[0])

function onRoleChange(value) {
  role.value = value
  error.value = ''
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
    ElMessage.success({ message: `欢迎回来，${data.name}`, offset: window.innerWidth <= 700 ? 66 : 16, duration: 1600 })
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : ''
    const home = homeForRole(data.role)
    await router.replace(redirect && redirect.startsWith(home) ? redirect : home)
  } catch (err) {
    error.value = err?.message || '登录失败，请稍后重试'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AuthLayout class="login-page">
    <section class="login-card">
      <h1 class="login-title sr-only">登录</h1>
      <el-radio-group v-model="role" class="role-group" aria-label="登录身份" @change="onRoleChange">
        <el-radio-button v-for="item in roleOptions" :key="item.value" :value="item.value">
          {{ item.label }}
        </el-radio-button>
      </el-radio-group>
      <el-form :model="form" label-position="top" class="login-form" @submit.prevent="submit">
        <el-form-item label="账号">
          <el-input v-model="form.account" size="large" :placeholder="currentRole.placeholder"
            autocomplete="username" clearable :prefix-icon="User" />
        </el-form-item>
        <el-form-item label="密码">
          <el-input v-model="form.password" size="large" type="password" show-password
            placeholder="请输入密码" autocomplete="current-password" :prefix-icon="Lock" />
        </el-form-item>
        <el-alert v-if="error" class="login-error mb-16" type="error" :title="error" :closable="false" show-icon />
        <el-button type="primary" class="auth-submit login-button" size="large" native-type="submit" :loading="loading">
          登录
        </el-button>
      </el-form>
      <div class="auth-switch login-register">
        <router-link to="/register">立即注册</router-link>
      </div>
    </section>
  </AuthLayout>
</template>

<style scoped>
.role-group { width:100%; margin-bottom:24px; }
.role-group :deep(.el-radio-button) { flex:1; }
.role-group :deep(.el-radio-button__inner) { width:100%; padding:11px 0; }
</style>
