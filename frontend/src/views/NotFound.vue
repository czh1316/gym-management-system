<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { homeForRole, getStoredUser } from '@/stores/auth'

const router = useRouter()
const target = computed(() => {
  const user = getStoredUser()
  return user?.role ? homeForRole(user.role) : '/login'
})

function goHome() {
  router.replace(target.value)
}
</script>

<template>
  <div class="notfound-page">
    <el-result icon="warning" title="404" sub-title="抱歉，您访问的页面不存在">
      <template #extra>
        <el-button type="primary" @click="goHome">返回首页</el-button>
      </template>
    </el-result>
  </div>
</template>

<style scoped>
.notfound-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f5f7fa;
}
</style>
