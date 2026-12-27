<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import { authState, clearStoredUser, getStoredUser } from '@/stores/auth'
import { ROLE_LABEL } from '@/utils/constants'

const route = useRoute()
const router = useRouter()

const MENUS = {
  ADMIN: [
    { label: '运营总览', to: '/admin/dashboard' },
    { label: '会员管理', to: '/admin/members' },
    { label: '教练管理', to: '/admin/coaches' },
    { label: '会员卡', to: '/admin/cards' },
    { label: '缴费管理', to: '/admin/payments' },
    { label: '收支管理', to: '/admin/finance' },
    { label: '健身项目', to: '/admin/classes' },
    { label: '预约管理', to: '/admin/bookings' },
    { label: '场地管理', to: '/admin/venues' },
    { label: '器械管理', to: '/admin/equipment' },
    { label: '打卡记录', to: '/admin/checkins' },
    { label: '数据洞察', to: '/admin/analytics' },
  ],
  MEMBER: [
    { label: '会员首页', to: '/member/home' },
    { label: '会员卡', to: '/member/cards' },
    { label: '课程预约', to: '/member/classes' },
    { label: '私教预约', to: '/member/coaches' },
    { label: '我的预约', to: '/member/bookings' },
    { label: '健身打卡', to: '/member/checkins' },
    { label: '个人资料', to: '/member/profile' },
  ],
  COACH: [
    { label: '教练工作台', to: '/coach/dashboard' },
    { label: '预约排期', to: '/coach/bookings' },
    { label: '我的学员', to: '/coach/students' },
    { label: '训练记录', to: '/coach/records' },
    { label: '可约时间', to: '/coach/schedule' },
  ],
}

const user = computed(() => authState.user || getStoredUser() || {})
const role = computed(() => route.meta.role || user.value.role || 'ADMIN')
const menuItems = computed(() => MENUS[role.value] || [])
const activePath = computed(() => route.path)

async function logout() {
  try {
    await ElMessageBox.confirm('确定退出登录吗？', '提示', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch {
    return
  }
  try {
    await http.post('/api/auth/logout', null, { silent: true })
  } catch {
    // 会话可能已过期，继续清理本地状态
  }
  clearStoredUser()
  router.replace('/login')
  ElMessage.success('已退出登录')
}
</script>

<template>
  <el-container class="role-layout">
    <el-aside width="220px" class="role-aside">
        <div class="role-title">健身房管理系统</div>
      <el-menu
        :router="true"
        :default-active="activePath"
        class="role-menu"
        background-color="#304156"
        text-color="#bfc5d1"
        active-text-color="#ffd04b"
      >
        <el-menu-item v-for="item in menuItems" :key="item.to" :index="item.to">
          {{ item.label }}
        </el-menu-item>
      </el-menu>
      <div class="role-footer">
        <div class="role-user">
          <span class="role-user-name">{{ user.name || '用户' }}</span>
          <span class="role-user-role">{{ ROLE_LABEL[role] }}</span>
        </div>
        <el-button type="text" class="role-logout" @click="logout">退出登录</el-button>
      </div>
    </el-aside>
    <el-main class="role-main">
      <router-view />
    </el-main>
  </el-container>
</template>

<style scoped>
.role-layout {
  height: 100vh;
}
.role-aside {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: #304156;
  color: #bfc5d1;
  overflow: hidden;
}
.role-title {
  flex: none;
  padding: 16px 12px;
  color: #fff;
  font-size: 16px;
  font-weight: 600;
  line-height: 24px;
  text-align: center;
  white-space: nowrap;
}
.role-menu {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  border-right: none;
}
.role-footer {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}
.role-user {
  min-width: 0;
  font-size: 13px;
  line-height: 1.5;
}
.role-user-name {
  display: block;
  overflow: hidden;
  color: #fff;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.role-user-role {
  display: block;
  color: rgba(255, 255, 255, 0.55);
  font-size: 12px;
}
.role-logout {
  flex: none;
  padding: 0;
  color: #bfc5d1 !important;
  font-size: 12px;
}
.role-main {
  height: 100vh;
  padding: 0;
  overflow-y: auto;
  background: #fff;
}

/* 窄屏：侧栏改为顶部换行导航，避免 220px 侧栏挤压内容 */
@media (max-width: 768px) {
  .role-layout {
    flex-direction: column;
    height: auto;
    min-height: 100vh;
  }
  .role-aside {
    width: 100% !important;
    height: auto;
    overflow: visible;
  }
  .role-title {
    padding: 10px 12px;
    text-align: left;
    font-size: 15px;
  }
  .role-menu {
    display: flex;
    flex-wrap: wrap;
    overflow: visible;
  }
  .role-menu :deep(.el-menu-item) {
    flex: none;
    height: 34px;
    min-width: 0;
    padding: 0 12px !important;
    font-size: 13px;
    line-height: 34px;
  }
  .role-footer {
    padding: 8px 12px;
  }
  .role-user {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .role-user-name,
  .role-user-role {
    display: inline;
  }
  .role-main {
    width: 100%;
    height: auto;
    min-height: 60vh;
    overflow: visible;
  }
}
</style>
