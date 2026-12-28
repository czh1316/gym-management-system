<script setup>
import AuthLayout from '@/layouts/AuthLayout.vue'
import AppIcon from '@/components/AppIcon.vue'
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import http from '@/api/http'
import { authState, getLastRole, homeForRole, setStoredUser } from '@/stores/auth'

const route = useRoute()
const router = useRouter()

const roleOptions = [
  { value: 'ADMIN', icon: 'shield-check', label: '管理员', placeholder: '请输入管理员账号' },
  { value: 'COACH', icon: 'barbell', label: '教练', placeholder: '请输入教练账号' },
  { value: 'MEMBER', icon: 'user', label: '会员', placeholder: '请输入账号、会员号或手机号' },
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
    <section class="auth-card login-card">
      <h1 class="auth-title login-title">欢迎回来</h1>
      <p class="auth-subtitle">选择你的身份，登录跃动健身管理系统</p>
      <el-radio-group v-model="role" class="role-group" aria-label="登录身份" @change="onRoleChange">
        <el-radio-button v-for="item in roleOptions" :key="item.value" :value="item.value">
          <AppIcon :name="item.icon" :size="18" />{{ item.label }}
        </el-radio-button>
      </el-radio-group>
      <el-form :model="form" label-position="top" class="login-form" @submit.prevent="submit">
        <el-form-item label="账号">
          <el-input v-model="form.account" size="large" :placeholder="currentRole.placeholder"
            autocomplete="username" clearable>
            <template #prefix><AppIcon name="user-circle" /></template>
          </el-input>
        </el-form-item>
        <el-form-item label="密码">
          <el-input v-model="form.password" size="large" type="password" show-password
            placeholder="请输入密码" autocomplete="current-password">
            <template #prefix><AppIcon name="lock" /></template>
          </el-input>
        </el-form-item>
        <div v-if="error" role="alert" class="auth-error login-error">{{ error }}</div>
        <el-button type="primary" class="auth-submit login-button" native-type="submit" :loading="loading">
          登录 <AppIcon name="arrow-right" />
        </el-button>
      </el-form>
      <div class="auth-switch login-register">
        <span>还没有会员账号？</span>
        <router-link to="/register">立即注册</router-link>
      </div>
    </section>
  </AuthLayout>
</template>

<style scoped>
.role-group { width:100%; padding:5px; background:#f0f3f3; border-radius:12px; margin-bottom:26px; }
.role-group :deep(.el-radio-button) { flex:1; }
.role-group :deep(.el-radio-button .el-radio-button__inner) {
  display:flex; justify-content:center; align-items:center; width:100%; gap:7px; height:42px; padding:0 4px;
  background:transparent; border:0; border-radius:8px; box-shadow:none; font-weight:550; color:#566562;
}
.role-group :deep(.el-radio-button:hover .el-radio-button__inner) { color:var(--green); }
.role-group :deep(.el-radio-button .el-radio-button__inner::before) { border:0; }
.role-group :deep(.el-radio-button.is-active .el-radio-button__inner) {
  background:#fff; color:var(--ink); font-weight:700; box-shadow:0 2px 6px #10241814, 0 0 0 1px #0e211905;
}
.role-group :deep(.is-active .app-icon) { color:var(--green); }
.login-form :deep(.el-input__prefix-inner) { margin-right:10px; color:#71817d; }
.login-form .login-button { margin-top:6px; }
</style>
