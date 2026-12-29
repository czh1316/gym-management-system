<script setup>
// TailAdmin Vue AppSidebar, useSidebar & AppHeader adapted for Element Plus.
// See public/licenses/tailadmin.txt.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import { authState, clearStoredUser, getStoredUser } from '@/stores/auth'
import { ROLE_LABEL } from '@/utils/constants'
import AppIcon from '@/components/AppIcon.vue'
import ClubBrand from '@/components/ClubBrand.vue'

const route = useRoute()
const router = useRouter()
const MENUS = {
  ADMIN: [
    { label: '运营总览', to: '/admin/dashboard', icon: 'layout-dashboard', group: '工作台' },
    { label: '数据洞察', to: '/admin/analytics', icon: 'chart-histogram', keywords: '统计 报表 分析 出勤' },
    { label: 'AI 经营决策', to: '/admin/assistant', icon: 'trending-up', keywords: '智能 助手 运营 分析 对话' },
    { label: '会员管理', to: '/admin/members', icon: 'users', group: '人员与会籍' },
    { label: '教练管理', to: '/admin/coaches', icon: 'user-star' },
    { label: '会员卡', to: '/admin/cards', icon: 'credit-card', keywords: '套餐 发卡' },
    { label: '缴费管理', to: '/admin/payments', icon: 'receipt-2', group: '财务', keywords: '支付 订单 退款 收款' },
    { label: '收支管理', to: '/admin/finance', icon: 'wallet', keywords: '财务 收入 支出 利润' },
    { label: '健身项目', to: '/admin/classes', icon: 'calendar-event', group: '场馆运营', keywords: '团课 课程 排课' },
    { label: '预约管理', to: '/admin/bookings', icon: 'calendar-check' },
    { label: '场地管理', to: '/admin/venues', icon: 'map-pin' },
    { label: '器械管理', to: '/admin/equipment', icon: 'barbell' },
    { label: '打卡记录', to: '/admin/checkins', icon: 'fingerprint' },
  ],
  MEMBER: [
    { label: '会员首页', to: '/member/home', icon: 'home', group: '个人中心' },
    { label: 'AI 健身计划', to: '/member/assistant', icon: 'target', keywords: '智能 助手 训练 运动 对话' },
    { label: '会员卡', to: '/member/cards', icon: 'credit-card' },
    { label: '课程预约', to: '/member/classes', icon: 'calendar-event', group: '训练与预约' },
    { label: '私教预约', to: '/member/coaches', icon: 'user-star' },
    { label: '我的预约', to: '/member/bookings', icon: 'calendar-check' },
    { label: '健身打卡', to: '/member/checkins', icon: 'fingerprint' },
    { label: '个人资料', to: '/member/profile', icon: 'user-circle', group: '账号' },
  ],
  COACH: [
    { label: '教练工作台', to: '/coach/dashboard', icon: 'layout-dashboard', group: '工作台' },
    { label: '预约排期', to: '/coach/bookings', icon: 'calendar-time' },
    { label: '我的学员', to: '/coach/students', icon: 'users', group: '学员与教学' },
    { label: '训练记录', to: '/coach/records', icon: 'clipboard-text' },
    { label: '可约时间', to: '/coach/schedule', icon: 'clock' },
  ],
}


const user = computed(() => authState.user || getStoredUser() || {})
const role = computed(() => route.meta.role || user.value.role || 'ADMIN')
const menuItems = computed(() => MENUS[role.value] || [])
const menuSections = computed(() => {
  const sections = []
  for (const item of menuItems.value) {
    if (item.group) sections.push({ label: item.group, items: [] })
    sections.at(-1).items.push(item)
  }
  return sections
})
const main = ref(null)
const compactScreen = window.matchMedia('(max-width: 900px)')
const isMobile = ref(compactScreen.matches)
const open = ref(localStorage.getItem('yue_sidebar') !== 'closed')
const openMobile = ref(false)
const collapsed = computed(() => !isMobile.value && !open.value)
const fullscreen = ref(Boolean(document.fullscreenElement))
const canFullscreen = document.fullscreenEnabled
const showSearch = ref(false)
const searchInput = ref(null)
const search = ref('')
const cursor = ref(0)
const resultList = ref(null)
const filtered = computed(() => menuItems.value.filter(item =>
  [item.label, item.keywords].some(value => value?.includes(search.value.trim())),
))
function formatToday() {
  const now = new Date()
  return now.toLocaleDateString('zh-CN', { year:'numeric', month:'long', day:'numeric' }) +
    '  ' + now.toLocaleDateString('zh-CN', { weekday:'short' })
}

function handleResize() {
  isMobile.value = compactScreen.matches
  openMobile.value = false
}

function toggleSidebar() {
  if (isMobile.value) openMobile.value = !openMobile.value
  else {
    open.value = !open.value
    localStorage.setItem('yue_sidebar', open.value ? 'open' : 'closed')
  }
}

function go(to) {
  if (!to) return
  openMobile.value = false
  showSearch.value = false
  router.push(to)
}

function openSearch() {
  search.value = ''
  cursor.value = 0
  showSearch.value = true
}

function moveCursor(delta) {
  const size = filtered.value.length
  if (!size) return
  cursor.value = (cursor.value + delta + size) % size
  resultList.value?.children[cursor.value]?.scrollIntoView({ block:'nearest' })
}

function handleKeyDown(event) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    if (showSearch.value) searchInput.value?.focus()
    else if (!openMobile.value && ![...document.querySelectorAll('.el-overlay')].some(el => el.getClientRects().length)) openSearch()
  }
}

function syncFullscreen() { fullscreen.value = Boolean(document.fullscreenElement) }
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    ElMessage.warning('当前浏览器无法切换全屏，请使用 F11')
  }
}

watch(() => route.path, () => {
  openMobile.value = false
  nextTick(() => main.value?.scrollTo(0, 0))
})
onMounted(() => {
  compactScreen.addEventListener('change', handleResize)
  document.addEventListener('keydown', handleKeyDown)
  document.addEventListener('fullscreenchange', syncFullscreen)
})
onBeforeUnmount(() => {
  compactScreen.removeEventListener('change', handleResize)
  document.removeEventListener('keydown', handleKeyDown)
  document.removeEventListener('fullscreenchange', syncFullscreen)
})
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
  <div class="role-layout" :class="{ collapsed }">
    <component :is="isMobile ? 'el-drawer' : 'aside'"
      v-bind="isMobile ? { modelValue: openMobile, direction: 'ltr', size: '264px', withHeader: false, title: '功能菜单' } : {}"
      class="role-aside" @update:model-value="openMobile = $event">
      <div class="role-title">
        <router-link :to="menuItems[0].to" @click="openMobile = false"><ClubBrand :compact="collapsed" /></router-link>
        <button v-if="isMobile" class="icon-control" aria-label="收起菜单" @click="toggleSidebar"><AppIcon name="x" /></button>
      </div>
      <nav class="menu-scroll" aria-label="功能菜单">
        <el-menu :default-active="route.path" class="role-menu" @select="go">
          <template v-for="section in menuSections" :key="section.label">
            <li class="menu-group" role="presentation">{{ collapsed ? '' : section.label }}</li>
            <el-menu-item v-for="item in section.items" :key="item.to" :index="item.to"
              :title="collapsed ? item.label : undefined" :aria-label="item.label"
              :aria-current="item.to === route.path ? 'page' : undefined">
              <AppIcon :name="item.icon" />
              <span v-if="!collapsed">{{ item.label }}</span>
            </el-menu-item>
          </template>
        </el-menu>
      </nav>
      <div class="role-footer">
        <span v-if="!collapsed" class="user-avatar">{{ (user.name || '用户').slice(0, 1) }}</span>
        <div v-if="!collapsed" class="role-user">
          <strong>{{ user.name || '用户' }}</strong>
          <span>{{ ROLE_LABEL[role] }}</span>
        </div>
        <button type="button" class="role-logout icon-control" title="退出登录" @click="logout">
          <AppIcon name="logout" /><span :class="{ 'sr-only': collapsed }">退出登录</span>
        </button>
      </div>
    </component>

    <div class="role-panel">
      <header class="work-header">
        <button class="icon-control" :aria-expanded="isMobile ? openMobile : open" aria-label="切换导航菜单" @click="toggleSidebar">
          <AppIcon :name="isMobile ? 'menu-2' : 'layout-sidebar'" :size="22" />
        </button>
        <div v-if="isMobile" class="work-brand">跃动健身</div>
        <div v-else class="work-crumb">
          <span>{{ ROLE_LABEL[role] }}中心</span><AppIcon name="chevron-right" :size="15" />
          <strong>{{ route.meta.title }}</strong>
        </div>
        <button class="page-search" aria-label="搜索功能" @click="openSearch">
          <AppIcon name="search" :size="18" /><span>搜索功能</span><kbd>Ctrl K</kbd>
        </button>
        <span class="today"><AppIcon name="calendar-week" :size="18" />{{ formatToday() }}</span>
        <button v-if="canFullscreen" type="button" class="icon-control" :title="fullscreen ? '退出全屏' : '全屏显示'"
          :aria-label="fullscreen ? '退出全屏' : '全屏显示'" @click="toggleFullscreen">
          <AppIcon :name="fullscreen ? 'minimize' : 'maximize'" />
        </button>
      </header>
      <main ref="main" class="role-main"><router-view /></main>
    </div>

    <el-dialog v-model="showSearch" class="nav-dialog" title="搜索功能" width="480px"
      top="12vh" @opened="searchInput?.focus()" destroy-on-close>
      <el-input ref="searchInput" v-model="search" size="large" clearable placeholder="输入页面名称" aria-label="输入页面名称"
        @input="cursor = 0" @keydown.down.prevent="moveCursor(1)" @keydown.up.prevent="moveCursor(-1)"
        @keydown.enter.prevent="!$event.isComposing && go(filtered[cursor]?.to)">
        <template #prefix><AppIcon name="search" /></template>
      </el-input>
      <div ref="resultList" class="result-list">
        <button v-for="(item, index) in filtered" :key="item.to" :class="{ chosen: cursor === index }"
          @click="go(item.to)">
          <AppIcon :name="item.icon" />{{ item.label }}<AppIcon name="arrow-right" :size="16" />
        </button>
        <p v-if="!filtered.length" class="muted">没有匹配的页面，请换个关键词。</p>
      </div>
    </el-dialog>
  </div>
</template>

<style src="../styles/layout.css"></style>
