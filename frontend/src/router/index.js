import { createRouter, createWebHistory } from 'vue-router'
import http from '@/api/http'
import { authState, clearStoredUser, getStoredUser, homeForRole, setStoredUser } from '@/stores/auth'

const AppLayout = () => import('@/layouts/AppLayout.vue')

const routes = [
  {
    path: '/',
    redirect: () => {
      const user = getStoredUser()
      return user?.role ? homeForRole(user.role) : '/login'
    },
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/Login.vue'),
    meta: { title: '登录' },
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('@/views/Register.vue'),
    meta: { title: '注册' },
  },
  {
    path: '/admin',
    component: AppLayout,
    redirect: '/admin/dashboard',
    meta: { requiresAuth: true, role: 'ADMIN' },
    children: [
      { path: 'dashboard', component: () => import('@/views/admin/Dashboard.vue'), meta: { title: '运营总览' } },
      { path: 'assistant', component: () => import('@/views/Assistant.vue'), meta: { title: 'AI 经营决策' } },
      { path: 'members', component: () => import('@/views/admin/Members.vue'), meta: { title: '会员管理' } },
      { path: 'coaches', component: () => import('@/views/admin/Coaches.vue'), meta: { title: '教练管理' } },
      { path: 'cards', component: () => import('@/views/admin/Cards.vue'), meta: { title: '会员卡' } },
      { path: 'payments', component: () => import('@/views/admin/Payments.vue'), meta: { title: '缴费管理' } },
      { path: 'finance', component: () => import('@/views/admin/Finance.vue'), meta: { title: '收支管理' } },
      { path: 'classes', component: () => import('@/views/admin/Classes.vue'), meta: { title: '健身项目' } },
      { path: 'bookings', component: () => import('@/views/admin/Bookings.vue'), meta: { title: '预约管理' } },
      { path: 'venues', component: () => import('@/views/admin/Venues.vue'), meta: { title: '场地管理' } },
      { path: 'equipment', component: () => import('@/views/admin/Equipment.vue'), meta: { title: '器械管理' } },
      { path: 'checkins', component: () => import('@/views/admin/Checkins.vue'), meta: { title: '打卡记录' } },
      { path: 'feedback', component: () => import('@/views/admin/Feedback.vue'), meta: { title: '用户反馈' } },
      { path: 'analytics', component: () => import('@/views/admin/Analytics.vue'), meta: { title: '数据洞察' } },
    ],
  },
  {
    path: '/member',
    component: AppLayout,
    redirect: '/member/home',
    meta: { requiresAuth: true, role: 'MEMBER' },
    children: [
      { path: 'home', component: () => import('@/views/member/Home.vue'), meta: { title: '会员首页' } },
      { path: 'assistant', component: () => import('@/views/Assistant.vue'), meta: { title: 'AI 健身计划' } },
      { path: 'cards', component: () => import('@/views/member/Cards.vue'), meta: { title: '会员卡' } },
      { path: 'classes', component: () => import('@/views/member/Classes.vue'), meta: { title: '课程预约' } },
      { path: 'coaches', component: () => import('@/views/member/Coaches.vue'), meta: { title: '私教预约' } },
      { path: 'bookings', component: () => import('@/views/member/Bookings.vue'), meta: { title: '我的预约' } },
      { path: 'checkins', component: () => import('@/views/member/Checkins.vue'), meta: { title: '健身打卡' } },
      { path: 'profile', component: () => import('@/views/member/Profile.vue'), meta: { title: '个人资料' } },
      { path: 'feedback', component: () => import('@/views/member/Feedback.vue'), meta: { title: '意见反馈' } },
    ],
  },
  {
    path: '/coach',
    component: AppLayout,
    redirect: '/coach/dashboard',
    meta: { requiresAuth: true, role: 'COACH' },
    children: [
      { path: 'dashboard', component: () => import('@/views/coach/Dashboard.vue'), meta: { title: '教练工作台' } },
      { path: 'bookings', component: () => import('@/views/coach/Bookings.vue'), meta: { title: '预约排期' } },
      { path: 'students', component: () => import('@/views/coach/Students.vue'), meta: { title: '我的学员' } },
      { path: 'records', component: () => import('@/views/coach/Records.vue'), meta: { title: '训练记录' } },
      { path: 'schedule', component: () => import('@/views/coach/Schedule.vue'), meta: { title: '可约时间' } },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFound.vue'),
    meta: { title: '页面未找到' },
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    return { top: 0 }
  },
})

router.beforeEach(async (to) => {
  const meta = to.meta || {}
  let user = getStoredUser()

  if (to.path === '/login' || to.path === '/register') {
    if (user && !to.query.role) return homeForRole(user.role)
    return true
  }

  if (!meta.requiresAuth) return true

  if (!authState.verified) {
    try {
      user = await http.get('/api/auth/me', { silent: true })
      setStoredUser(user)
      authState.verified = true
    } catch {
      clearStoredUser()
      user = null
    }
  }

  if (!user) {
    return {
      path: '/login',
      query: { role: String(meta.role || '').toLowerCase(), redirect: to.fullPath },
    }
  }

  if (meta.role && user.role !== meta.role) {
    return homeForRole(user.role)
  }

  return true
})

router.afterEach((to) => {
  const base = '健身房管理系统'
  document.title = to.meta?.title ? `${to.meta.title} · ${base}` : base
})

export default router
