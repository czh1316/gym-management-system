<script setup>
import AuthLayout from '@/layouts/AuthLayout.vue'
import { User, Lock, Right, Medal, Monitor } from '@element-plus/icons-vue'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import http from '@/api/http'
import { authState, homeForRole, setStoredUser } from '@/stores/auth'

const route = useRoute()
const router = useRouter()

const roleOptions = [
  { role: 'MEMBER', label: '会员', icon: User, placeholder: '请输入账号、会员号或手机号', hint: '欢迎回来，预约课程，记录每一次进步。' },
  { role: 'COACH', label: '教练', icon: Medal, placeholder: '请输入教练账号', hint: '查看授课安排，跟进学员的训练进度。' },
  { role: 'ADMIN', label: '管理员', icon: Monitor, placeholder: '请输入管理员账号', hint: '管理会员、排课和场馆运营。' },
]

const currentRole = computed(() => {
  const role = String(route.query.role || '').toUpperCase()
  return roleOptions.find(item => item.role === role) || roleOptions[0]
})
const otherRoles = computed(() => roleOptions.filter(item => item !== currentRole.value))
const accountInput = ref(null)
const loading = ref(false)
const error = ref('')
const form = reactive({ account: '', password: '' })

watch(currentRole, async () => {
  form.account = ''
  form.password = ''
  error.value = ''
  await nextTick()
  accountInput.value?.focus()
})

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
      { role: currentRole.value.role, account: form.account.trim(), password: form.password },
      { silent: true },
    )
    setStoredUser(data)
    authState.verified = true
    ElMessage.success({ message: `欢迎回来，${data.name}`, offset: window.innerWidth <= 700 ? 66 : 16, duration: 1600 })
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : ''
    const home = homeForRole(data.role)
    const sameRole = redirect.startsWith('/' + data.role.toLowerCase() + '/') && router.resolve(redirect).meta.role === data.role
    await router.replace(sameRole ? redirect : home)
  } catch (err) {
    error.value = err?.message || '登录失败，请稍后重试'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AuthLayout class="login-page" autoplay expand-on-hover>
    <section class="login-card" :data-role="currentRole.role">
      <nav class="login-portals" aria-label="切换登录身份">
        <button v-for="item in otherRoles" :key="item.role" type="button"
          :data-login-role="item.role" :disabled="loading"
          @click="router.replace({ path: '/login', query: { role: item.role.toLowerCase() } })">
          <el-icon><component :is="item.icon" /></el-icon>
          {{ item.label }}入口
        </button>
      </nav>
      <header aria-live="polite">
        <h1 class="login-title auth-title">{{ currentRole.label }}登录</h1>
        <p>{{ currentRole.hint }}</p>
      </header>
      <el-form :key="currentRole.role" :model="form" label-position="top" class="login-form"
        @input="error = ''" @submit.prevent="submit">
        <el-form-item label="账号">
          <el-input ref="accountInput" v-model="form.account" size="large" :placeholder="currentRole.placeholder"
            autocomplete="username" clearable :prefix-icon="User" />
        </el-form-item>
        <el-form-item label="密码">
          <el-input v-model="form.password" size="large" type="password" show-password
            placeholder="请输入密码" autocomplete="current-password" :prefix-icon="Lock" />
        </el-form-item>
        <el-alert v-if="error" class="login-error mb-16" type="error" :title="error" :closable="false" show-icon />
        <el-button type="primary" class="auth-submit login-button" size="large" native-type="submit" :loading="loading">
          登录 <el-icon v-if="!loading" class="el-icon--right"><Right /></el-icon>
        </el-button>
      </el-form>
      <div v-if="currentRole.role === 'MEMBER'" class="auth-switch login-register">
        还没有会员账号？
        <router-link to="/register">立即注册</router-link>
      </div>
    </section>
  </AuthLayout>
</template>

<style scoped>
.login-card { padding: 58px 0 30px; }
.login-portals {
  display: flex;
  align-items: center;
  position: absolute;
  top: clamp(20px, 4vh, 48px);
  right: clamp(20px, 3vw, 48px);
}
.login-portals button {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 14px;
  min-height: 44px;
  border: 0;
  background: none;
  color: #506466;
  font-size: 14px;
  cursor: pointer;
}
.login-portals button + button::before {
  content: '';
  height: 14px;
  width: 1px;
  background: #d6dfe0;
  margin: 0 8px 0 -14px;
}
.login-portals .el-icon { font-size: 17px; }
.login-portals button:hover, .login-portals [data-login-role="MEMBER"] { color: var(--el-color-primary); }
.login-title { margin: 0; font-size: 36px; letter-spacing: .03em; }
.login-card header p { margin: 10px 0 36px; color: #607176; font-size: 15px; line-height: 1.6; }
.login-form .el-form-item { margin-bottom: 24px; }
.login-form :deep(.el-input__wrapper) { min-height: 52px; }
.login-form :deep(.el-input__prefix) { font-size: 18px; color: #627b7a; }
.login-button { margin-top: 6px; }
@media (max-width: 800px) {
  .login-card { padding: 0; }
  .login-portals { position: static; justify-content: flex-end; margin: -14px 0 12px; }
  .login-portals button:last-child { padding-right: 0; }
  .login-portals button { font-size: 13px; }
  .login-title { font-size: 29px; }
  .login-card header p { margin: 6px 0 24px; font-size: 14px; }
  .login-form .el-form-item { margin-bottom: 18px; }
  .login-form :deep(.el-input__wrapper) { min-height: 48px; }
}
@media (max-width: 360px) {
  .login-form :deep(.el-input__inner::placeholder) { font-size: 14px; }
}
</style>
