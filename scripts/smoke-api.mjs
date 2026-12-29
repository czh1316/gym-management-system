#!/usr/bin/env node
/**
 * 跃动健身 YUE FITNESS · API 冒烟验收脚本（独立 QA）
 * ---------------------------------------------------------------------------
 * 运行：node scripts/smoke-api.mjs [--json <report.json>]
 * 环境：Node >= 24（原生 fetch + 手动 Cookie Jar，零额外依赖）；默认连接 http://localhost:8081
 *       GYM_API_BASE 可覆盖后端地址；QA_WAIT_HEALTH=<秒> 可等待后端健康检查就绪。
 *
 * 设计原则：
 *  - 不改业务代码、不重置数据库；所有写入都落在本次运行新建的独立资源（QA 会员/教练/场地/课程/套餐）
 *    或可安全撤销的既有记录上（M1001 资料改后改回、M1001 新增一条打卡与一条训练记录后删除训练记录）。
 *  - 每次运行有唯一 RUN 后缀，资源互不干扰，可重复执行。
 *  - 每项输出 PASS / FAIL / WARN；FAIL 使进程退出码为 1，WARN 仅记录约定存疑或非强制的观察项。
 *  - 所有 4xx 断言都会检查 HTTP 状态 + 统一响应结构 + 中文 message（且不得泄露 Java 堆栈）。
 */
import { writeFileSync } from 'node:fs'

function trimTrailingSlashes(url) {
  let end = url.length
  while (end > 0 && url[end - 1] === '/') end--
  return url.slice(0, end)
}

const BASE = trimTrailingSlashes(process.env.GYM_API_BASE || 'http://localhost:8081')
const argv = process.argv.slice(2)
let reportPath = ''
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--json') reportPath = argv[++i] || ''
  else if (argv[i].startsWith('--json=')) reportPath = argv[i].slice('--json='.length)
}

// ───────────────────────────── 时间工具 ─────────────────────────────
const NOW = new Date()
const pad2 = (n) => String(n).padStart(2, '0')
const dateStr = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
const dateTimeStr = (d) => `${dateStr(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
const TODAY = dateStr(NOW)
const THIS_MONTH = TODAY.slice(0, 7)
const nowIso = () => dateTimeStr(new Date())
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0)
const addDays = (base, n) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + n, 0, 0, 0)
const shiftDate = (ymd, n) => {
  const [y, m, d] = ymd.split('-').map(Number)
  return dateStr(addDays(new Date(y, m - 1, d), n))
}
/** 相对今天 offset 天、本地时间 HH:mm 的 ISO-LocalDateTime 字符串（无时区后缀） */
function dayAt(offset, hhmm) {
  const d = addDays(startOfDay(NOW), offset)
  const [h, m] = hhmm.split(':').map(Number)
  d.setHours(h, m, 0, 0)
  return dateTimeStr(d)
}
/** 相对今天 offset 天的日期 yyyy-MM-dd */
const dayDate = (offset) => dateStr(addDays(startOfDay(NOW), offset))
/** 本地 ISO 时间加分钟 */
function addMinutes(iso, minutes) {
  const d = new Date(iso)
  d.setMinutes(d.getMinutes() + minutes)
  return dateTimeStr(d)
}

const SUF = Date.now().toString(36).slice(-5)
const RUN = `qa${SUF}`
const PHONE_STAMP = String(Date.now()).slice(-7)
const memberPhone = (d) => `199${PHONE_STAMP}${d}` // 11 位
const coachPhone = (d) => `198${PHONE_STAMP}${d}`

const CN_RE = /[\u4e00-\u9fff]/
const brief = (r) => (r ? `HTTP ${r.status} ${String(r.text ?? '').slice(0, 420)}` : 'no response')

// ───────────────────────────── 结果记录 ─────────────────────────────
const RESULTS = []
let currentGroup = '初始化'
function setGroup(name) {
  currentGroup = name
  console.log(`\n── ${name} ──`)
}
function check(name, cond, detail = '') {
  const pass = Boolean(cond)
  RESULTS.push({ group: currentGroup, name, status: pass ? 'PASS' : 'FAIL', detail: pass ? '' : String(detail || '') })
  if (pass) console.log(`  [PASS] ${name}`)
  else console.log(`  [FAIL] ${name}\n         ↳ ${String(detail || '').slice(0, 700)}`)
  return pass
}
/** 软断言：不满足只记 WARN（不算失败） */
function soft(name, cond, detail = '') {
  const pass = Boolean(cond)
  RESULTS.push({ group: currentGroup, name, status: pass ? 'PASS' : 'WARN', detail: pass ? '' : String(detail || '') })
  if (pass) console.log(`  [PASS] ${name}`)
  else console.log(`  [WARN] ${name}\n         ↳ ${String(detail || '').slice(0, 700)}`)
  return pass
}
const NOTES = []
function note(msg) {
  NOTES.push(msg)
  console.log(`  [INFO] ${msg}`)
}

// ───────────────────────────── HTTP 客户端（手动 Cookie Jar） ─────────────────────────────
class Client {
  constructor(name) {
    this.name = name
    this.jar = new Map()
    this.last = null
  }
  cookieHeader() {
    return [...this.jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
  }
  absorb(res) {
    const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : []
    for (const raw of list) {
      const first = raw.split(';')[0]
      const eq = first.indexOf('=')
      if (eq <= 0) continue
      const key = first.slice(0, eq).trim()
      const value = first.slice(eq + 1).trim()
      if (/Max-Age=0/i.test(raw) || value === '') this.jar.delete(key)
      else this.jar.set(key, value)
    }
  }
  async req(method, path, body, opts = {}) {
    const headers = { Accept: 'application/json', ...(opts.headers || {}) }
    const hasBody = body !== undefined && body !== null
    if (hasBody) headers['Content-Type'] = 'application/json'
    const cookie = this.cookieHeader()
    if (cookie) headers.Cookie = cookie
    let res
    try {
      res = await fetch(BASE + path, {
        method,
        headers,
        body: hasBody ? JSON.stringify(body) : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(30000),
      })
    } catch (err) {
      const out = { status: 0, json: null, text: `NETWORK_ERROR: ${err?.name || ''} ${err?.message || err}`, headers: null, networkError: true }
      this.last = out
      return out
    }
    this.absorb(res)
    const text = await res.text()
    let json = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    const out = { status: res.status, json, text, headers: res.headers }
    this.last = out
    return out
  }
  get(path) {
    return this.req('GET', path)
  }
  post(path, body) {
    return this.req('POST', path, body)
  }
  put(path, body) {
    return this.req('PUT', path, body)
  }
  patch(path, body) {
    return this.req('PATCH', path, body)
  }
  delete(path, body) {
    return this.req('DELETE', path, body)
  }
}

const ok = (r) => Boolean(r && r.status === 200 && r.json && r.json.code === 0)
const data = (r) => (r && r.json ? r.json.data : undefined)
const isPage = (p) => Boolean(p && Array.isArray(p.items) && typeof p.total === 'number' && typeof p.page === 'number' && typeof p.pageSize === 'number')
/** 统一错误体断言：HTTP 状态 ∈ statuses、code===status、data===null、中文 message、无堆栈 */
function err(r, statuses, re) {
  const list = Array.isArray(statuses) ? statuses : [statuses]
  if (!r || !list.includes(r.status)) return false
  if (!r.json || r.json.code !== r.status || r.json.data !== null) return false
  if (typeof r.json.message !== 'string' || !CN_RE.test(r.json.message)) return false
  if (/Exception|at com\.|at java\.|java\.lang\./i.test(r.text || '')) return false
  if (re && !re.test(r.json.message)) return false
  return true
}
/** 409 冲突断言（严格：HTTP 409 + 中文 message + 语义关键词） */
const conflict = (r, re) => r?.status === 409 && err(r, 409, re)

function q(params) {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== null && v !== '') sp.set(k, String(v))
  }
  const s = sp.toString()
  return s ? `?${s}` : ''
}

const S = {} // 跨阶段共享状态

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 0 · 健康检查与认证
// ═══════════════════════════════════════════════════════════════════════════
async function phase0HealthAndAuth() {
  setGroup('0. 健康检查与认证（三角色 / 未登录 / 跨角色 / 退出）')
  const anon = new Client('anon')
  S.anon = anon

  const h = await anon.get('/api/health')
  check(
    'GET /api/health 返回 200，data.status=UP，time 为 ISO 本地时间',
    ok(h) && h.json.message === 'ok' && data(h)?.status === 'UP' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(String(data(h)?.time || '')),
    brief(h),
  )

  const me0 = await anon.get('/api/auth/me')
  check('未登录 GET /api/auth/me → 401 + 中文 message', err(me0, 401), brief(me0))
  for (const p of ['/api/admin/dashboard', '/api/member/dashboard', '/api/coach/dashboard', '/api/admin/members', '/api/member/feedback', '/api/admin/feedback']) {
    const r = await anon.get(p)
    check(`未登录访问 ${p} → 401`, err(r, 401), brief(r))
  }

  // 错误密码 / 错误角色 / 不存在账号（使用独立 probe 会话，不影响后续）
  const probe = new Client('probe')
  const badPwd = await probe.post('/api/auth/login', { role: 'ADMIN', account: 'admin', password: 'wrong-password' })
  check('管理员错误密码登录被拒（400/401 + 中文提示，不含堆栈）', err(badPwd, [400, 401]) && /密码|账号|错误|不正确/.test(badPwd.json.message || ''), brief(badPwd))
  const badRole = await probe.post('/api/auth/login', { role: 'MEMBER', account: 'admin', password: '123456' })
  check('以 MEMBER 角色登录管理员账号被拒（400/401）', err(badRole, [400, 401]), brief(badRole))
  const noUser = await probe.post('/api/auth/login', { role: 'MEMBER', account: 'NO_SUCH_USER_QA', password: '123456' })
  check('不存在账号登录被拒（400/401）', err(noUser, [400, 401]), brief(noUser))

  // 管理员登录
  S.admin = new Client('admin')
  const aLogin = await S.admin.post('/api/auth/login', { role: 'ADMIN', account: 'admin', password: '123456' })
  const aUser = data(aLogin)
  check(
    '管理员 admin/123456 登录成功，返回 LoginUser（ADMIN/陈伟/account=admin）',
    ok(aLogin) && aUser && aUser.role === 'ADMIN' && aUser.account === 'admin' && aUser.name === '陈伟' && aUser.id != null,
    brief(aLogin),
  )
  check('登录响应写入 JSESSIONID Cookie', [...S.admin.jar.keys()].some((k) => /JSESSIONID/i.test(k)), `cookies=${[...S.admin.jar.keys()].join(',')}`)
  const aMe = await S.admin.get('/api/auth/me')
  check('管理员 GET /api/auth/me 返回当前用户且与登录一致', ok(aMe) && data(aMe)?.role === 'ADMIN' && data(aMe)?.id === aUser?.id && data(aMe)?.name === '陈伟', brief(aMe))

  // 管理员跨角色 403
  for (const p of ['/api/member/dashboard', '/api/coach/dashboard', '/api/member/classes', '/api/member/feedback']) {
    const r = await S.admin.get(p)
    check(`管理员访问 ${p} → 403 + 中文 message`, err(r, 403) && /无权|仅|权限/.test(r.json.message || ''), brief(r))
  }

  // 会员 M1001 登录（会员号）
  S.m1001 = new Client('member:M1001')
  const mLogin = await S.m1001.post('/api/auth/login', { role: 'MEMBER', account: 'M1001', password: '123456' })
  const mUser = data(mLogin)
  check(
    '会员 M1001/123456 登录成功（role=MEMBER、memberNo=M1001、姓名非空）',
    ok(mLogin) && mUser && mUser.role === 'MEMBER' && mUser.memberNo === 'M1001' && typeof mUser.name === 'string' && mUser.name.trim().length > 0 && mUser.id != null,
    brief(mLogin),
  )
  S.m1001Id = mUser?.id
  S.m1001Name = mUser?.name
  const mMe = await S.m1001.get('/api/auth/me')
  check('会员 GET /api/auth/me 返回 M1001 且编号和姓名与登录一致', ok(mMe) && data(mMe)?.role === 'MEMBER' && data(mMe)?.memberNo === 'M1001' && data(mMe)?.id === mUser?.id && data(mMe)?.name === S.m1001Name, brief(mMe))
  for (const p of ['/api/admin/dashboard', '/api/coach/dashboard', '/api/admin/members', '/api/admin/feedback']) {
    const r = await S.m1001.get(p)
    check(`会员访问 ${p} → 403 + 中文 message`, err(r, 403) && /无权|仅|权限/.test(r.json.message || ''), brief(r))
  }
  const mAsAdmin = await probe.post('/api/auth/login', { role: 'ADMIN', account: 'M1001', password: '123456' })
  check('会员凭据以 ADMIN 角色登录被拒（400/401）', err(mAsAdmin, [400, 401]), brief(mAsAdmin))

  // 教练 coach01 登录
  S.coach01 = new Client('coach:coach01')
  const cLogin = await S.coach01.post('/api/auth/login', { role: 'COACH', account: 'coach01', password: '123456' })
  const cUser = data(cLogin)
  check(
    '教练 coach01/123456 登录成功（role=COACH、coachNo=C001、姓名非空）',
    ok(cLogin) && cUser && cUser.role === 'COACH' && cUser.coachNo === 'C001' && typeof cUser.name === 'string' && cUser.name.trim().length > 0 && cUser.id != null,
    brief(cLogin),
  )
  S.coach01Id = cUser?.id
  S.coach01Name = cUser?.name
  const cMe = await S.coach01.get('/api/auth/me')
  check('教练 GET /api/auth/me 返回 coach01 且 id/coachNo/姓名一致', ok(cMe) && data(cMe)?.role === 'COACH' && data(cMe)?.id === cUser?.id && data(cMe)?.coachNo === cUser?.coachNo && data(cMe)?.name === S.coach01Name, brief(cMe))
  for (const p of ['/api/admin/dashboard', '/api/member/dashboard', '/api/admin/members', '/api/admin/feedback', '/api/member/feedback']) {
    const r = await S.coach01.get(p)
    check(`教练访问 ${p} → 403 + 中文 message`, err(r, 403) && /无权|仅|权限/.test(r.json.message || ''), brief(r))
  }

  // 退出登录（用管理员主会话验证后重新登录）
  const out = await S.admin.post('/api/auth/logout')
  check('管理员 POST /api/auth/logout 成功（data=null）', ok(out) && data(out) === null, brief(out))
  const meAfter = await S.admin.get('/api/auth/me')
  check('退出后 GET /api/auth/me → 401', err(meAfter, 401), brief(meAfter))
  const dashAfter = await S.admin.get('/api/admin/dashboard')
  check('退出后访问 /api/admin/dashboard → 401（会话已失效）', err(dashAfter, 401), brief(dashAfter))
  const relogin = await S.admin.post('/api/auth/login', { role: 'ADMIN', account: 'admin', password: '123456' })
  check('退出后重新登录管理员成功', ok(relogin) && data(relogin)?.role === 'ADMIN', brief(relogin))
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 1 · 管理员：总览 / 数据分析 / 各模块 GET
// ═══════════════════════════════════════════════════════════════════════════
const REQUIRED_STATS = [
  'totalMembers', 'activeMembers', 'newMembersThisMonth', 'totalCoaches', 'activeCoaches',
  'todayCheckins', 'monthRevenue', 'lastMonthRevenue', 'revenueGrowth', 'monthExpense',
  'monthProfit', 'monthBookings', 'pendingPayments', 'pendingPaymentAmount', 'activeCards',
  'equipmentTotal', 'equipmentNormal',
]

async function phase1AdminReads() {
  setGroup('1. 管理员总览（dashboard）')
  const dashR = await S.admin.get('/api/admin/dashboard')
  const d = data(dashR)
  check('GET /api/admin/dashboard 成功且 data 为对象', ok(dashR) && d && typeof d === 'object', brief(dashR))
  if (!ok(dashR) || !d) throw new Error('管理员 dashboard 不可用，后续依赖数据的断言将跳过')
  S.dashBefore = d
  const st = d.stats || {}

  check(
    'dashboard.stats 包含 17 个字段且均为有限数字',
    REQUIRED_STATS.every((k) => typeof st[k] === 'number' && Number.isFinite(st[k])),
    `异常字段: ${REQUIRED_STATS.filter((k) => typeof st[k] !== 'number')} stats=${JSON.stringify(st)}`,
  )
  check(
    'dashboard 关键指标 > 0（会员/教练/月营收/有效卡/器械）',
    st.totalMembers > 0 && st.activeMembers > 0 && st.totalCoaches > 0 && st.monthRevenue > 0 && st.activeCards > 0 && st.equipmentTotal > 0,
    JSON.stringify(st),
  )
  check(
    'dashboard 口径自洽（activeMembers<=totalMembers、activeCoaches<=totalCoaches、equipmentNormal<=equipmentTotal）',
    st.activeMembers <= st.totalMembers && st.activeCoaches <= st.totalCoaches && st.equipmentNormal <= st.equipmentTotal,
    JSON.stringify(st),
  )
  check('dashboard 月利润 = 月营收 - 月支出', Math.abs(st.monthProfit - (st.monthRevenue - st.monthExpense)) < 0.01, `profit=${st.monthProfit} revenue-expense=${st.monthRevenue - st.monthExpense}`)

  const rt = d.revenueTrend
  check(
    'revenueTrend 为最近 6 个月（字段完整、升序、含当月）',
    Array.isArray(rt) && rt.length === 6 && rt.every((x) => typeof x.month === 'string' && typeof x.income === 'number' && typeof x.expense === 'number' && typeof x.profit === 'number') && rt[5]?.month === THIS_MONTH && rt.every((x, i) => i === 0 || rt[i - 1].month < x.month),
    JSON.stringify(rt),
  )
  check(
    'revenueTrend 当月收入/支出与 stats 一致',
    Boolean(rt?.[5]) && Math.abs(rt[5].income - st.monthRevenue) < 0.01 && Math.abs(rt[5].expense - st.monthExpense) < 0.01,
    `trend=${JSON.stringify(rt?.[5])} stats monthRevenue=${st.monthRevenue} monthExpense=${st.monthExpense}`,
  )

  const at = d.attendanceTrend
  check(
    'attendanceTrend 为最近 7 天（字段完整、升序、末项今天）',
    Array.isArray(at) && at.length === 7 && at[6]?.date === TODAY && at.every((x) => typeof x.date === 'string' && typeof x.label === 'string' && typeof x.checkins === 'number' && typeof x.uniqueMembers === 'number' && typeof x.attendanceRate === 'number') && at.every((x, i) => i === 0 || at[i - 1].date < x.date),
    JSON.stringify(at?.map((x) => x.date)),
  )
  soft('attendanceTrend 今日 checkins 与 stats.todayCheckins 一致', Boolean(at?.[6]) && at[6].checkins === st.todayCheckins, `trend today=${at?.[6]?.checkins} stats todayCheckins=${st.todayCheckins}`)

  const pc = d.popularClasses
  check(
    'popularClasses 非空（≤5）、字段完整、按 bookings 降序',
    Array.isArray(pc) && pc.length >= 1 && pc.length <= 5 && pc.every((x) => x.id != null && x.name && x.category && typeof x.coachName === 'string' && typeof x.bookings === 'number' && typeof x.capacity === 'number' && typeof x.fillRate === 'number') && pc.every((x, i) => i === 0 || pc[i - 1].bookings >= x.bookings),
    JSON.stringify(pc),
  )
  const pe = d.popularEquipment
  check(
    'popularEquipment 非空（≤5）且含 usageCount / usageHours 数字',
    Array.isArray(pe) && pe.length >= 1 && pe.length <= 5 && pe.every((x) => x.id != null && x.name && x.category && typeof x.usageCount === 'number' && typeof x.usageHours === 'number'),
    JSON.stringify(pe),
  )
  const cs = d.cardSales
  check(
    'cardSales 非空且含 name/value/amount',
    Array.isArray(cs) && cs.length >= 1 && cs.every((x) => typeof x.name === 'string' && typeof x.value === 'number' && typeof x.amount === 'number'),
    JSON.stringify(cs),
  )
  check(
    'recentBookings 非空（≤6）且符合 BookingVO 基本字段',
    Array.isArray(d.recentBookings) && d.recentBookings.length >= 1 && d.recentBookings.length <= 6 && d.recentBookings.every((b) => ['CLASS', 'COACH'].includes(b.type) && b.bookingNo && b.memberName && b.startTime && b.status),
    JSON.stringify(d.recentBookings?.slice(0, 2)),
  )
  check(
    'upcomingClasses 非空（≤4）且均为未来开的课',
    Array.isArray(d.upcomingClasses) && d.upcomingClasses.length >= 1 && d.upcomingClasses.length <= 4 && d.upcomingClasses.every((c) => c.id != null && c.name && c.startTime > nowIso()) && d.upcomingClasses.every((c) => c.status === 'OPEN' || c.status === 'FULL'),
    JSON.stringify(d.upcomingClasses?.map((c) => `${c.name}@${c.startTime}`)),
  )
  soft(
    'pendingPaymentList 为数组（≤3）且均为 PENDING',
    Array.isArray(d.pendingPaymentList) && d.pendingPaymentList.length <= 3 && d.pendingPaymentList.every((p) => p.status === 'PENDING' && p.orderNo && typeof p.amount === 'number'),
    `pendingPaymentList=${JSON.stringify(d.pendingPaymentList)}`,
  )

  // ── Analytics 7/30/90 ──
  setGroup('2. 管理员数据洞察（analytics 7/30/90 天）')
  S.analytics = {}
  const OV_KEYS = ['totalMembers', 'activeMembers', 'newMembers', 'attendanceRate', 'uniqueAttendees', 'totalCheckins', 'avgDuration', 'totalBookings', 'classBookings', 'coachBookings', 'income', 'expense', 'profit']
  for (const days of [7, 30, 90]) {
    const ar = await S.admin.get(`/api/admin/analytics?days=${days}`)
    const a = data(ar)
    check(`analytics?days=${days} 请求成功`, ok(ar) && a && typeof a === 'object', brief(ar))
    if (!ok(ar) || !a) continue
    S.analytics[days] = a
    check(`analytics?days=${days} range 正确（days/startDate/endDate）`, a.range?.days === days && a.range?.endDate === TODAY && a.range?.startDate === shiftDate(TODAY, -(days - 1)), JSON.stringify(a.range))
    const ov = a.overview || {}
    check(`analytics?days=${days} overview 字段齐全且为有限数字`, OV_KEYS.every((k) => typeof ov[k] === 'number' && Number.isFinite(ov[k])), `异常字段: ${OV_KEYS.filter((k) => typeof ov[k] !== 'number')}`)
    check(`analytics?days=${days} profit = income - expense`, Math.abs(ov.profit - (ov.income - ov.expense)) < 0.01, `profit=${ov.profit} income=${ov.income} expense=${ov.expense}`)
    check(`analytics?days=${days} totalBookings = classBookings + coachBookings`, ov.totalBookings === ov.classBookings + ov.coachBookings, `total=${ov.totalBookings} class=${ov.classBookings} coach=${ov.coachBookings}`)
    check(
      `analytics?days=${days} attendanceTrend 共 ${days} 天、字段完整、升序、末项今天`,
      Array.isArray(a.attendanceTrend) && a.attendanceTrend.length === days && a.attendanceTrend[days - 1]?.date === TODAY && a.attendanceTrend[0]?.date === shiftDate(TODAY, -(days - 1)) && a.attendanceTrend.every((x) => typeof x.date === 'string' && typeof x.label === 'string' && typeof x.checkins === 'number' && typeof x.uniqueMembers === 'number' && typeof x.attendanceRate === 'number') && a.attendanceTrend.every((x, i) => i === 0 || a.attendanceTrend[i - 1].date < x.date),
      `len=${a.attendanceTrend?.length} first=${a.attendanceTrend?.[0]?.date} last=${a.attendanceTrend?.[a.attendanceTrend?.length - 1]?.date}`,
    )
    check(
      `analytics?days=${days} revenueTrend 与 memberGrowth 各 6 个月`,
      Array.isArray(a.revenueTrend) && a.revenueTrend.length === 6 && Array.isArray(a.memberGrowth) && a.memberGrowth.length === 6 && a.memberGrowth.every((x) => typeof x.totalMembers === 'number' && typeof x.newMembers === 'number' && x.month && x.label),
      `revenueTrend=${a.revenueTrend?.length} memberGrowth=${a.memberGrowth?.length}`,
    )
    check(
      `analytics?days=${days} weekdayDistribution 为 7 项中文星期`,
      Array.isArray(a.weekdayDistribution) && a.weekdayDistribution.length === 7 && a.weekdayDistribution.every((x) => /^周[一二三四五六日]$/.test(x.weekday || '') && typeof x.count === 'number'),
      JSON.stringify(a.weekdayDistribution),
    )
    check(
      `analytics?days=${days} popularClasses / popularEquipment / cardSales 非空（排行≤6）`,
      Array.isArray(a.popularClasses) && a.popularClasses.length >= 1 && a.popularClasses.length <= 6 && Array.isArray(a.popularEquipment) && a.popularEquipment.length >= 1 && a.popularEquipment.length <= 6 && Array.isArray(a.cardSales) && a.cardSales.length >= 1,
      `classes=${a.popularClasses?.length} equipment=${a.popularEquipment?.length} cardSales=${a.cardSales?.length}`,
    )
    check(`analytics?days=${days} 课程排行仅含统计期内的场次`,
      a.popularClasses?.every(({ sessionTime }) => sessionTime?.slice(0, 10) >= a.range.startDate && sessionTime.slice(0, 10) <= a.range.endDate))
    check(`analytics?days=${days} 打卡趋势与星期分布合计均等于区间人次`,
      a.attendanceTrend?.reduce((n, row) => n + row.checkins, 0) === ov.totalCheckins &&
      a.weekdayDistribution?.reduce((n, row) => n + row.count, 0) === ov.totalCheckins)
    check(`analytics?days=${days} 器械排行和卡种销售仅展示有记录的项目`,
      a.popularEquipment?.every((row) => row.usageCount > 0) && a.cardSales?.every((row) => row.value > 0))
    const fresh = await S.admin.get(`/api/admin/analytics?days=${days}&refresh=true`)
    check(`analytics?days=${days} 手动刷新返回同一区间统计`,
      ok(fresh) && data(fresh)?.range?.days === days && data(fresh)?.overview?.totalCheckins === ov.totalCheckins)
    soft(`analytics?days=${days} overview.attendanceRate ≈ uniqueAttendees/activeMembers×100`, ov.activeMembers > 0 && Math.abs(ov.attendanceRate - Math.round((ov.uniqueAttendees / ov.activeMembers) * 1000) / 10) <= 0.2, `rate=${ov.attendanceRate} unique=${ov.uniqueAttendees} active=${ov.activeMembers}`)
    soft(`analytics?days=${days} memberGrowth 末月累计 = overview.totalMembers`, a.memberGrowth?.at(-1)?.totalMembers === ov.totalMembers, `growthLast=${a.memberGrowth?.at(-1)?.totalMembers} overview.totalMembers=${ov.totalMembers}`)
  }
  if (S.analytics[7] && S.analytics[30] && S.analytics[90]) {
    const o7 = S.analytics[7].overview
    const o30 = S.analytics[30].overview
    const o90 = S.analytics[90].overview
    check(
      '时间范围越长累计口径不减少（totalCheckins/uniqueAttendees/totalBookings/newMembers/income）',
      o90.totalCheckins >= o30.totalCheckins && o30.totalCheckins >= o7.totalCheckins &&
        o90.uniqueAttendees >= o30.uniqueAttendees && o30.uniqueAttendees >= o7.uniqueAttendees &&
        o90.totalBookings >= o30.totalBookings && o30.totalBookings >= o7.totalBookings &&
        o90.newMembers >= o30.newMembers && o30.newMembers >= o7.newMembers &&
        o90.income >= o30.income && o30.income >= o7.income,
      `checkins 90/30/7=${o90.totalCheckins}/${o30.totalCheckins}/${o7.totalCheckins} bookings=${o90.totalBookings}/${o30.totalBookings}/${o7.totalBookings} income=${o90.income}/${o30.income}/${o7.income}`,
    )
    S.analytics30Before = S.analytics[30]
  }
  const def = await S.admin.get('/api/admin/analytics')
  check('analytics 缺省 days 默认 30 天', ok(def) && data(def)?.range?.days === 30, brief(def))
  const badDays = await S.admin.get('/api/admin/analytics?days=14')
  soft('analytics 非法 days=14 被拒（400 + 中文提示）', err(badDays, 400), brief(badDays))

  // ── 各模块 GET ──
  setGroup('3. 管理员各模块 GET / 筛选 / 分页结构')

  // 会员
  let r = await S.admin.get('/api/admin/members?page=1&pageSize=10')
  let p = data(r)
  check('GET /api/admin/members 分页结构正确且非空', ok(r) && isPage(p) && p.items.length > 0 && p.total >= p.items.length, brief(r))
  check('MemberVO 字段齐全（id/memberNo/name/gender/phone/status/totalCheckins）', Array.isArray(p?.items) && p.items.every((m) => m.id != null && /^M\d+$/.test(m.memberNo || '') && m.name && m.gender && m.phone && m.status && typeof m.totalCheckins === 'number'), JSON.stringify(p?.items?.[0]))
  const kw = await S.admin.get(`/api/admin/members${q({ keyword: 'M1001' })}`)
  check('会员 keyword=M1001 检索命中对应登录会员', ok(kw) && data(kw)?.items?.some((m) => m.memberNo === 'M1001' && m.id === S.m1001Id && m.name === S.m1001Name), brief(kw))
  const frozen = await S.admin.get(`/api/admin/members${q({ status: 'FROZEN', pageSize: 100 })}`)
  check('会员 status=FROZEN 筛选结果全部为已冻结', ok(frozen) && data(frozen)?.items?.every((m) => m.status === 'FROZEN'), brief(frozen))
  const bigPage = await S.admin.get('/api/admin/members?pageSize=1000')
  check('分页 pageSize 上限 100（请求 1000 返回 pageSize<=100）', ok(bigPage) && data(bigPage)?.pageSize <= 100 && data(bigPage)?.items?.length <= 100, brief(bigPage))
  const mOpts = await S.admin.get('/api/admin/members/options?keyword=M10')
  check('GET /api/admin/members/options 返回数组（≤50）且字段完整', ok(mOpts) && Array.isArray(data(mOpts)) && data(mOpts).length <= 50 && data(mOpts).every((x) => x.id != null && x.memberNo && x.name && x.phone && x.status), brief(mOpts).slice(0, 200))
  S.m1001Member = data(kw)?.items?.find((m) => m.memberNo === 'M1001') || null
  S.frozenMembers = data(frozen)?.items || []

  // 教练
  r = await S.admin.get('/api/admin/coaches?page=1&pageSize=10')
  p = data(r)
  check('GET /api/admin/coaches 分页结构正确且非空', ok(r) && isPage(p) && p.items.length > 0 && p.total >= p.items.length, brief(r))
  check('CoachVO 字段齐全（coachNo/username/name/specialty/status/studentCount/upcomingSessions）', Array.isArray(p?.items) && p.items.every((c) => c.id != null && c.coachNo && c.username && c.name && c.specialty && c.status && typeof c.studentCount === 'number' && typeof c.upcomingSessions === 'number'), JSON.stringify(p?.items?.[0]))
  const ckw = await S.admin.get(`/api/admin/coaches${q({ keyword: S.coach01Name })}`)
  check('按教练姓名检索命中 coach01', ok(ckw) && data(ckw)?.items?.some((c) => c.username === 'coach01' && c.id === S.coach01Id && c.name === S.coach01Name), brief(ckw))
  S.coach01Row = data(ckw)?.items?.find((c) => c.username === 'coach01') || null
  const inactiveCoaches = await S.admin.get('/api/admin/coaches?status=INACTIVE&pageSize=100')
  check('教练 status=INACTIVE 筛选结果全部为停用', ok(inactiveCoaches) && data(inactiveCoaches)?.items?.every((c) => c.status === 'INACTIVE'), brief(inactiveCoaches))
  S.inactiveCoaches = data(inactiveCoaches)?.items || []
  const cOpts = await S.admin.get('/api/admin/coaches/options')
  check('GET /api/admin/coaches/options 返回数组且字段完整', ok(cOpts) && Array.isArray(data(cOpts)) && data(cOpts).length >= 5 && data(cOpts).every((x) => x.id != null && x.name && x.coachNo && x.specialty && x.status), brief(cOpts).slice(0, 200))

  // 会员卡套餐 / 已发卡
  const plansR = await S.admin.get('/api/admin/card-plans')
  S.plans = data(plansR) || []
  check('GET /api/admin/card-plans 返回数组（≥5 个套餐）', ok(plansR) && Array.isArray(S.plans) && S.plans.length >= 5, brief(plansR).slice(0, 300))
  check('PlanVO 字段完整（benefits 为数组、price 数字、DURATION/SESSION 均有）', S.plans.every((x) => x.id != null && x.name && ['DURATION', 'SESSION'].includes(x.cardType) && typeof x.price === 'number' && typeof x.durationDays === 'number' && Array.isArray(x.benefits) && x.status && typeof x.issuedCount === 'number' && typeof x.recommended === 'boolean') && S.plans.some((x) => x.cardType === 'DURATION') && S.plans.some((x) => x.cardType === 'SESSION'), JSON.stringify(S.plans[0]))
  soft('card-plans 中存在推荐套餐（recommended=true）', S.plans.some((x) => x.recommended === true), JSON.stringify(S.plans.map((x) => [x.name, x.recommended])))

  r = await S.admin.get('/api/admin/member-cards?page=1&pageSize=10')
  p = data(r)
  check('GET /api/admin/member-cards 分页结构正确且非空', ok(r) && isPage(p) && p.items.length > 0, brief(r))
  check('MemberCardVO 字段完整（cardNo/memberName/planName/cardType/status/paidAmount）', Array.isArray(p?.items) && p.items.every((c) => c.id != null && c.cardNo && c.memberId != null && c.memberName && c.planName && ['DURATION', 'SESSION'].includes(c.cardType) && c.status && typeof c.paidAmount === 'number' && c.startDate && c.endDate), JSON.stringify(p?.items?.[0]))
  const cardsByKw = await S.admin.get(`/api/admin/member-cards${q({ keyword: 'M1001', pageSize: 100 })}`)
  check('已发卡 keyword=M1001 按会员检索命中', ok(cardsByKw) && data(cardsByKw)?.items?.length >= 1 && data(cardsByKw).items.every((c) => c.memberNo === 'M1001' || c.memberName === S.m1001Name || c.cardNo.includes('M1001') || c.planName.includes('M1001')), brief(cardsByKw).slice(0, 300))

  // 缴费
  r = await S.admin.get('/api/admin/payments?page=1&pageSize=10')
  p = data(r)
  check('GET /api/admin/payments 分页结构正确且非空', ok(r) && isPage(p) && p.items.length > 0, brief(r))
  check('PaymentVO 字段完整（orderNo/memberName/planName/amount/status/createdAt；paymentMethod 允许待支付/取消单为 null）', Array.isArray(p?.items) && p.items.every((x) => x.id != null && x.orderNo && x.memberId != null && x.memberName && x.planName && typeof x.amount === 'number' && 'paymentMethod' in x && x.status && x.createdAt), JSON.stringify(p?.items?.[0]))
  check('缴费列表按创建时间倒序', Array.isArray(p?.items) && p.items.every((x, i) => i === 0 || String(p.items[i - 1].createdAt) >= String(x.createdAt)), JSON.stringify(p?.items?.slice(0, 3).map((x) => x.createdAt)))
  const payStats = await S.admin.get('/api/admin/payments/stats')
  const ps = data(payStats)
  check('GET /api/admin/payments/stats 字段齐全且非负', ok(payStats) && ps && ['totalIncome', 'monthIncome', 'pendingCount', 'pendingAmount', 'paidCount', 'refundedAmount'].every((k) => typeof ps[k] === 'number' && ps[k] >= 0), brief(payStats))
  const pendingPay = await S.admin.get('/api/admin/payments?status=PENDING&pageSize=100')
  check('缴费 status=PENDING 筛选结果全部为待支付', ok(pendingPay) && data(pendingPay)?.items?.every((x) => x.status === 'PENDING'), brief(pendingPay).slice(0, 300))

  // 课程
  r = await S.admin.get('/api/admin/classes?page=1&pageSize=10')
  p = data(r)
  check('GET /api/admin/classes 分页结构正确且非空', ok(r) && isPage(p) && p.items.length > 0, brief(r))
  check('ClassVO 字段完整（classNo/name/category/coachName/venueName/capacity/bookedCount/availableSeats/status）', Array.isArray(p?.items) && p.items.every((c) => c.id != null && c.classNo && c.name && c.category && c.coachName && c.venueName && typeof c.capacity === 'number' && typeof c.bookedCount === 'number' && typeof c.availableSeats === 'number' && c.status && c.startTime && c.endTime), JSON.stringify(p?.items?.[0]))
  const upClasses = await S.admin.get('/api/admin/classes?scope=upcoming&pageSize=100')
  check(
    '课程 scope=upcoming 均为未取消且未开始（status=OPEN/FULL，startTime>now）',
    ok(upClasses) && data(upClasses)?.items?.length >= 1 && data(upClasses).items.every((c) => ['OPEN', 'FULL'].includes(c.status) && c.startTime > nowIso()),
    brief(upClasses).slice(0, 400),
  )
  const hiClasses = await S.admin.get('/api/admin/classes?scope=history&pageSize=100')
  check(
    '课程 scope=history 均为已结束或已取消',
    ok(hiClasses) && data(hiClasses)?.items?.length >= 1 && data(hiClasses).items.every((c) => c.status === 'CANCELLED' || c.endTime < nowIso()),
    brief(hiClasses).slice(0, 400),
  )
  S.seedFutureClass = data(upClasses)?.items?.find((c) => c.status === 'OPEN') || data(upClasses)?.items?.[0] || null

  // 预约
  r = await S.admin.get('/api/admin/bookings?page=1&pageSize=10')
  p = data(r)
  check('GET /api/admin/bookings 分页结构正确且非空', ok(r) && isPage(p) && p.items.length > 0, brief(r))
  check('BookingVO 字段完整（bookingNo/type/memberName/itemName/coachName/startTime/status）', Array.isArray(p?.items) && p.items.every((b) => b.id != null && b.bookingNo && ['CLASS', 'COACH'].includes(b.type) && b.memberId != null && b.memberName && b.memberNo && b.memberPhone && b.itemName && b.coachId != null && b.coachName && b.startTime && b.endTime && b.status && b.createdAt), JSON.stringify(p?.items?.[0]))
  check('团课预约字段完整（category/venueId/venueName 有值）', Array.isArray(p?.items) && p.items.filter((b) => b.type === 'CLASS').every((b) => b.category && b.venueId != null && b.venueName), JSON.stringify(p?.items?.find((b) => b.type === 'CLASS')))
  check('私教预约 itemName 含“私教”且有 coachName', Array.isArray(p?.items) && p.items.filter((b) => b.type === 'COACH').every((b) => /私教/.test(b.itemName || '') && b.coachName), JSON.stringify(p?.items?.find((b) => b.type === 'COACH')))
  const coachBk = await S.admin.get('/api/admin/bookings?type=COACH&scope=upcoming&pageSize=100')
  check('预约 type=COACH&scope=upcoming 筛选正确（均为 COACH、CONFIRMED、未来）', ok(coachBk) && data(coachBk)?.items?.every((b) => b.type === 'COACH' && b.status === 'CONFIRMED' && b.startTime > nowIso()), brief(coachBk).slice(0, 400))
  const classBk = await S.admin.get('/api/admin/bookings?type=CLASS&scope=history&pageSize=100')
  check('预约 type=CLASS&scope=history 筛选正确（均为 CLASS 且非未来 CONFIRMED）', ok(classBk) && data(classBk)?.items?.every((b) => b.type === 'CLASS' && !(b.status === 'CONFIRMED' && b.startTime > nowIso())), brief(classBk).slice(0, 400))

  // 场地
  r = await S.admin.get('/api/admin/venues?page=1&pageSize=10')
  p = data(r)
  check('GET /api/admin/venues 分页结构正确且非空（≥6 个种子场地）', ok(r) && isPage(p) && p.items.length > 0 && p.total >= 1, brief(r))
  check('VenueVO 字段完整（type/location/capacity/status/openTime/closeTime/upcomingClasses/equipmentCount）', Array.isArray(p?.items) && p.items.every((v) => v.id != null && v.name && v.type && v.location && typeof v.capacity === 'number' && v.status && v.openTime && v.closeTime && typeof v.upcomingClasses === 'number' && typeof v.equipmentCount === 'number'), JSON.stringify(p?.items?.[0]))
  const vOpts = await S.admin.get('/api/admin/venues/options')
  check('GET /api/admin/venues/options 返回数组且字段完整', ok(vOpts) && Array.isArray(data(vOpts)) && data(vOpts).length >= 1 && data(vOpts).every((x) => x.id != null && x.name && x.type && x.status), brief(vOpts).slice(0, 200))
  S.activeVenues = (await S.admin.get('/api/admin/venues?status=ACTIVE&pageSize=100')).json?.data?.items || []
  const maintVenues = await S.admin.get('/api/admin/venues?status=MAINTENANCE&pageSize=100')
  S.nonActiveVenue = (maintVenues.json?.data?.items || [])[0] || null

  // 器械
  r = await S.admin.get('/api/admin/equipment?page=1&pageSize=10')
  p = data(r)
  check('GET /api/admin/equipment 分页结构正确且非空', ok(r) && isPage(p) && p.items.length > 0, brief(r))
  check('EquipmentVO 字段完整（equipmentNo/name/category/venueName/brand/status/usageCount）', Array.isArray(p?.items) && p.items.every((e) => e.id != null && e.equipmentNo && e.name && e.category && e.venueId != null && e.venueName && typeof e.quantity === 'number' && e.status && typeof e.usageCount === 'number'), JSON.stringify(p?.items?.[0]))
  const normalEq = await S.admin.get('/api/admin/equipment?status=NORMAL&pageSize=100')
  check('器械 status=NORMAL 筛选结果全部正常', ok(normalEq) && data(normalEq)?.items?.length >= 1 && data(normalEq).items.every((e) => e.status === 'NORMAL'), brief(normalEq).slice(0, 400))
  S.normalEquipment = data(normalEq)?.items || []
  const maintEq = await S.admin.get('/api/admin/equipment?status=MAINTENANCE&pageSize=100')
  S.maintenanceEquipment = (maintEq.json?.data?.items || [])[0] || null
  S.equipmentAllNormal = S.normalEquipment

  // 打卡
  r = await S.admin.get('/api/admin/checkins?page=1&pageSize=10')
  p = data(r)
  check('GET /api/admin/checkins 分页结构正确且非空', ok(r) && isPage(p) && p.items.length > 0, brief(r))
  check('CheckinVO 字段完整（memberName/venueName/checkinTime/durationMinutes/calories/equipment 数组）', Array.isArray(p?.items) && p.items.every((x) => x.id != null && x.memberId != null && x.memberName && x.memberNo && x.venueId != null && x.venueName && x.checkinTime && typeof x.durationMinutes === 'number' && typeof x.calories === 'number' && x.intensity && Array.isArray(x.equipment)), JSON.stringify(p?.items?.[0]))
  check('打卡列表按 checkinTime 倒序', Array.isArray(p?.items) && p.items.every((x, i) => i === 0 || String(p.items[i - 1].checkinTime) >= String(x.checkinTime)), JSON.stringify(p?.items?.slice(0, 3).map((x) => x.checkinTime)))
  const ciM = await S.admin.get(`/api/admin/checkins${q({ keyword: 'M1001', pageSize: 100 })}`)
  check('打卡 keyword=M1001 检索命中且全为 M1001', ok(ciM) && data(ciM)?.items?.length >= 1 && data(ciM).items.every((x) => x.memberNo === 'M1001' || x.memberName === S.m1001Name), brief(ciM).slice(0, 400))
  const ciSummary = await S.admin.get('/api/admin/checkins/summary')
  const cis = data(ciSummary)
  check('GET /api/admin/checkins/summary 字段齐全且 today<=week、today<=month', ok(ciSummary) && cis && ['todayCount', 'weekCount', 'monthCount', 'avgDuration', 'uniqueMembers'].every((k) => typeof cis[k] === 'number' && cis[k] >= 0) && cis.todayCount <= cis.weekCount && cis.todayCount <= cis.monthCount && cis.todayCount >= 1, brief(ciSummary))
  S.checkinSummaryBefore = cis

  // 收支
  const fsR = await S.admin.get('/api/admin/finance/summary')
  const fs = data(fsR)
  check('GET /api/admin/finance/summary 字段齐全（month/income/expense/profit/incomeCount/expenseCount）', ok(fsR) && fs && /^\d{4}-\d{2}$/.test(fs.month || '') && ['income', 'expense', 'profit', 'incomeCount', 'expenseCount'].every((k) => typeof fs[k] === 'number') && Array.isArray(fs.revenueTrend) && fs.revenueTrend.length === 6 && Array.isArray(fs.categoryBreakdown), brief(fsR))
  check('finance summary 恒等式 profit = income - expense', Boolean(fs) && Math.abs(fs.profit - (fs.income - fs.expense)) < 0.01, `profit=${fs?.profit} income=${fs?.income} expense=${fs?.expense}`)
  check(
    'finance categoryBreakdown 合计 = 当月支出',
    Boolean(fs) && Math.abs((fs.categoryBreakdown || []).reduce((s, x) => s + (Number(x.amount) || 0), 0) - fs.expense) < 0.05,
    `breakdown=${JSON.stringify(fs?.categoryBreakdown)} expense=${fs?.expense}`,
  )
  const exR = await S.admin.get('/api/admin/finance/expenses?page=1&pageSize=10')
  const ex = data(exR)
  check('GET /api/admin/finance/expenses 分页结构正确且非空', ok(exR) && isPage(ex) && ex.items.length > 0, brief(exR).slice(0, 300))
  check('ExpenseVO 字段完整（category/amount/expenseDate/description/createdBy）', Array.isArray(ex?.items) && ex.items.every((x) => x.id != null && x.category && typeof x.amount === 'number' && x.expenseDate && x.description && x.createdBy && x.createdAt), JSON.stringify(ex?.items?.[0]))
  S.financeBefore = fs
  S.expenseCountBefore = ex?.total ?? 0
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 4 · 账号状态与登录限制
// ═══════════════════════════════════════════════════════════════════════════
async function phase2AuthRestrictions() {
  setGroup('4. 账号状态与登录限制（冻结会员 / 停用教练 / 手机号登录）')

  if (S.frozenMembers?.length) {
    const fm = S.frozenMembers[0]
    const probe = new Client('frozen-member-probe')
    const r = await probe.post('/api/auth/login', { role: 'MEMBER', account: fm.memberNo, password: '123456' })
    check(`冻结会员 ${fm.memberNo} 无法登录（中文提示含“冻结”）`, err(r, [400, 401, 403], /冻结/) && !ok(r), brief(r))
  } else {
    soft('种子数据存在 FROZEN 会员（用于冻结账号登录校验）', false, '未找到 FROZEN 会员')
  }

  if (S.inactiveCoaches?.length) {
    const ic = S.inactiveCoaches[0]
    const probe = new Client('inactive-coach-probe')
    const r = await probe.post('/api/auth/login', { role: 'COACH', account: ic.username, password: '123456' })
    check(`停用教练 ${ic.username} 无法登录（中文提示含“停用”）`, err(r, [400, 401, 403], /停用/) && !ok(r), brief(r))
  } else {
    soft('种子数据存在 INACTIVE 教练（用于停用账号登录校验）', false, '未找到 INACTIVE 教练')
  }

  if (S.m1001Member?.phone) {
    const phoneClient = new Client('member:M1001-by-phone')
    const r = await phoneClient.post('/api/auth/login', { role: 'MEMBER', account: S.m1001Member.phone, password: '123456' })
    check('会员支持手机号登录（M1001 手机号 → memberNo=M1001）', ok(r) && data(r)?.role === 'MEMBER' && data(r)?.memberNo === 'M1001' && data(r)?.name === S.m1001Name, brief(r))
    const lo = await phoneClient.post('/api/auth/logout')
    check('手机号登录的会员会话可正常退出', ok(lo), brief(lo))
  } else {
    soft('M1001 手机号可用于登录校验', false, '未取到 M1001 手机号')
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 5 · 管理员：会员 CRUD
// ═══════════════════════════════════════════════════════════════════════════
async function phase3MemberCrud() {
  setGroup('5. 管理员 · 会员 CRUD（新增/编辑/冻结解冻/重置密码/删除空记录）')
  const nameA = `QA测试会员甲-${RUN}`
  const nameB = `QA测试会员乙-${RUN}`
  const nameC = `QA临时会员-${RUN}`
  const phoneA = memberPhone(1)
  const phoneB = memberPhone(2)
  const phoneC = memberPhone(3)
  const baseA = {
    name: nameA, gender: '男', age: 28, heightCm: 175, weightKg: 70, phone: phoneA,
    email: `qa_${RUN}_a@example.com`, emergencyContact: 'QA 联系人 13800000000', notes: `QA 自动化测试会员 ${RUN}`,
  }

  // ── 新增 A ──
  const rA = await S.admin.post('/api/admin/members', baseA)
  const A = data(rA)
  check(
    '新增会员 A 成功（自动 memberNo、默认密码 123456、ACTIVE、totalCheckins=0）',
    ok(rA) && A && A.id != null && /^M\d{4}$/.test(A.memberNo || '') && A.name === nameA && A.phone === phoneA && A.status === 'ACTIVE' && A.totalCheckins === 0 && A.activeCardName == null && A.createdAt,
    brief(rA),
  )
  if (!ok(rA) || !A) throw new Error('新增 QA 会员 A 失败，会员 CRUD 阶段中止')
  S.memberA = A

  const listA = await S.admin.get(`/api/admin/members${q({ keyword: nameA })}`)
  check('会员列表 keyword=姓名 检索命中新增会员 A', ok(listA) && data(listA)?.items?.some((m) => m.id === A.id && m.memberNo === A.memberNo), brief(listA).slice(0, 300))
  const listByNo = await S.admin.get(`/api/admin/members${q({ keyword: A.memberNo })}`)
  check('会员列表 keyword=会员号 检索命中 A', ok(listByNo) && data(listByNo)?.items?.some((m) => m.id === A.id), brief(listByNo).slice(0, 300))

  // ── 详情 ──
  const detA = await S.admin.get(`/api/admin/members/${A.id}`)
  const dA = data(detA)
  check('GET /api/admin/members/{id} 返回 {member, cards, checkins, bookings}', ok(detA) && dA?.member?.id === A.id && Array.isArray(dA.cards) && Array.isArray(dA.checkins) && Array.isArray(dA.bookings), brief(detA).slice(0, 300))
  check('新会员 A 详情初始无卡/无打卡/无预约', dA?.cards?.length === 0 && dA?.checkins?.length === 0 && dA?.bookings?.length === 0, JSON.stringify({ cards: dA?.cards?.length, checkins: dA?.checkins?.length, bookings: dA?.bookings?.length }))
  const notFound = await S.admin.get('/api/admin/members/99999999')
  check('GET 不存在的会员 → 404 + 中文提示', err(notFound, 404), brief(notFound))

  // ── 编辑 A ──
  const updA = { ...baseA, age: 29, weightKg: 71.5, email: `qa_${RUN}_a2@example.com`, notes: `QA 自动化测试会员 ${RUN}（已编辑）`, emergencyContact: 'QA 紧急联系人 13900000000' }
  const putA = await S.admin.put(`/api/admin/members/${A.id}`, updA)
  const A2 = data(putA)
  check('编辑会员 A 成功（age/weightKg/email/notes 更新，memberNo/name 不变）', ok(putA) && A2?.age === 29 && A2?.weightKg === 71.5 && A2?.email === `qa_${RUN}_a2@example.com` && A2?.memberNo === A.memberNo && A2?.name === nameA, brief(putA))
  const detA2 = await S.admin.get(`/api/admin/members/${A.id}`)
  check('会员 A 编辑结果已持久化', data(detA2)?.member?.age === 29 && data(detA2)?.member?.weightKg === 71.5 && data(detA2)?.member?.email === `qa_${RUN}_a2@example.com`, brief(detA2).slice(0, 300))

  // ── 手机号唯一 & 必填校验 ──
  const dupPhone = await S.admin.post('/api/admin/members', { name: `QA重复手机-${RUN}`, gender: '男', age: 22, heightCm: 172, weightKg: 62, phone: phoneA })
  check('新增会员重复手机号被拒（400/409 + 中文提示）', err(dupPhone, [400, 409], /手机|电话|已存在|已被|唯一/) && !ok(dupPhone), brief(dupPhone))
  const missingName = await S.admin.post('/api/admin/members', { gender: '男', age: 22, heightCm: 172, weightKg: 62, phone: memberPhone(9) })
  check('新增会员缺少姓名 → 400 + 中文提示', err(missingName, 400, /姓名|名称|填写/), brief(missingName))

  // ── 冻结 / 解冻 ──
  const fz = await S.admin.patch(`/api/admin/members/${A.id}/status`, { status: 'FROZEN' })
  check('冻结会员 A → status=FROZEN', ok(fz) && data(fz)?.status === 'FROZEN', brief(fz))
  const frozenProbe = new Client('memberA-frozen-probe')
  const fl = await frozenProbe.post('/api/auth/login', { role: 'MEMBER', account: A.memberNo, password: '123456' })
  check('被冻结会员 A 无法登录（中文提示含“冻结”）', err(fl, [400, 401, 403], /冻结/) && !ok(fl), brief(fl))
  const frozenList = await S.admin.get(`/api/admin/members${q({ status: 'FROZEN', keyword: nameA })}`)
  check('冻结后会员 status=FROZEN 筛选命中 A', ok(frozenList) && data(frozenList)?.items?.some((m) => m.id === A.id && m.status === 'FROZEN'), brief(frozenList).slice(0, 300))
  const uz = await S.admin.patch(`/api/admin/members/${A.id}/status`, { status: 'ACTIVE' })
  check('解冻会员 A → status=ACTIVE', ok(uz) && data(uz)?.status === 'ACTIVE', brief(uz))
  const badStatus = await S.admin.patch(`/api/admin/members/${A.id}/status`, { status: 'NOT_A_STATUS' })
  soft('会员非法状态值被拒（400 + 中文提示）', err(badStatus, 400), brief(badStatus))

  // ── 重置密码 + A 登录 ──
  const rp = await S.admin.post(`/api/admin/members/${A.id}/reset-password`)
  check('重置会员 A 密码返回 {password:"123456"}', ok(rp) && data(rp)?.password === '123456', brief(rp))
  S.memberAClient = new Client('member:A')
  const aLogin = await S.memberAClient.post('/api/auth/login', { role: 'MEMBER', account: A.memberNo, password: '123456' })
  check('解冻后会员 A 用初始密码 123456 登录成功', ok(aLogin) && data(aLogin)?.role === 'MEMBER' && data(aLogin)?.memberNo === A.memberNo && data(aLogin)?.id === A.id, brief(aLogin))

  // ── 新增 B（用于双会员冲突/并发测试） ──
  const baseB = { name: nameB, gender: '女', age: 26, heightCm: 163, weightKg: 52, phone: phoneB, email: `qa_${RUN}_b@example.com`, emergencyContact: 'QA 联系人乙 13800000001', notes: `QA 自动化测试会员 B ${RUN}` }
  const rB = await S.admin.post('/api/admin/members', baseB)
  const B = data(rB)
  check('新增会员 B 成功（ACTIVE、memberNo 递增且不同于 A）', ok(rB) && B?.id != null && /^M\d{4}$/.test(B?.memberNo || '') && B.memberNo !== A.memberNo && B.status === 'ACTIVE' && B.name === nameB, brief(rB))
  if (!ok(rB) || !B) throw new Error('新增 QA 会员 B 失败，双会员相关测试中止')
  S.memberB = B
  S.memberBClient = new Client('member:B')
  const bLogin = await S.memberBClient.post('/api/auth/login', { role: 'MEMBER', account: B.memberNo, password: '123456' })
  check('会员 B 默认密码 123456 登录成功', ok(bLogin) && data(bLogin)?.role === 'MEMBER' && data(bLogin)?.memberNo === B.memberNo, brief(bLogin))

  // ── 删除无业务记录的临时会员 C ──
  const rC = await S.admin.post('/api/admin/members', { name: nameC, gender: '女', age: 22, heightCm: 160, weightKg: 50, phone: phoneC })
  const C = data(rC)
  check('新增临时会员 C 成功', ok(rC) && C?.id != null, brief(rC))
  if (ok(rC) && C) {
    const delC = await S.admin.delete(`/api/admin/members/${C.id}`)
    check('删除无业务记录的会员 C 成功（data=null）', ok(delC) && data(delC) === null, brief(delC))
    const getC = await S.admin.get(`/api/admin/members/${C.id}`)
    check('删除后 GET 会员 C → 404 + 中文提示', err(getC, 404), brief(getC))
    const listC = await S.admin.get(`/api/admin/members${q({ keyword: nameC })}`)
    check('删除后会员列表检索不到 C', ok(listC) && data(listC)?.total === 0, brief(listC).slice(0, 300))
  }

  // ── options ──
  const opts = await S.admin.get(`/api/admin/members/options${q({ keyword: 'QA测试会员' })}`)
  check('members/options?keyword=QA测试会员 命中本次 A/B（≤50）', ok(opts) && Array.isArray(data(opts)) && data(opts).some((x) => x.id === A.id) && data(opts).some((x) => x.id === B.id) && data(opts).length <= 50, brief(opts).slice(0, 400))
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 6 · 管理员：教练 CRUD
// ═══════════════════════════════════════════════════════════════════════════
async function phase4CoachCrud() {
  setGroup('6. 管理员 · 教练 CRUD（新增/编辑/停用/重置密码/删除）')
  const name1 = `QA测试教练甲-${RUN}`
  const name2 = `QA测试教练乙-${RUN}`
  const name3 = `QA临时教练-${RUN}`
  const base1 = {
    name: name1, gender: '女', phone: coachPhone(1), email: `qa_${RUN}_c1@example.com`, username: `${RUN}c1`, password: '123456',
    specialty: '功能性训练', title: 'QA 自动化测试教练', yearsExperience: 4, hourlyRate: 200, hireDate: TODAY, bio: `QA 自动化测试教练 ${RUN}`,
  }
  const r1 = await S.admin.post('/api/admin/coaches', base1)
  const C1 = data(r1)
  check(
    '新增教练 C1 成功（自动 coachNo、status=ACTIVE、studentCount=0、upcomingSessions=0）',
    ok(r1) && C1?.id != null && /^C\d+$/.test(C1?.coachNo || '') && C1.username === base1.username && C1.name === name1 && C1.status === 'ACTIVE' && C1.studentCount === 0 && C1.upcomingSessions === 0 && C1.hourlyRate === 200 && C1.yearsExperience === 4,
    brief(r1),
  )
  if (!ok(r1) || !C1) throw new Error('新增 QA 教练 C1 失败，教练/排课阶段中止')
  S.coachC1Row = C1

  const r2 = await S.admin.post('/api/admin/coaches', { ...base1, name: name2, gender: '男', phone: coachPhone(2), email: `qa_${RUN}_c2@example.com`, username: `${RUN}c2`, specialty: '普拉提 / 体态修复', title: 'QA 测试私教', yearsExperience: 5, hourlyRate: 260, bio: `QA 自动化测试教练乙 ${RUN}` })
  const C2 = data(r2)
  check('新增教练 C2 成功（coachNo 递增且不同于 C1）', ok(r2) && C2?.id != null && /^C\d+$/.test(C2?.coachNo || '') && C2.coachNo !== C1.coachNo && C2.status === 'ACTIVE' && C2.name === name2, brief(r2))
  if (!ok(r2) || !C2) throw new Error('新增 QA 教练 C2 失败，教练/排课阶段中止')
  S.coachC2Row = C2

  const r3 = await S.admin.post('/api/admin/coaches', { ...base1, name: name3, gender: '男', phone: coachPhone(3), email: `qa_${RUN}_c3@example.com`, username: `${RUN}c3`, specialty: '瑜伽 / 冥想', title: 'QA 临时教练', yearsExperience: 2, hourlyRate: 150, bio: `QA 临时教练 ${RUN}` })
  const C3 = data(r3)
  check('新增临时教练 C3 成功', ok(r3) && C3?.id != null, brief(r3))

  const ckw = await S.admin.get(`/api/admin/coaches${q({ keyword: name1 })}`)
  check('教练列表 keyword=姓名 检索命中 C1', ok(ckw) && data(ckw)?.items?.some((c) => c.id === C1.id && c.username === base1.username), brief(ckw).slice(0, 300))

  // ── 编辑 C1 ──
  const put1Body = {
    name: name1, gender: '女', phone: coachPhone(1), email: `qa_${RUN}_c1@example.com`, specialty: '功能性训练',
    title: 'QA 高级测试教练', yearsExperience: 4, hourlyRate: 220, hireDate: TODAY, bio: `QA 自动化测试教练（已编辑）${RUN}`, status: 'ACTIVE',
  }
  const put1 = await S.admin.put(`/api/admin/coaches/${C1.id}`, put1Body)
  const C1u = data(put1)
  check('编辑教练 C1 成功（title/hourlyRate/bio 更新，username/coachNo 不变）', ok(put1) && C1u?.title === 'QA 高级测试教练' && C1u?.hourlyRate === 220 && C1u?.bio === put1Body.bio && C1u?.username === C1.username && C1u?.coachNo === C1.coachNo, brief(put1))
  S.coachC1Row = C1u || C1

  // ── 停用 / 恢复 / 重置密码 / 删除空教练 C3 ──
  if (ok(r3) && C3) {
    const off = await S.admin.patch(`/api/admin/coaches/${C3.id}/status`, { status: 'INACTIVE' })
    check('停用教练 C3 → status=INACTIVE', ok(off) && data(off)?.status === 'INACTIVE', brief(off))
    const probe = new Client('coachC3-probe')
    const cl = await probe.post('/api/auth/login', { role: 'COACH', account: base1.username.replace(/c1$/, 'c3'), password: '123456' })
    check('停用教练 C3 无法登录（中文提示含“停用”）', err(cl, [400, 401, 403], /停用/) && !ok(cl), brief(cl))
    const on = await S.admin.patch(`/api/admin/coaches/${C3.id}/status`, { status: 'ACTIVE' })
    check('恢复教练 C3 为 ACTIVE', ok(on) && data(on)?.status === 'ACTIVE', brief(on))
    const rp3 = await S.admin.post(`/api/admin/coaches/${C3.id}/reset-password`)
    check('重置教练 C3 密码返回 {password:"123456"}', ok(rp3) && data(rp3)?.password === '123456', brief(rp3))
    const probe2 = new Client('coachC3-login')
    const cl2 = await probe2.post('/api/auth/login', { role: 'COACH', account: `${RUN}c3`, password: '123456' })
    check('恢复后教练 C3 可正常登录', ok(cl2) && data(cl2)?.role === 'COACH' && data(cl2)?.coachNo === C3.coachNo, brief(cl2))
    const del3 = await S.admin.delete(`/api/admin/coaches/${C3.id}`)
    check('删除无业务记录的教练 C3 成功（data=null）', ok(del3) && data(del3) === null, brief(del3))
    const ckw3 = await S.admin.get(`/api/admin/coaches${q({ keyword: name3 })}`)
    check('删除后教练列表检索不到 C3', ok(ckw3) && data(ckw3)?.total === 0, brief(ckw3).slice(0, 300))
  }

  // ── 唯一性 ──
  const dupUser = await S.admin.post('/api/admin/coaches', { ...base1, name: `QA重复账号-${RUN}`, phone: coachPhone(8), email: `qa_${RUN}_dup@example.com` })
  check('新增教练重复 username 被拒（400/409 + 中文提示）', err(dupUser, [400, 409], /用户名|账号|已存在|已被|唯一/) && !ok(dupUser), brief(dupUser))
  const missName = await S.admin.post('/api/admin/coaches', { ...base1, name: '', phone: coachPhone(9), username: `${RUN}cx` })
  check('新增教练缺少姓名 → 400 + 中文提示', err(missName, 400, /姓名|名称|填写/), brief(missName))

  // ── C1 / C2 登录（用于后续排课与可约时段） ──
  S.coachC1 = new Client('coach:C1')
  const l1 = await S.coachC1.post('/api/auth/login', { role: 'COACH', account: base1.username, password: '123456' })
  check('新建教练 C1 可登录（角色 COACH、coachNo 与创建一致）', ok(l1) && data(l1)?.role === 'COACH' && data(l1)?.coachNo === C1.coachNo && data(l1)?.name === name1, brief(l1))
  S.coachC2 = new Client('coach:C2')
  const l2 = await S.coachC2.post('/api/auth/login', { role: 'COACH', account: `${RUN}c2`, password: '123456' })
  check('新建教练 C2 可登录（角色 COACH、coachNo 与创建一致）', ok(l2) && data(l2)?.role === 'COACH' && data(l2)?.coachNo === C2.coachNo, brief(l2))
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 7 · 管理员：套餐 / 场地 / 器械 / 收支 CRUD
// ═══════════════════════════════════════════════════════════════════════════
async function phase5PlansVenuesEquipmentFinance() {
  // ─────────────── 套餐 ───────────────
  setGroup('7. 管理员 · 套餐 CRUD 与参数校验')
  const planQ = {
    name: `QA临时套餐-${RUN}`, cardType: 'SESSION', price: 88, durationDays: 15, totalSessions: 5,
    description: 'QA 临时套餐（测试后删除）', benefits: ['QA 权益一', 'QA 权益二'], color: '#163E34', tag: 'QA', recommended: false, status: 'ACTIVE', sortOrder: 990,
  }
  const qr = await S.admin.post('/api/admin/card-plans', planQ)
  const Q = data(qr)
  check(
    '新增临时套餐 Q 成功（SESSION、price=88、totalSessions=5、benefits 数组、issuedCount=0）',
    ok(qr) && Q?.id != null && Q.name === planQ.name && Q.cardType === 'SESSION' && Q.price === 88 && Q.durationDays === 15 && Q.totalSessions === 5 && Array.isArray(Q.benefits) && Q.benefits.length === 2 && Q.issuedCount === 0 && Q.recommended === false && Q.status === 'ACTIVE',
    brief(qr),
  )
  if (ok(qr) && Q) {
    const qput = await S.admin.put(`/api/admin/card-plans/${Q.id}`, { ...planQ, name: `QA临时套餐-已编辑-${RUN}`, price: 88.5, totalSessions: 6, description: 'QA 临时套餐（已编辑）', benefits: ['权益A', '权益B', '权益C'] })
    const Qu = data(qput)
    check('编辑套餐 Q 成功（name/price/totalSessions/benefits 更新）', ok(qput) && Qu?.name === `QA临时套餐-已编辑-${RUN}` && Qu?.price === 88.5 && Qu?.totalSessions === 6 && Array.isArray(Qu?.benefits) && Qu.benefits.length === 3, brief(qput))
    const qdel = await S.admin.delete(`/api/admin/card-plans/${Q.id}`)
    check('删除未售出的套餐 Q 成功（data=null）', ok(qdel) && data(qdel) === null, brief(qdel))
    const afterDel = await S.admin.get('/api/admin/card-plans')
    check('删除后 card-plans 不再包含套餐 Q', ok(afterDel) && !(data(afterDel) || []).some((x) => x.id === Q.id), brief(afterDel).slice(0, 300))
  }
  const badDuration = await S.admin.post('/api/admin/card-plans', { name: `QA非法期限卡-${RUN}`, cardType: 'DURATION', price: 100, durationDays: 0 })
  check('DURATION 卡 durationDays<=0 被拒（400 + 中文）', err(badDuration, 400), brief(badDuration))
  const badSession = await S.admin.post('/api/admin/card-plans', { name: `QA非法次卡-${RUN}`, cardType: 'SESSION', price: 100, durationDays: 30, totalSessions: 0 })
  check('SESSION 卡 totalSessions<=0 被拒（400 + 中文）', err(badSession, 400), brief(badSession))
  const badPrice = await S.admin.post('/api/admin/card-plans', { name: `QA非法价格-${RUN}`, cardType: 'DURATION', price: -1, durationDays: 30 })
  check('套餐价格为负被拒（400 + 中文）', err(badPrice, 400), brief(badPrice))

  // 可复用 QA 支付套餐（有历史售出，保留不删；每轮复用以减少脏数据）
  const allPlans = data(await S.admin.get('/api/admin/card-plans')) || []
  let P = allPlans.find((x) => x.name === 'QA自动化测试次卡')
  if (!P) {
    const pr = await S.admin.post('/api/admin/card-plans', {
      name: 'QA自动化测试次卡', cardType: 'SESSION', price: 99, durationDays: 30, totalSessions: 3,
      description: 'QA 自动化验收专用测试套餐（请勿用于演示）', benefits: ['QA 测试权益一', 'QA 测试权益二', 'QA 测试权益三'],
      color: '#163E34', tag: 'QA', recommended: false, status: 'ACTIVE', sortOrder: 998,
    })
    P = data(pr)
    check('准备 QA 测试次卡套餐 P（SESSION、¥99、3 次、30 天、ACTIVE）', ok(pr) && P?.id != null && P.cardType === 'SESSION' && P.totalSessions === 3 && P.durationDays === 30 && P.price === 99 && P.status === 'ACTIVE', brief(pr))
  } else if (P.status !== 'ACTIVE' || P.cardType !== 'SESSION' || !(P.totalSessions > 0) || !(P.durationDays > 0)) {
    const pr = await S.admin.put(`/api/admin/card-plans/${P.id}`, { ...P, status: 'ACTIVE', cardType: 'SESSION', totalSessions: 3, durationDays: 30 })
    P = data(pr) || P
    check('复用并重新启用 QA 测试次卡套餐 P', ok(pr) && P?.status === 'ACTIVE', brief(pr))
  } else {
    note(`复用已存在的 QA 测试次卡套餐 P（id=${P.id}，历史 issuedCount=${P.issuedCount}）`)
  }
  if (!P?.id) throw new Error('无法准备 QA 测试套餐，缴费/开卡阶段无法进行')
  S.qaPlan = P

  // ─────────────── 场地 ───────────────
  setGroup('8. 管理员 · 场地/器械 CRUD（含引用与排期校验）')
  const v1Body = { name: `QA团课教室-${RUN}`, type: '团课教室', location: 'QA 测试区 3F', capacity: 20, status: 'ACTIVE', openTime: '06:00', closeTime: '23:00', description: `QA 自动化测试场地 ${RUN}` }
  const vr1 = await S.admin.post('/api/admin/venues', v1Body)
  const V1 = data(vr1)
  check('新增场地 V1 成功（VenueVO、upcomingClasses=0、equipmentCount=0）', ok(vr1) && V1?.id != null && V1.name === v1Body.name && V1.type === '团课教室' && V1.capacity === 20 && V1.status === 'ACTIVE' && V1.upcomingClasses === 0 && V1.equipmentCount === 0 && V1.openTime && V1.closeTime, brief(vr1))
  if (!ok(vr1) || !V1) throw new Error('新增 QA 场地 V1 失败，排课阶段中止')
  const vr2 = await S.admin.post('/api/admin/venues', { ...v1Body, name: `QA私教区-${RUN}`, type: '私教区', location: 'QA 测试区 4F', capacity: 6, description: `QA 自动化测试私教区 ${RUN}` })
  const V2 = data(vr2)
  check('新增场地 V2 成功（私教区、容量 6）', ok(vr2) && V2?.id != null && V2.name === `QA私教区-${RUN}` && V2.type === '私教区' && V2.capacity === 6 && V2.status === 'ACTIVE', brief(vr2))
  if (!ok(vr2) || !V2) throw new Error('新增 QA 场地 V2 失败，排课阶段中止')
  S.venueV1 = V1
  S.venueV2 = V2

  const vput = await S.admin.put(`/api/admin/venues/${V1.id}`, { ...v1Body, capacity: 22, description: `QA 自动化测试场地（已编辑）${RUN}` })
  check('编辑场地 V1 成功（capacity 20→22、description 更新）', ok(vput) && data(vput)?.capacity === 22 && data(vput)?.description === `QA 自动化测试场地（已编辑）${RUN}`, brief(vput))
  const vkw = await S.admin.get(`/api/admin/venues${q({ keyword: `QA团课教室-${RUN}` })}`)
  check('场地列表 keyword 检索命中 V1', ok(vkw) && data(vkw)?.items?.some((v) => v.id === V1.id), brief(vkw).slice(0, 300))
  const vopts = await S.admin.get('/api/admin/venues/options')
  check('venues/options 包含新建的 V1/V2', ok(vopts) && Array.isArray(data(vopts)) && data(vopts).some((v) => v.id === V1.id) && data(vopts).some((v) => v.id === V2.id), brief(vopts).slice(0, 200))

  // 可复用 QA 器械区 V3 + 两件“已使用器械”（供 M1001 打卡关联、并验证有使用记录不可删除）
  let V3 = (data(await S.admin.get(`/api/admin/venues${q({ keyword: 'QA自动化器械区', pageSize: 100 })}`))?.items || []).find((v) => v.name === 'QA自动化器械区')
  if (!V3) {
    const v3r = await S.admin.post('/api/admin/venues', { name: 'QA自动化器械区', type: '力量区', location: 'QA 测试区 B1', capacity: 15, status: 'ACTIVE', openTime: '06:00', closeTime: '23:00', description: 'QA 自动化验收专用器械区（请勿用于演示）' })
    V3 = data(v3r)
    check('准备 QA 自动化器械区 V3', ok(v3r) && V3?.id != null && V3.status === 'ACTIVE', brief(v3r))
  } else {
    if (V3.status !== 'ACTIVE') {
      const fix = await S.admin.put(`/api/admin/venues/${V3.id}`, { ...V3, status: 'ACTIVE' })
      V3 = data(fix) || V3
    }
    note(`复用已存在的 QA 自动化器械区 V3（id=${V3.id}）`)
  }
  if (!V3?.id) throw new Error('无法准备 QA 器械区 V3')
  S.equipVenue = V3

  const ensureUsedEquipment = async (name, category, brand) => {
    const existing = (data(await S.admin.get(`/api/admin/equipment${q({ keyword: name, pageSize: 100 })}`))?.items || []).find((e) => e.name === name && e.venueId === V3.id)
    if (existing) {
      if (existing.status !== 'NORMAL') {
        const fix = await S.admin.patch(`/api/admin/equipment/${existing.id}/status`, { status: 'NORMAL' })
        return data(fix) || existing
      }
      return existing
    }
    const rr = await S.admin.post('/api/admin/equipment', { name, category, venueId: V3.id, brand, quantity: 1, status: 'NORMAL', purchaseDate: TODAY, lastMaintenanceDate: TODAY, nextMaintenanceDate: dayDate(30), remark: 'QA 自动化验收专用（打卡关联，请勿删除）' })
    return data(rr)
  }
  const U1 = await ensureUsedEquipment('QA自动化已使用器械A', '有氧器械', 'QA')
  const U2 = await ensureUsedEquipment('QA自动化已使用器械B', '力量器械', 'QA')
  check('准备两件 QA 打卡关联器械（A/B，NORMAL，位于 V3）', Boolean(U1?.id && U2?.id && U1.id !== U2.id && U1.status === 'NORMAL' && U2.status === 'NORMAL' && U1.venueId === V3.id && U2.venueId === V3.id), JSON.stringify({ U1, U2 }).slice(0, 500))
  S.equipUsedA = U1
  S.equipUsedB = U2

  // ── 器械 E1 完整 CRUD ──
  const e1Body = { name: `QA可删除器械-${RUN}`, category: '有氧器械', venueId: V3.id, brand: 'QA', quantity: 1, status: 'NORMAL', purchaseDate: TODAY, lastMaintenanceDate: TODAY, nextMaintenanceDate: dayDate(30), remark: `QA 自动化测试器械 ${RUN}` }
  const er1 = await S.admin.post('/api/admin/equipment', e1Body)
  const E1 = data(er1)
  check('新增器械 E1 成功（自动 equipmentNo、venueName 正确、usageCount=0）', ok(er1) && E1?.id != null && /^EQ\d+$/i.test(E1?.equipmentNo || '') && E1.name === e1Body.name && E1.venueId === V3.id && E1.venueName === V3.name && E1.status === 'NORMAL' && E1.usageCount === 0 && E1.category === '有氧器械', brief(er1))
  if (ok(er1) && E1) {
    const eput = await S.admin.put(`/api/admin/equipment/${E1.id}`, { ...e1Body, name: `QA可删除器械-已编辑-${RUN}`, brand: 'QA Pro', quantity: 2 })
    check('编辑器械 E1 成功（name/brand/quantity 更新）', ok(eput) && data(eput)?.name === `QA可删除器械-已编辑-${RUN}` && data(eput)?.brand === 'QA Pro' && data(eput)?.quantity === 2, brief(eput))
    const mnt = await S.admin.patch(`/api/admin/equipment/${E1.id}/status`, { status: 'MAINTENANCE' })
    check('器械 E1 报修（PATCH status=MAINTENANCE）成功', ok(mnt) && data(mnt)?.status === 'MAINTENANCE', brief(mnt))
    const nor = await S.admin.patch(`/api/admin/equipment/${E1.id}/status`, { status: 'NORMAL' })
    check('器械 E1 恢复（PATCH status=NORMAL）成功', ok(nor) && data(nor)?.status === 'NORMAL', brief(nor))
    const ekw = await S.admin.get(`/api/admin/equipment${q({ keyword: `QA可删除器械-已编辑-${RUN}` })}`)
    check('器械列表 keyword 检索命中 E1', ok(ekw) && data(ekw)?.items?.some((e) => e.id === E1.id), brief(ekw).slice(0, 300))
    const ebyVenue = await S.admin.get(`/api/admin/equipment${q({ venueId: V3.id, category: '有氧器械', pageSize: 100 })}`)
    check('器械按 venueId+category 筛选命中 E1', ok(ebyVenue) && data(ebyVenue)?.items?.some((e) => e.id === E1.id) && data(ebyVenue)?.items?.every((e) => e.venueId === V3.id && e.category === '有氧器械'), brief(ebyVenue).slice(0, 300))
    const edel = await S.admin.delete(`/api/admin/equipment/${E1.id}`)
    check('删除无使用记录的器械 E1 成功（data=null）', ok(edel) && data(edel) === null, brief(edel))
    const eafter = await S.admin.get(`/api/admin/equipment${q({ keyword: `QA可删除器械-已编辑-${RUN}` })}`)
    check('删除后器械列表检索不到 E1', ok(eafter) && data(eafter)?.total === 0, brief(eafter).slice(0, 300))
  }

  // 场地被器械引用 / 被排期课程引用（排期引用在排课阶段再测）
  const v3del = await S.admin.delete(`/api/admin/venues/${V3.id}`)
  check('删除仍有器械引用的场地 V3 被拒（409 + 中文提示“器械/引用”）', conflict(v3del, /器械|引用|占用|关联/), brief(v3del))

  // ─────────────── 收支 ───────────────
  setGroup('9. 管理员 · 收支新增/删除与汇总一致性')
  const fsBefore = data(await S.admin.get('/api/admin/finance/summary'))
  const exListBefore = data(await S.admin.get(`/api/admin/finance/expenses${q({ month: THIS_MONTH, pageSize: 1 })}`))
  const expDesc = `QA自动化测试支出-${RUN}`
  const er = await S.admin.post('/api/admin/finance/expenses', { category: '其他', amount: 12.34, expenseDate: TODAY, description: expDesc })
  const E = data(er)
  check('新增支出成功（ExpenseVO：category/amount/expenseDate/description/createdBy=陈伟）',
    ok(er) && E?.id != null && E.category === '其他' && Number.isFinite(E.amount) && Math.abs(E.amount - 12.34) < 1e-9 &&
    E.expenseDate === TODAY && E.description === expDesc && E.createdBy === '陈伟' && E.createdAt, brief(er))
  const fsAfter = data(await S.admin.get('/api/admin/finance/summary'))
  check('新增支出后 monthExpense 增加 12.34、expenseCount 增加 1', Boolean(E && fsBefore && fsAfter) && Math.abs(fsAfter.expense - (fsBefore.expense + 12.34)) < 0.01 && fsAfter.expenseCount === fsBefore.expenseCount + 1, `before=${fsBefore?.expense} after=${fsAfter?.expense} count ${fsBefore?.expenseCount}→${fsAfter?.expenseCount}`)
  soft('新增支出后 profit 相应减少 12.34', Boolean(E && fsBefore && fsAfter) && Math.abs(fsAfter.profit - (fsBefore.profit - 12.34)) < 0.01, `before=${fsBefore?.profit} after=${fsAfter?.profit}`)
  const exSearch = await S.admin.get(`/api/admin/finance/expenses${q({ keyword: expDesc, month: THIS_MONTH })}`)
  check('支出列表 keyword+month 检索命中新支出', ok(exSearch) && data(exSearch)?.items?.some((x) => x.id === E?.id), brief(exSearch).slice(0, 300))
  if (E) {
    const edel = await S.admin.delete(`/api/admin/finance/expenses/${E.id}`)
    check('删除新增支出成功（data=null）', ok(edel) && data(edel) === null, brief(edel))
    const fsRestored = data(await S.admin.get('/api/admin/finance/summary'))
    check('删除支出后汇总恢复（monthExpense/expenseCount）', Boolean(fsBefore && fsRestored) && Math.abs(fsRestored.expense - fsBefore.expense) < 0.01 && fsRestored.expenseCount === fsBefore.expenseCount, `before=${fsBefore?.expense}/${fsBefore?.expenseCount} after=${fsRestored?.expense}/${fsRestored?.expenseCount}`)
    const exAfter = await S.admin.get(`/api/admin/finance/expenses${q({ keyword: expDesc })}`)
    check('删除后支出列表检索不到该支出', ok(exAfter) && data(exAfter)?.total === 0, brief(exAfter).slice(0, 300))
    const delAgain = await S.admin.delete(`/api/admin/finance/expenses/${E.id}`)
    soft('重复删除已删除支出被拒（400/404/409 + 中文）', err(delAgain, [400, 404, 409]), brief(delAgain))
  }
  const badFuture = await S.admin.post('/api/admin/finance/expenses', { category: '其他', amount: 10, expenseDate: dayDate(1), description: `QA未来日期支出-${RUN}` })
  check('支出日期晚于今天被拒（400 + 中文）', err(badFuture, 400), brief(badFuture))
  const badAmount = await S.admin.post('/api/admin/finance/expenses', { category: '其他', amount: 0, expenseDate: TODAY, description: `QA零金额支出-${RUN}` })
  check('支出金额 <=0 被拒（400 + 中文）', err(badAmount, 400), brief(badAmount))
  soft('支出非法分类被拒（400 + 中文）', err(await S.admin.post('/api/admin/finance/expenses', { category: '不存在的支出分类', amount: 1, expenseDate: TODAY, description: `QA非法分类-${RUN}` }), 400), 'invalid category accepted')
  note(`收支基线：month=${fsBefore?.month} income=${fsBefore?.income} expense=${fsBefore?.expense} profit=${fsBefore?.profit}`)
}

// ==== PHASES_PART2 ====

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 10-12 · 缴费 / 模拟支付 / 开卡 / 退款 / 待支付确认与取消
// ═══════════════════════════════════════════════════════════════════════════
async function phase6Payments() {
  const cA = S.memberAClient
  const cB = S.memberBClient
  const A = S.memberA
  const B = S.memberB
  const P = S.qaPlan
  const planTotal = P.totalSessions
  const todayNow = dateStr(new Date())

  setGroup('10. 会员 A · 下单 → 模拟支付 → 开卡 → 管理员可见 → 冻结/解冻 → 退款')
  if (!cA || !P) throw new Error('缺少会员 A 会话或 QA 套餐，缴费阶段无法继续')

  // ── 无有效会员卡资格校验 ──
  const cardList0 = await cA.get('/api/member/cards')
  check('会员 A 开卡前 /api/member/cards 为空数组', ok(cardList0) && Array.isArray(data(cardList0)) && data(cardList0).length === 0, brief(cardList0))
  const noCardCheckin = await cA.post('/api/member/checkins', { venueId: S.equipVenue.id, durationMinutes: 30, intensity: 'LOW' })
  check('无有效会员卡时打卡 → 400 + “请先开通或续费会员卡”', err(noCardCheckin, 400, /会员卡/) && !ok(noCardCheckin), brief(noCardCheckin))
  if (S.seedFutureClass) {
    const noCardBook = await cA.post(`/api/member/classes/${S.seedFutureClass.id}/book`)
    check('无有效会员卡时预约团课 → 400 + 中文提示含“会员卡”', err(noCardBook, 400, /会员卡/) && !ok(noCardBook), brief(noCardBook))
  } else {
    soft('无有效会员卡时预约团课被拒（无可用种子课程）', false, '未取到未来种子课程')
  }

  // ── 会员端套餐列表 ──
  const mp = await cA.get('/api/member/card-plans')
  check('会员 GET /api/member/card-plans：非空、全部 ACTIVE、包含 QA 测试次卡', ok(mp) && Array.isArray(data(mp)) && data(mp).length >= 1 && data(mp).every((x) => x.status === 'ACTIVE') && data(mp).some((x) => x.id === P.id), brief(mp).slice(0, 300))

  // ── O1：会员下单 ──
  const statsBefore1 = data(await S.admin.get('/api/admin/payments/stats'))
  S.payStatsInitial = statsBefore1
  const o1r = await cA.post('/api/member/payments', { planId: P.id })
  const O1 = data(o1r)
  check(
    '会员 A 创建订单 O1（PENDING、金额=套餐价、cardId/transactionNo/paidAt 为空）',
    ok(o1r) && O1?.id != null && O1.status === 'PENDING' && O1.amount === P.price && O1.memberId === A.id && O1.planId === P.id && O1.planName === P.name && O1.orderNo && O1.cardId == null && O1.transactionNo == null && O1.paidAt == null && O1.createdAt,
    brief(o1r),
  )
  if (!O1?.id) throw new Error('会员 A 创建订单 O1 失败，缴费阶段中止')
  soft('订单号以 PAY 开头（card_no 规则依赖）', /^PAY/.test(O1.orderNo), `orderNo=${O1.orderNo}`)
  const mPend1 = await cA.get('/api/member/payments?status=PENDING&pageSize=100')
  check('会员 A 待支付列表包含 O1', ok(mPend1) && data(mPend1)?.items?.some((x) => x.id === O1.id && x.status === 'PENDING'), brief(mPend1).slice(0, 300))

  // ── O1：模拟支付 ──
  const pay1 = await cA.post(`/api/member/payments/${O1.id}/pay`, { paymentMethod: 'WECHAT' })
  const Pay1 = data(pay1)
  check(
    '会员 A 模拟支付 O1 成功（PAID、SIM 流水号、paidAt、cardId、WECHAT、金额一致）',
    ok(pay1) && Pay1?.id === O1.id && Pay1.status === 'PAID' && /^SIM/.test(Pay1.transactionNo || '') && Pay1.paidAt && Pay1.cardId != null && Pay1.paymentMethod === 'WECHAT' && Pay1.amount === P.price,
    brief(pay1),
  )
  const cardsA1 = data(await cA.get('/api/member/cards')) || []
  const cardO1 = cardsA1.find((c) => c.sourceOrderNo === O1.orderNo) || cardsA1.find((c) => c.id === Pay1?.cardId)
  check(
    '支付后生成会员卡：ACTIVE、次数/金额/来源订单/有效期正确（start=今天，end=今天+durationDays）',
    Boolean(cardO1) &&
      cardO1.status === 'ACTIVE' && cardO1.memberId === A.id && cardO1.planId === P.id && cardO1.planName === P.name && cardO1.cardType === 'SESSION' &&
      cardO1.totalSessions === planTotal && cardO1.remainingSessions === planTotal && cardO1.usedSessions === 0 &&
      cardO1.paidAmount === P.price && cardO1.sourceOrderNo === O1.orderNo && cardO1.startDate === todayNow && cardO1.endDate === shiftDate(todayNow, P.durationDays) && cardO1.cardNo,
    JSON.stringify({ cardO1, expectedEnd: shiftDate(todayNow, P.durationDays), planTotal }),
  )
  if (cardO1 && /^PAY/.test(O1.orderNo)) {
    check('会员卡号规则：cardNo = "MC" + 去掉 PAY 前缀的订单号', cardO1.cardNo === `MC${O1.orderNo.slice(3)}`, `cardNo=${cardO1.cardNo} expected=MC${O1.orderNo.slice(3)}`)
  }

  // ── 管理员可见性 ──
  const adminPay1 = await S.admin.get(`/api/admin/payments${q({ keyword: O1.orderNo })}`)
  check(
    '管理员缴费列表可见 O1（PAID、会员/套餐/卡关联一致）',
    ok(adminPay1) && data(adminPay1)?.items?.some((x) => x.id === O1.id && x.status === 'PAID' && x.memberId === A.id && x.memberName === A.name && x.planName === P.name && x.cardId === Pay1?.cardId && x.amount === P.price && x.memberNo === A.memberNo),
    brief(adminPay1).slice(0, 500),
  )
  const adminCard1 = await S.admin.get(`/api/admin/member-cards${q({ keyword: cardO1?.cardNo || '___', pageSize: 100 })}`)
  check(
    '管理员已发卡列表可见新卡（卡号/会员/套餐/来源订单一致、ACTIVE）',
    ok(adminCard1) && data(adminCard1)?.items?.some((c) => c.id === cardO1?.id && c.memberId === A.id && c.memberName === A.name && c.memberNo === A.memberNo && c.planName === P.name && c.sourceOrderNo === O1.orderNo && c.status === 'ACTIVE'),
    brief(adminCard1).slice(0, 500),
  )
  const detAfterPay = data(await S.admin.get(`/api/admin/members/${A.id}`))
  check(
    '管理员会员详情：cards 含新卡，activeCardName=QA测试次卡、remainingSessions=套餐次数、cardExpireDate 正确',
    Boolean(detAfterPay?.member) && detAfterPay.cards?.some((c) => c.id === cardO1?.id) && detAfterPay.member.activeCardName === P.name && detAfterPay.member.remainingSessions === planTotal && detAfterPay.member.cardExpireDate === shiftDate(todayNow, P.durationDays),
    JSON.stringify({ activeCardName: detAfterPay?.member?.activeCardName, remainingSessions: detAfterPay?.member?.remainingSessions, cardExpireDate: detAfterPay?.member?.cardExpireDate, cards: detAfterPay?.cards?.map((c) => [c.id, c.status]) }),
  )

  // ── 重复支付幂等 ──
  const pay1Again = await cA.post(`/api/member/payments/${O1.id}/pay`, { paymentMethod: 'WECHAT' })
  const Pay1Again = data(pay1Again)
  const cardsAfterRepeatPay = data(await cA.get('/api/member/cards')) || []
  check(
    '重复调用模拟支付幂等（200、同一订单、同一 cardId、不重复开卡）',
    ok(pay1Again) && Pay1Again?.id === O1.id && Pay1Again?.status === 'PAID' && Pay1Again?.cardId === Pay1?.cardId && cardsAfterRepeatPay.filter((c) => c.sourceOrderNo === O1.orderNo).length === 1 && cardsAfterRepeatPay.length === 1,
    brief(pay1Again),
  )

  const statsAfter1 = data(await S.admin.get('/api/admin/payments/stats'))
  check(
    '支付后缴费统计：totalIncome/monthIncome 增加 O1 金额、paidCount +1',
    Boolean(statsBefore1 && statsAfter1) && statsAfter1.totalIncome >= statsBefore1.totalIncome + O1.amount - 0.01 && statsAfter1.monthIncome >= statsBefore1.monthIncome + O1.amount - 0.01 && statsAfter1.paidCount >= statsBefore1.paidCount + 1,
    JSON.stringify({ before: statsBefore1, after: statsAfter1 }),
  )

  // ── 冻结 / 解冻会员卡 → 资格联动 ──
  if (cardO1) {
    const fzCard = await S.admin.patch(`/api/admin/member-cards/${cardO1.id}/status`, { status: 'FROZEN' })
    check('管理员冻结会员卡（ACTIVE→FROZEN）成功', ok(fzCard) && data(fzCard)?.status === 'FROZEN', brief(fzCard))
    const cardsFrozen = data(await cA.get('/api/member/cards')) || []
    check('冻结后会员端卡片状态为 FROZEN', cardsFrozen.find((c) => c.id === cardO1.id)?.status === 'FROZEN', JSON.stringify(cardsFrozen.map((c) => [c.id, c.status])))
    const frzTry = await cA.post('/api/member/checkins', { venueId: S.equipVenue.id, durationMinutes: 30, intensity: 'LOW' })
    check('会员卡被冻结后打卡被拒（400 + 中文含“会员卡”）', err(frzTry, 400, /会员卡/) && !ok(frzTry), brief(frzTry))
    const uzCard = await S.admin.patch(`/api/admin/member-cards/${cardO1.id}/status`, { status: 'ACTIVE' })
    check('管理员解冻会员卡（FROZEN→ACTIVE）成功', ok(uzCard) && data(uzCard)?.status === 'ACTIVE', brief(uzCard))

    // ── 退款 O1 ──
    const ref1 = await S.admin.post(`/api/admin/payments/${O1.id}/refund`)
    const Ref1 = data(ref1)
    check('管理员退款 O1 成功（REFUNDED）', ok(ref1) && Ref1?.id === O1.id && Ref1?.status === 'REFUNDED', brief(ref1))
    const adminCardRefunded = (data(await S.admin.get(`/api/admin/member-cards${q({ keyword: cardO1.cardNo, pageSize: 100 })}`))?.items || []).find((c) => c.id === cardO1.id)
    check('退款后关联会员卡状态 = REFUNDED', adminCardRefunded?.status === 'REFUNDED', JSON.stringify(adminCardRefunded))
    const cardsRefunded = data(await cA.get('/api/member/cards')) || []
    check('会员端会员卡状态同步 REFUNDED', cardsRefunded.find((c) => c.id === cardO1.id)?.status === 'REFUNDED', JSON.stringify(cardsRefunded.map((c) => [c.id, c.status])))
    const refundedTry = await cA.post('/api/member/checkins', { venueId: S.equipVenue.id, durationMinutes: 30, intensity: 'LOW' })
    check('退款后无有效卡，会员打卡被拒（400 + 含“会员卡”）', err(refundedTry, 400, /会员卡/) && !ok(refundedTry), brief(refundedTry))
    const refAgain = await S.admin.post(`/api/admin/payments/${O1.id}/refund`)
    soft('重复退款被拒（400/409 + 中文）', err(refAgain, [400, 409]), brief(refAgain))
    const confirmRefunded = await S.admin.post(`/api/admin/payments/${O1.id}/confirm`, { paymentMethod: 'CASH' })
    soft('已退款订单不可再确认收款（400/409 + 中文）', err(confirmRefunded, [400, 409]), brief(confirmRefunded))
    const cancelRefunded = await S.admin.post(`/api/admin/payments/${O1.id}/cancel`)
    soft('已退款订单不可取消（400/409 + 中文）', err(cancelRefunded, [400, 409]), brief(cancelRefunded))
    const unfreezeRefunded = await S.admin.patch(`/api/admin/member-cards/${cardO1.id}/status`, { status: 'ACTIVE' })
    check('已退款会员卡不可解冻为生效（409 + 中文提示）', conflict(unfreezeRefunded, /退款|不可|失效|恢复|状态/), brief(unfreezeRefunded))
    const detAfterRefund = data(await S.admin.get(`/api/admin/members/${A.id}`))
    check('退款后会员 A 无有效卡（activeCardName=null）', Boolean(detAfterRefund?.member) && detAfterRefund.member.activeCardName == null, JSON.stringify({ activeCardName: detAfterRefund?.member?.activeCardName, cards: detAfterRefund?.cards?.map((c) => [c.id, c.status]) }))
  }

  // ═════════════ 管理员线下直接收款开卡（A） ═════════════
  setGroup('11. 管理员 · 线下收款直接开卡 / 待支付确认与取消 / 会员端取消（A、B）')
  const o2r = await S.admin.post('/api/admin/payments', { memberId: A.id, planId: P.id, paymentMethod: 'CASH', remark: `QA线下收款开卡-${RUN}` })
  const O2 = data(o2r)
  check(
    '管理员线下收款开卡 O2（立即 PAID、CASH、流水号/paidAt/cardId 齐全、金额=套餐价）',
    ok(o2r) && O2?.id != null && O2.status === 'PAID' && O2.paymentMethod === 'CASH' && O2.transactionNo && O2.paidAt && O2.cardId != null && O2.amount === P.price && O2.memberId === A.id && O2.planId === P.id && O2.remark === `QA线下收款开卡-${RUN}` && O2.memberName === A.name,
    brief(o2r),
  )
  let cardA2
  if (O2?.id) {
    const cardsA2 = data(await cA.get('/api/member/cards')) || []
    cardA2 = cardsA2.find((c) => c.id === O2.cardId) || cardsA2.find((c) => c.sourceOrderNo === O2.orderNo)
    check(
      '线下开卡生成 ACTIVE 次卡（剩余次数=套餐次数、来源订单=O2、paidAmount=金额、有效期正确）',
      Boolean(cardA2) && cardA2.status === 'ACTIVE' && cardA2.memberId === A.id && cardA2.planId === P.id && cardA2.planName === P.name && cardA2.totalSessions === planTotal && cardA2.remainingSessions === planTotal && cardA2.usedSessions === 0 && cardA2.paidAmount === P.price && cardA2.sourceOrderNo === O2.orderNo && cardA2.startDate === todayNow && cardA2.endDate === shiftDate(todayNow, P.durationDays),
      JSON.stringify(cardA2),
    )
    const adminPay2 = await S.admin.get(`/api/admin/payments${q({ keyword: O2.orderNo })}`)
    check('管理员缴费列表可见线下收款 O2（CASH/PAID/cardId 一致）', ok(adminPay2) && data(adminPay2)?.items?.some((x) => x.id === O2.id && x.status === 'PAID' && x.paymentMethod === 'CASH' && x.cardId === O2.cardId), brief(adminPay2).slice(0, 400))
    const detA2 = data(await S.admin.get(`/api/admin/members/${A.id}`))
    check('线下开卡后会员 A activeCardName=QA测试次卡、remainingSessions=套餐次数', Boolean(detA2?.member) && detA2.member.activeCardName === P.name && detA2.member.remainingSessions === planTotal, JSON.stringify({ activeCardName: detA2?.member?.activeCardName, remainingSessions: detA2?.member?.remainingSessions }))
  }
  S.cardA = cardA2

  // ═════════════ B：待支付 → 确认收款 ═════════════
  const statsBeforePending = data(await S.admin.get('/api/admin/payments/stats'))
  const dashBeforePending = data(await S.admin.get('/api/admin/dashboard'))?.stats?.pendingPayments
  const o3r = await S.admin.post('/api/admin/payments', { memberId: B.id, planId: P.id, remark: `QA待支付确认-${RUN}` })
  const O3 = data(o3r)
  check(
    '管理员创建待支付订单 O3（不带 paymentMethod → PENDING、cardId/transactionNo/paidAt 为空、金额=套餐价）',
    ok(o3r) && O3?.id != null && O3.status === 'PENDING' && O3.paymentMethod == null && O3.cardId == null && O3.transactionNo == null && O3.paidAt == null && O3.amount === P.price && O3.memberId === B.id && O3.orderNo,
    brief(o3r),
  )
  if (O3?.id) {
    const statsAfterPending = data(await S.admin.get('/api/admin/payments/stats'))
    check(
      '创建待支付后 pendingCount +1、pendingAmount +订单金额',
      Boolean(statsBeforePending && statsAfterPending) && statsAfterPending.pendingCount === statsBeforePending.pendingCount + 1 && Math.abs(statsAfterPending.pendingAmount - (statsBeforePending.pendingAmount + O3.amount)) < 0.01,
      JSON.stringify({ before: statsBeforePending, after: statsAfterPending }),
    )
    const dashAfterPending = data(await S.admin.get('/api/admin/dashboard'))?.stats?.pendingPayments
    soft('创建待支付后 dashboard.stats.pendingPayments +1', typeof dashBeforePending === 'number' && dashAfterPending === dashBeforePending + 1, `dashboard pendingPayments ${dashBeforePending}→${dashAfterPending}`)
    const pendingListB = await S.admin.get(`/api/admin/payments${q({ status: 'PENDING', keyword: B.name })}`)
    check('管理员待支付筛选（status=PENDING&keyword=会员名）命中 O3', ok(pendingListB) && data(pendingListB)?.items?.some((x) => x.id === O3.id && x.status === 'PENDING'), brief(pendingListB).slice(0, 400))

    const conf3 = await S.admin.post(`/api/admin/payments/${O3.id}/confirm`, { paymentMethod: 'ALIPAY' })
    const Conf3 = data(conf3)
    check('管理员确认待支付 O3 收款（PAID、ALIPAY、流水号/paidAt/cardId）', ok(conf3) && Conf3?.id === O3.id && Conf3.status === 'PAID' && Conf3.paymentMethod === 'ALIPAY' && Conf3.transactionNo && Conf3.paidAt && Conf3.cardId != null, brief(conf3))
    const cardsB = data(await cB.get('/api/member/cards')) || []
    const cardB = cardsB.find((c) => c.id === Conf3?.cardId) || cardsB.find((c) => c.sourceOrderNo === O3.orderNo)
    check(
      '确认收款后会员 B 生成 ACTIVE 次卡（次数/金额/来源订单正确）',
      Boolean(cardB) && cardB.status === 'ACTIVE' && cardB.memberId === B.id && cardB.planId === P.id && cardB.totalSessions === planTotal && cardB.remainingSessions === planTotal && cardB.usedSessions === 0 && cardB.paidAmount === P.price && cardB.sourceOrderNo === O3.orderNo,
      JSON.stringify(cardB),
    )
    S.cardB = cardB
    const conf3Again = await S.admin.post(`/api/admin/payments/${O3.id}/confirm`, { paymentMethod: 'ALIPAY' })
    soft('重复确认已支付订单被拒（400/409 + 中文）', err(conf3Again, [400, 409]), brief(conf3Again))
    const cancelPaid = await S.admin.post(`/api/admin/payments/${O3.id}/cancel`)
    soft('已支付订单不可取消（400/409 + 中文）', err(cancelPaid, [400, 409]), brief(cancelPaid))
    const bPayAgain = await cB.post(`/api/member/payments/${O3.id}/pay`, { paymentMethod: 'WECHAT' })
    const bCardsAgain = data(await cB.get('/api/member/cards')) || []
    check(
      '已支付订单再次调用会员模拟支付幂等（200、同一 cardId、不重复开卡）',
      ok(bPayAgain) && data(bPayAgain)?.id === O3.id && data(bPayAgain)?.status === 'PAID' && data(bPayAgain)?.cardId === Conf3?.cardId && bCardsAgain.filter((c) => c.sourceOrderNo === O3.orderNo).length === 1,
      brief(bPayAgain),
    )
  }

  // ═════════════ 管理员待支付 → 取消（A） ═════════════
  if (cardA2) {
    const cardsABeforeCancel = (data(await cA.get('/api/member/cards')) || []).length
    const o4r = await S.admin.post('/api/admin/payments', { memberId: A.id, planId: P.id, remark: `QA待支付取消-${RUN}` })
    const O4 = data(o4r)
    check('管理员创建待支付订单 O4（PENDING）', ok(o4r) && O4?.id != null && O4.status === 'PENDING' && O4.cardId == null, brief(o4r))
    if (O4?.id) {
      const c4 = await S.admin.post(`/api/admin/payments/${O4.id}/cancel`)
      check('管理员取消待支付 O4 → CANCELLED、cardId 为空', ok(c4) && data(c4)?.id === O4.id && data(c4)?.status === 'CANCELLED' && data(c4)?.cardId == null, brief(c4))
      check('取消待支付订单不生成会员卡（A 的卡数不变）', (data(await cA.get('/api/member/cards')) || []).length === cardsABeforeCancel, `before=${cardsABeforeCancel} after=${(data(await cA.get('/api/member/cards')) || []).length}`)
      const c4again = await S.admin.post(`/api/admin/payments/${O4.id}/cancel`)
      soft('重复取消已取消订单被拒（400/409 + 中文）', err(c4again, [400, 409]), brief(c4again))
      const conf4 = await S.admin.post(`/api/admin/payments/${O4.id}/confirm`, { paymentMethod: 'CASH' })
      soft('已取消订单不可确认收款（400/409 + 中文）', err(conf4, [400, 409]), brief(conf4))
      const pay4 = await cA.post(`/api/member/payments/${O4.id}/pay`, { paymentMethod: 'WECHAT' })
      soft('已取消订单不可模拟支付（400/409 + 中文）', err(pay4, [400, 409]), brief(pay4))
    }

    // ═════════════ 会员端待支付 → 取消（A） ═════════════
    const o5r = await cA.post('/api/member/payments', { planId: P.id })
    const O5 = data(o5r)
    check('会员 A 创建待支付订单 O5（PENDING）', ok(o5r) && O5?.id != null && O5.status === 'PENDING' && O5.cardId == null, brief(o5r))
    if (O5?.id) {
      const c5 = await cA.post(`/api/member/payments/${O5.id}/cancel`)
      check('会员 A 取消自己的待支付 O5 → CANCELLED', ok(c5) && data(c5)?.id === O5.id && data(c5)?.status === 'CANCELLED', brief(c5))
      check('会员取消订单不生成卡（A 的卡数不变）', (data(await cA.get('/api/member/cards')) || []).length === cardsABeforeCancel, `before=${cardsABeforeCancel} after=${(data(await cA.get('/api/member/cards')) || []).length}`)
      const pay5 = await cA.post(`/api/member/payments/${O5.id}/pay`, { paymentMethod: 'WECHAT' })
      soft('已取消订单再支付被拒（400/409 + 中文）', err(pay5, [400, 409]), brief(pay5))
    }
  }

  // ═════════════ 会员越权操作他人订单（B 的 O6） ═════════════
  const o6r = await cB.post('/api/member/payments', { planId: P.id })
  const O6 = data(o6r)
  check('会员 B 创建待支付订单 O6（PENDING）', ok(o6r) && O6?.id != null && O6.status === 'PENDING', brief(o6r))
  if (O6?.id) {
    const stealPay = await cA.post(`/api/member/payments/${O6.id}/pay`, { paymentMethod: 'WECHAT' })
    check('会员 A 不能支付他人订单 O6（403/404 + 中文）', err(stealPay, [403, 404]) && !ok(stealPay), brief(stealPay))
    const stealCancel = await cA.post(`/api/member/payments/${O6.id}/cancel`)
    check('会员 A 不能取消他人订单 O6（403/404 + 中文）', err(stealCancel, [403, 404]) && !ok(stealCancel), brief(stealCancel))
    const bPending = await cB.get('/api/member/payments?status=PENDING&pageSize=100')
    check('他人越权操作后 O6 仍为 PENDING', ok(bPending) && data(bPending)?.items?.some((x) => x.id === O6.id && x.status === 'PENDING'), brief(bPending).slice(0, 300))
    const c6 = await cB.post(`/api/member/payments/${O6.id}/cancel`)
    check('会员 B 取消自己的 O6 → CANCELLED', ok(c6) && data(c6)?.id === O6.id && data(c6)?.status === 'CANCELLED', brief(c6))
    const pay6 = await cB.post(`/api/member/payments/${O6.id}/pay`, { paymentMethod: 'WECHAT' })
    soft('B 支付自己已取消的 O6 被拒（400/409 + 中文）', err(pay6, [400, 409]), brief(pay6))
  }

  // 会员 A 的缴费记录只含本人
  const aPays = data(await cA.get('/api/member/payments?pageSize=100'))
  check(
    '会员 A 缴费记录仅含本人订单（含 O1/O2，不含 B 的 O3/O6，每条 memberId=A）',
    Array.isArray(aPays?.items) && aPays.items.some((x) => x.id === O1.id) && aPays.items.some((x) => x.id === O2?.id) && !aPays.items.some((x) => x.id === O3?.id) && !aPays.items.some((x) => x.id === O6?.id) && aPays.items.every((x) => x.memberId === A.id),
    JSON.stringify({ ids: aPays?.items?.map((x) => [x.id, x.memberId, x.status]), O1: O1.id, O2: O2?.id, O3: O3?.id, O6: O6?.id }),
  )

  // ═════════════ 筛选 / 统计 / 删除约束 ═════════════
  setGroup('12. 管理员 · 缴费与已发卡筛选 / 统计 / 删除约束')
  const f1 = await S.admin.get(`/api/admin/payments${q({ status: 'PAID', method: 'CASH', keyword: A.name, pageSize: 100 })}`)
  check('缴费筛选 status=PAID&method=CASH&keyword=会员名 命中 O2 且结果均为 CASH/PAID', ok(f1) && data(f1)?.items?.some((x) => x.id === O2?.id) && data(f1).items.every((x) => x.status === 'PAID' && x.paymentMethod === 'CASH'), brief(f1).slice(0, 400))
  const f2 = await S.admin.get(`/api/admin/payments${q({ status: 'REFUNDED', keyword: A.name, pageSize: 100 })}`)
  check('缴费筛选 status=REFUNDED 命中 O1 且结果均为 REFUNDED', ok(f2) && data(f2)?.items?.some((x) => x.id === O1.id) && data(f2).items.every((x) => x.status === 'REFUNDED'), brief(f2).slice(0, 400))
  const f3 = await S.admin.get(`/api/admin/payments${q({ method: 'WECHAT', keyword: O1.orderNo })}`)
  check('缴费筛选 method=WECHAT + 订单号 命中 O1', ok(f3) && data(f3)?.items?.some((x) => x.id === O1.id) && data(f3).items.every((x) => x.paymentMethod === 'WECHAT'), brief(f3).slice(0, 300))
  const f4 = await S.admin.get(`/api/admin/payments${q({ status: 'CANCELLED', keyword: A.name, pageSize: 100 })}`)
  check('缴费筛选 status=CANCELLED 命中 A 的已取消订单且结果均为 CANCELLED', ok(f4) && data(f4)?.items?.some((x) => x.status === 'CANCELLED' && x.memberId === A.id) && data(f4).items.every((x) => x.status === 'CANCELLED'), brief(f4).slice(0, 300))
  const statsEnd = data(await S.admin.get('/api/admin/payments/stats'))
  soft('退款后 refundedAmount ≥ O1 退款金额', Boolean(statsEnd) && statsEnd.refundedAmount >= O1.amount - 0.01, `refundedAmount=${statsEnd?.refundedAmount} O1.amount=${O1.amount}`)

  const aCardsAdmin = await S.admin.get(`/api/admin/member-cards${q({ keyword: A.name, pageSize: 100 })}`)
  check('已发卡 keyword=会员名 返回 A 的卡（含已退款卡与生效卡），且全为 A', ok(aCardsAdmin) && data(aCardsAdmin)?.items?.some((c) => c.id === cardO1?.id && c.status === 'REFUNDED') && data(aCardsAdmin)?.items?.some((c) => c.id === cardA2?.id && c.status === 'ACTIVE') && data(aCardsAdmin).items.every((c) => c.memberId === A.id), brief(aCardsAdmin).slice(0, 500))
  const aCardsByMember = await S.admin.get(`/api/admin/member-cards${q({ memberId: A.id, pageSize: 100 })}`)
  check('已发卡 memberId 筛选：A 至少 2 张卡且全为 A', ok(aCardsByMember) && data(aCardsByMember)?.items?.length >= 2 && data(aCardsByMember).items.every((c) => c.memberId === A.id), brief(aCardsByMember).slice(0, 300))
  const refundedCards = await S.admin.get(`/api/admin/member-cards${q({ memberId: A.id, status: 'REFUNDED', pageSize: 100 })}`)
  check('已发卡 status=REFUNDED 筛选命中 O1 退款卡', ok(refundedCards) && data(refundedCards)?.items?.some((c) => c.id === cardO1?.id) && data(refundedCards).items.every((c) => c.status === 'REFUNDED'), brief(refundedCards).slice(0, 300))
  const activeCardsA = await S.admin.get(`/api/admin/member-cards${q({ memberId: A.id, status: 'ACTIVE', pageSize: 100 })}`)
  check('已发卡 status=ACTIVE 筛选命中 O2 生效卡', ok(activeCardsA) && data(activeCardsA)?.items?.some((c) => c.id === cardA2?.id) && data(activeCardsA).items.every((c) => c.status === 'ACTIVE'), brief(activeCardsA).slice(0, 300))
  const payByMember = await S.admin.get(`/api/admin/payments${q({ keyword: A.memberNo, pageSize: 100 })}`)
  check('缴费 keyword=会员号 可检索到 A 的订单（O1/O2）', ok(payByMember) && data(payByMember)?.items?.some((x) => x.id === O1.id) && data(payByMember)?.items?.some((x) => x.id === O2?.id) && data(payByMember).items.every((x) => x.memberId === A.id), brief(payByMember).slice(0, 300))

  // 删除约束
  const delPlan = await S.admin.delete(`/api/admin/card-plans/${P.id}`)
  check('删除已有售出记录的卡种 P 被拒（409 + 中文提示“售出记录/停用”）', conflict(delPlan, /售出|停用|卡种|已发行/), brief(delPlan))
  const plansAfter = data(await S.admin.get('/api/admin/card-plans')) || []
  const pStill = plansAfter.find((x) => x.id === P.id)
  check('被拒后卡种 P 仍存在且 issuedCount≥2', Boolean(pStill) && pStill.issuedCount >= 2, JSON.stringify(pStill))
  S.qaPlanAfter = pStill

  const delA = await S.admin.delete(`/api/admin/members/${A.id}`)
  check('删除已有业务记录的会员 A 被拒（409 + 中文提示“业务记录/冻结”）', conflict(delA, /业务记录|冻结|建议/), brief(delA))
  const detAEndR = await S.admin.get(`/api/admin/members/${A.id}`)
  const detAEnd = data(detAEndR)
  check('被拒后会员 A 仍存在，activeCardName=QA测试次卡、remainingSessions=套餐次数', ok(detAEndR) && detAEnd?.member?.id === A.id && detAEnd?.member?.activeCardName === P.name && detAEnd?.member?.remainingSessions === planTotal, brief(detAEndR).slice(0, 300))
  check('被拒后会员 A 详情 cards 同时含已退款卡（O1）与生效卡（O2）', (detAEnd?.cards || []).some((c) => c.id === cardO1?.id && c.status === 'REFUNDED') && (detAEnd?.cards || []).some((c) => c.id === cardA2?.id && c.status === 'ACTIVE'), JSON.stringify(detAEnd?.cards?.map((c) => [c.id, c.status])))
}

// ==== PHASES_PART3 ====

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 13-17 · 管理员排课 / 会员团课预约与冲突 / 满员与并发 / 私教时段
// ═══════════════════════════════════════════════════════════════════════════
async function phase7ClassesAndConflicts() {
  const cA = S.memberAClient
  const cB = S.memberBClient
  const A = S.memberA
  const B = S.memberB
  const C1 = S.coachC1Row
  const C2 = S.coachC2Row
  const V1 = S.venueV1
  const V2 = S.venueV2
  if (!cA || !C1 || !C2 || !V1 || !V2) throw new Error('缺少会员/教练/场地依赖，课程冲突阶段无法进行')
  S.cls = {}
  S.createdSlots = []
  const clsByName = async (name) => {
    const rr = await S.admin.get(`/api/admin/classes${q({ keyword: name, pageSize: 100 })}`)
    return (data(rr)?.items || []).find((c) => c.name === name)
  }
  const mkClass = (key, prefix, coach, venue, start, end, capacity, extra = {}) => ({
    name: `${prefix}-${RUN}`, category: '体能训练', coachId: coach.id, venueId: venue.id,
    startTime: start, endTime: end, capacity, calories: 300, difficulty: '初级',
    description: `QA 自动化测试课程 ${key}（${RUN}）`, ...extra,
  })

  setGroup('13. 管理员排课 · 新增课程与教练/场地冲突校验')
  const defs = [
    ['X', 'QA冲突主课', C1, V1, dayAt(3, '10:00'), dayAt(3, '11:00'), 3],
    ['Y', 'QA重叠团课', C2, V2, dayAt(3, '10:30'), dayAt(3, '11:30'), 3],
    ['M', 'QA取消释放课', C1, V1, dayAt(3, '14:00'), dayAt(3, '15:00'), 5],
    ['F', 'QA满员课', C1, V1, dayAt(4, '10:00'), dayAt(4, '11:00'), 1],
    ['W', 'QA并发名额课', C1, V1, dayAt(4, '14:00'), dayAt(4, '15:00'), 1],
    ['C', 'QA管理员取消预约课', C1, V1, dayAt(5, '10:00'), dayAt(5, '11:00'), 5],
    ['Z', 'QA团课私教重叠课', C1, V1, dayAt(5, '14:00'), dayAt(5, '15:00'), 3],
    ['E', 'QA编辑课', C1, V1, dayAt(6, '10:00'), dayAt(6, '11:00'), 2],
  ]
  for (const [key, prefix, coach, venue, start, end, cap] of defs) {
    const body = mkClass(key, prefix, coach, venue, start, end, cap)
    const rr = await S.admin.post('/api/admin/classes', body)
    const c = data(rr)
    if (c?.id != null) {
      S.cls[key] = c
    }
    check(
      `新增课程 ${key}（${prefix}，cap=${cap}）成功且 ClassVO 字段完整`,
      ok(rr) && c?.id != null && c.name === body.name && c.category === '体能训练' && c.coachId === coach.id && c.coachName === coach.name && c.venueId === venue.id && c.venueName === venue.name && c.capacity === cap && c.bookedCount === 0 && c.availableSeats === cap && c.status === 'OPEN' && c.startTime === start && c.endTime === end && c.classNo && c.calories === 300 && c.difficulty === '初级' && c.description === body.description,
      brief(rr),
    )
  }
  const X = S.cls.X
  const Y = S.cls.Y
  const M = S.cls.M
  const F = S.cls.F
  const W = S.cls.W
  const C = S.cls.C
  const Z = S.cls.Z
  const E = S.cls.E
  if (!X || !Y || !M || !F || !W || !C || !Z || !E) throw new Error('测试课程创建不完整，课程/冲突阶段中止')
  const xList = await S.admin.get(`/api/admin/classes${q({ keyword: X.name })}`)
  check('课程列表 keyword 检索命中 X', ok(xList) && data(xList)?.items?.some((c) => c.id === X.id), brief(xList).slice(0, 300))

  // 排课冲突：教练 / 场地 / 参数
  const g1Body = mkClass('G1', 'QA冲突尝试-教练', C1, V2, dayAt(3, '09:30'), dayAt(3, '10:30'), 5)
  const g1 = await S.admin.post('/api/admin/classes', g1Body)
  check('排课冲突：同教练重叠时段（与 X 重叠、场地空闲）→ 409 + 中文提示含“教练”', conflict(g1, /教练/) && /冲突|已有|排课|时段|占用/.test(g1.json.message || ''), brief(g1))
  const g2Body = mkClass('G2', 'QA冲突尝试-场地', C2, V1, dayAt(3, '09:30'), dayAt(3, '10:30'), 5)
  const g2 = await S.admin.post('/api/admin/classes', g2Body)
  check('排课冲突：同场地重叠时段（与 X 重叠、教练空闲）→ 409 + 中文提示含“场地”', conflict(g2, /场地/) && /冲突|已有|排课|时段|占用/.test(g2.json.message || ''), brief(g2))
  const gBadTime = await S.admin.post('/api/admin/classes', mkClass('G3', 'QA冲突尝试-时间倒置', C1, V1, dayAt(4, '18:00'), dayAt(4, '17:00'), 5))
  check('排课参数：结束时间早于开始时间 → 400 + 中文', err(gBadTime, 400), brief(gBadTime))
  const gPast = await S.admin.post('/api/admin/classes', mkClass('G4', 'QA冲突尝试-过去时间', C1, V1, dayAt(-1, '10:00'), dayAt(-1, '11:00'), 5))
  check('排课参数：开始时间早于当前时间 → 400 + 中文', err(gPast, 400), brief(gPast))
  if (S.inactiveCoaches?.length) {
    const gInactive = await S.admin.post('/api/admin/classes', { ...mkClass('G5', 'QA冲突尝试-停用教练', C1, V1, dayAt(7, '10:00'), dayAt(7, '11:00'), 5), coachId: S.inactiveCoaches[0].id })
    check('排课校验：停用/离职教练不可排新课（400/409 + 中文）', err(gInactive, [400, 409]) && !ok(gInactive), brief(gInactive))
  } else {
    soft('停用教练不可排课校验（无 INACTIVE 种子教练）', false, '未找到停用教练')
  }
  const notCreated = await S.admin.get(`/api/admin/classes${q({ keyword: 'QA冲突尝试-', pageSize: 100 })}`)
  check('被拒绝的冲突/非法课程均未落库', ok(notCreated) && data(notCreated)?.total === 0, brief(notCreated).slice(0, 300))

  // 场地引用校验
  const v1Del = await S.admin.delete(`/api/admin/venues/${V1.id}`)
  check('删除仍有排期课程的场地 V1 被拒（409 + 中文提示含“课程”）', conflict(v1Del, /课程|排期|场地/), brief(v1Del))
  const v1Body = { name: V1.name, type: V1.type, location: V1.location, capacity: V1.capacity, status: 'MAINTENANCE', openTime: '06:00', closeTime: '23:00', description: V1.description }
  const v1Maint = await S.admin.put(`/api/admin/venues/${V1.id}`, v1Body)
  check('场地改为维护中但仍有未来未取消课程 → 409 + 中文提示含“课程”', conflict(v1Maint, /课程|排期|场地/), brief(v1Maint))
  const v1Now = (data(await S.admin.get(`/api/admin/venues${q({ keyword: V1.name, pageSize: 100 })}`))?.items || []).find((v) => v.id === V1.id)
  check('场地停用被拒后状态保持 ACTIVE', v1Now?.status === 'ACTIVE', JSON.stringify(v1Now && { id: v1Now.id, status: v1Now.status }))

  // ═════════════════ X：会员团课预约 / 重复 / 重叠 / 编辑 / 取消释放 ═════════════════
  setGroup('14. 会员团课预约 · 重复 409 / 同会员重叠 409 / 管理员取消课程释放名额')
  const aView0 = data(await cA.get('/api/member/classes?pageSize=100'))
  const xView0 = aView0?.items?.find((c) => c.id === X.id)
  check('会员端课程列表含 X：booked=false、myBookingId=null、conflict=false', Boolean(xView0) && xView0.booked === false && xView0.myBookingId == null && xView0.conflict === false && xView0.availableSeats === 3 && xView0.status === 'OPEN', JSON.stringify(xView0 && { booked: xView0.booked, myBookingId: xView0.myBookingId, conflict: xView0.conflict, status: xView0.status }))

  const axBook = await cA.post(`/api/member/classes/${X.id}/book`)
  const BX_A = data(axBook)
  check(
    '会员 A 预约团课 X 成功（BookingVO：CLASS/CONFIRMED、会员/课程/教练/场地/时段字段完整）',
    ok(axBook) && BX_A?.id != null && BX_A.type === 'CLASS' && BX_A.status === 'CONFIRMED' && BX_A.memberId === A.id && BX_A.memberName === A.name && BX_A.memberNo === A.memberNo && BX_A.memberPhone === A.phone && BX_A.itemName === X.name && BX_A.category === X.category && BX_A.coachId === C1.id && BX_A.coachName === C1.name && BX_A.venueId === V1.id && BX_A.venueName === V1.name && BX_A.startTime === X.startTime && BX_A.endTime === X.endTime && BX_A.bookingNo && BX_A.createdAt,
    brief(axBook),
  )
  if (!BX_A?.id) throw new Error('会员 A 预约 X 失败，团课冲突阶段中止')
  let xNow = await clsByName(X.name)
  check('报名后一致性：X bookedCount 0→1、availableSeats 3→2', xNow?.bookedCount === 1 && xNow?.availableSeats === 2 && xNow?.status === 'OPEN', JSON.stringify(xNow && { bookedCount: xNow.bookedCount, availableSeats: xNow.availableSeats, capacity: xNow.capacity, status: xNow.status }))

  const dupBook = await cA.post(`/api/member/classes/${X.id}/book`)
  check('同一会员重复预约 X → 409 + 中文提示含“已预约/重复”', conflict(dupBook, /已预约|重复|已报名|不可重复/), brief(dupBook))
  xNow = await clsByName(X.name)
  check('重复预约被拒后 X bookedCount 仍为 1（未重复计数）', xNow?.bookedCount === 1, JSON.stringify(xNow && { bookedCount: xNow.bookedCount }))

  const aView1 = data(await cA.get('/api/member/classes?pageSize=100'))
  const xView1 = aView1?.items?.find((c) => c.id === X.id)
  const yViewA = aView1?.items?.find((c) => c.id === Y.id)
  check('会员课程列表：X 变为 booked=true 且 myBookingId=预约 id、conflict=false（不含自身）', Boolean(xView1) && xView1.booked === true && xView1.myBookingId === BX_A.id && xView1.conflict === false, JSON.stringify(xView1 && { booked: xView1.booked, myBookingId: xView1.myBookingId, conflict: xView1.conflict }))
  check('会员课程列表：与已预约 X 时段重叠的 Y 标记 conflict=true', Boolean(yViewA) && yViewA.booked === false && yViewA.conflict === true, JSON.stringify(yViewA && { booked: yViewA.booked, conflict: yViewA.conflict }))

  const overlapClass = await cA.post(`/api/member/classes/${Y.id}/book`)
  check('同会员预约与 X 重叠的团课 Y → 409 + 中文提示含“时段/已有预约”', conflict(overlapClass, /时段|冲突|重叠|已有.*预约|已有其他/) && /预约/.test(overlapClass.json.message || ''), brief(overlapClass))
  const yCount = await clsByName(Y.name)
  check('重叠团课 Y 被拒后仍 bookedCount=0', yCount?.bookedCount === 0, JSON.stringify(yCount && { bookedCount: yCount.bookedCount }))

  // B 也预约 X → 2 个确认
  const bxBook = await cB.post(`/api/member/classes/${X.id}/book`)
  check('会员 B 预约 X 成功（占第 2 个名额）', ok(bxBook) && data(bxBook)?.type === 'CLASS' && data(bxBook)?.status === 'CONFIRMED' && data(bxBook)?.memberId === B.id, brief(bxBook))
  xNow = await clsByName(X.name)
  check('B 报名后 X bookedCount=2、availableSeats=1', xNow?.bookedCount === 2 && xNow?.availableSeats === 1, JSON.stringify(xNow && { bookedCount: xNow.bookedCount, availableSeats: xNow.availableSeats }))
  const bView1 = data(await cB.get('/api/member/classes?pageSize=100'))
  check('会员 B 的课程列表：已预约 X booked=true，重叠的 Y conflict=true', Boolean(bView1?.items?.find((c) => c.id === X.id)?.booked === true) && bView1?.items?.find((c) => c.id === Y.id)?.conflict === true, JSON.stringify(bView1?.items?.filter((c) => c.id === X.id || c.id === Y.id).map((c) => ({ id: c.id, booked: c.booked, conflict: c.conflict }))))

  // 编辑：容量低于已确认人数应被拒；正常编辑排除自身
  const xEditBase = { name: X.name, category: X.category, coachId: C1.id, venueId: V1.id, startTime: X.startTime, endTime: X.endTime, capacity: 1, calories: 300, difficulty: '初级', description: X.description }
  const xReduce = await S.admin.put(`/api/admin/classes/${X.id}`, xEditBase)
  check('编辑课程：容量 1 低于已确认预约数 2 → 400/409 + 中文提示', err(xReduce, [400, 409]) && !ok(xReduce), brief(xReduce))
  xNow = await clsByName(X.name)
  check('容量下调被拒后 X 容量仍为 3、bookedCount=2', xNow?.capacity === 3 && xNow?.bookedCount === 2, JSON.stringify(xNow && { capacity: xNow.capacity, bookedCount: xNow.bookedCount }))
  const xEdit = await S.admin.put(`/api/admin/classes/${X.id}`, { ...xEditBase, capacity: 4, calories: 350, difficulty: '中级', description: `QA 已编辑课程描述 ${RUN}` })
  const xEdited = data(xEdit)
  check('编辑课程 X（同日同教练同场地，排除自身不冲突）成功：capacity 3→4、calories 350、difficulty 中级', ok(xEdit) && xEdited?.capacity === 4 && xEdited?.calories === 350 && xEdited?.difficulty === '中级' && xEdited?.description === `QA 已编辑课程描述 ${RUN}` && xEdited?.bookedCount === 2 && xEdited?.availableSeats === 2 && xEdited?.coachId === C1.id && xEdited?.venueId === V1.id, brief(xEdit))

  // 教练可约时段 vs 已排课程冲突
  const c1SlotConflict = await S.coachC1.post('/api/coach/slots', { startTime: dayAt(3, '10:30'), endTime: dayAt(3, '11:00'), note: `QA冲突时段-教练有课-${RUN}` })
  check('教练新增可约时段与本人已排课程重叠 → 409 + 中文提示', conflict(c1SlotConflict, /课程|冲突|重叠|已有|时段/), brief(c1SlotConflict))
  const c2SlotClassConflict = await S.coachC2.post('/api/coach/slots', { startTime: dayAt(3, '10:30'), endTime: dayAt(3, '11:30'), note: `QA冲突时段-教练有课2-${RUN}` })
  check('教练 C2 新增可约时段与本人课程 Y 完全重叠 → 409 + 中文提示', conflict(c2SlotClassConflict, /课程|冲突|重叠|已有|时段/), brief(c2SlotClassConflict))

  // 团课 vs 私教重叠：A 持 X，尝试预约与 X 重叠的 C2 时段（10:00–10:30）
  const p7r = await S.coachC2.post('/api/coach/slots', { startTime: dayAt(3, '10:00'), endTime: dayAt(3, '10:30'), note: `QA时段P7-${RUN}` })
  const P7 = data(p7r)
  check('教练 C2 新增 30 分钟时段 P7（10:00–10:30，与 Y 边界不重叠）成功', ok(p7r) && P7?.id != null && P7.status === 'AVAILABLE' && P7.coachId === C2.id && P7.startTime === dayAt(3, '10:00') && P7.endTime === dayAt(3, '10:30') && P7.note === `QA时段P7-${RUN}` && P7.bookingId == null && P7.memberName == null, brief(p7r))
  if (P7?.id) {
    const aBookP7 = await cA.post('/api/member/coach-bookings', { slotId: P7.id, focus: 'QA 重叠测试', note: '应被会员团课冲突拒绝' })
    check('同会员已有团课 X 时预约重叠私教时段 P7 → 409 + 中文提示含“时段/已有预约”', conflict(aBookP7, /时段|冲突|重叠|已有.*预约|已有其他/) && /预约/.test(aBookP7.json.message || ''), brief(aBookP7))
    const p7After = (data(await S.coachC2.get('/api/coach/slots?scope=all')) || []).find((s) => s.id === P7.id)
    check('私教预约被拒后 P7 仍为 AVAILABLE', p7After?.status === 'AVAILABLE', JSON.stringify(p7After && { id: p7After.id, status: p7After.status }))
    const p7Del = await S.coachC2.delete(`/api/coach/slots/${P7.id}`)
    check('删除未被预约的时段 P7 成功', ok(p7Del) && data(p7Del) === null, brief(p7Del))
  }

  // 管理员取消课程 X：级联取消预约、释放名额，之后可删除
  const cancelX = await S.admin.post(`/api/admin/classes/${X.id}/cancel`)
  const cx = data(cancelX)
  check('管理员取消课程 X 成功：status=CANCELLED、bookedCount=0、availableSeats=capacity', ok(cancelX) && cx?.status === 'CANCELLED' && cx?.bookedCount === 0 && cx?.availableSeats === cx?.capacity, brief(cancelX))
  const aHistX = data(await cA.get('/api/member/class-bookings?scope=history&pageSize=100'))
  const bHistX = data(await cB.get('/api/member/class-bookings?scope=history&pageSize=100'))
  check('管理员取消课程后：A 的 X 预约转为 CANCELLED 且不在 upcoming', Boolean(aHistX?.items?.some((b) => b.id === BX_A.id && b.status === 'CANCELLED')) && !(data(await cA.get('/api/member/class-bookings?scope=upcoming&pageSize=100'))?.items || []).some((b) => b.id === BX_A.id), JSON.stringify(aHistX?.items?.filter((b) => b.id === BX_A.id).map((b) => ({ id: b.id, status: b.status }))))
  check('管理员取消课程后：B 的 X 预约转为 CANCELLED', Boolean(bHistX?.items?.some((b) => b.id === data(bxBook)?.id && b.status === 'CANCELLED')), JSON.stringify(bHistX?.items?.filter((b) => b.id === data(bxBook)?.id).map((b) => ({ id: b.id, status: b.status }))))
  const xAdminConfirmed = await S.admin.get(`/api/admin/bookings${q({ keyword: X.name, status: 'CONFIRMED', pageSize: 100 })}`)
  const xAdminCancelled = await S.admin.get(`/api/admin/bookings${q({ keyword: X.name, status: 'CANCELLED', pageSize: 100 })}`)
  check('管理员预约：X 的 CONFIRMED 预约数为 0、CANCELLED 为 2', ok(xAdminConfirmed) && data(xAdminConfirmed)?.total === 0 && ok(xAdminCancelled) && data(xAdminCancelled)?.total === 2, `confirmed=${data(xAdminConfirmed)?.total} cancelled=${data(xAdminCancelled)?.total}`)

  const cancelXAgain = await S.admin.post(`/api/admin/classes/${X.id}/cancel`)
  check('重复取消已取消课程 X → 400 + 中文提示', err(cancelXAgain, 400), brief(cancelXAgain))
  const editCancelled = await S.admin.put(`/api/admin/classes/${X.id}`, { ...xEditBase, capacity: 4 })
  check('编辑已取消课程 X → 400 + 中文提示', err(editCancelled, 400), brief(editCancelled))
  const bookCancelled = await cA.post(`/api/member/classes/${X.id}/book`)
  check('会员预约已取消课程 X → 非 200 + 中文提示', !ok(bookCancelled) && err(bookCancelled, [400, 404, 409]), brief(bookCancelled))
  const aViewAfterCancel = data(await cA.get('/api/member/classes?pageSize=100'))
  check('会员端未来课程列表不再包含已取消的 X', !(aViewAfterCancel?.items || []).some((c) => c.id === X.id), 'X still listed')
  const delX = await S.admin.delete(`/api/admin/classes/${X.id}`)
  check('取消后 X 无有效预约，可删除（data=null）', ok(delX) && data(delX) === null, brief(delX))
  const xGone = await S.admin.get(`/api/admin/classes${q({ keyword: X.name })}`)
  check('删除后课程列表检索不到 X', ok(xGone) && data(xGone)?.total === 0, brief(xGone).slice(0, 300))

  // ═════════════════ M：会员取消团课释放名额（可再次预约） ═════════════════
  setGroup('15. 名额释放 · 会员取消 / 满员 409 / 并发双请求只成功一个 / 管理员取消预约')
  const mBook = await cA.post(`/api/member/classes/${M.id}/book`)
  const BM_A = data(mBook)
  check('会员 A 预约 M 成功', ok(mBook) && BM_A?.id != null && BM_A.status === 'CONFIRMED', brief(mBook))
  let mNow = await clsByName(M.name)
  check('预约 M 后 bookedCount=1', mNow?.bookedCount === 1 && mNow?.availableSeats === 4, JSON.stringify(mNow && { bookedCount: mNow.bookedCount, availableSeats: mNow.availableSeats }))
  if (BM_A?.id) {
    const mc = await cA.post(`/api/member/class-bookings/${BM_A.id}/cancel`)
    check('会员 A 取消自己的团课预约成功（data=null）', ok(mc) && data(mc) === null, brief(mc))
    mNow = await clsByName(M.name)
    check('会员取消后一致性：M bookedCount 1→0、availableSeats 4→5', mNow?.bookedCount === 0 && mNow?.availableSeats === 5, JSON.stringify(mNow && { bookedCount: mNow.bookedCount, availableSeats: mNow.availableSeats }))
    const mUp = data(await cA.get('/api/member/class-bookings?scope=upcoming&pageSize=100'))
    const mHis = data(await cA.get('/api/member/class-bookings?scope=history&pageSize=100'))
    check('取消后：M 预约不在 upcoming、在 history 且状态 CANCELLED', !(mUp?.items || []).some((b) => b.id === BM_A.id) && Boolean(mHis?.items?.some((b) => b.id === BM_A.id && b.status === 'CANCELLED')), JSON.stringify({ up: mUp?.items?.filter((b) => b.id === BM_A.id), his: mHis?.items?.filter((b) => b.id === BM_A.id).map((b) => b.status) }))
    const mcAgain = await cA.post(`/api/member/class-bookings/${BM_A.id}/cancel`)
    soft('重复取消已取消的团课预约被拒（400/409 + 中文）', err(mcAgain, [400, 409]), brief(mcAgain))
    const mRebook = await cA.post(`/api/member/classes/${M.id}/book`)
    const BM_A2 = data(mRebook)
    check('取消后可再次预约同一课程 M（不视为重复预约）', ok(mRebook) && BM_A2?.id != null && BM_A2.id !== BM_A.id && BM_A2.status === 'CONFIRMED', brief(mRebook))
    mNow = await clsByName(M.name)
    check('再次预约后 M bookedCount=1', mNow?.bookedCount === 1, JSON.stringify(mNow && { bookedCount: mNow.bookedCount }))
    const mCancelClass = await S.admin.post(`/api/admin/classes/${M.id}/cancel`)
    check('管理员取消 M 成功（CANCELLED、bookedCount=0）', ok(mCancelClass) && data(mCancelClass)?.status === 'CANCELLED' && data(mCancelClass)?.bookedCount === 0, brief(mCancelClass))
    if (BM_A2?.id) {
      const mHis2 = data(await cA.get('/api/member/class-bookings?scope=history&pageSize=100'))
      check('管理员取消 M 后，A 的再次预约也转为 CANCELLED', Boolean(mHis2?.items?.some((b) => b.id === BM_A2.id && b.status === 'CANCELLED')), JSON.stringify(mHis2?.items?.filter((b) => b.id === BM_A2.id).map((b) => b.status)))
    }
    const mDel = await S.admin.delete(`/api/admin/classes/${M.id}`)
    check('取消后删除 M 成功', ok(mDel) && data(mDel) === null, brief(mDel))
  }

  // ── F：满员 409 + 有预约不可删除 ──
  const fBook = await cA.post(`/api/member/classes/${F.id}/book`)
  const BF_A = data(fBook)
  check('会员 A 预约 capacity=1 的课程 F 成功', ok(fBook) && BF_A?.id != null && BF_A.status === 'CONFIRMED', brief(fBook))
  const fNow = await clsByName(F.name)
  check('F 满员后：bookedCount=1、availableSeats=0、status=FULL（由后端计算）', fNow?.bookedCount === 1 && fNow?.availableSeats === 0 && fNow?.status === 'FULL', JSON.stringify(fNow && { bookedCount: fNow.bookedCount, availableSeats: fNow.availableSeats, capacity: fNow.capacity, status: fNow.status }))
  const fFull = await cB.post(`/api/member/classes/${F.id}/book`)
  check('课程已满时会员 B 预约 F → 409 + 中文提示含“已满/满员/名额”', conflict(fFull, /已满|满员|名额|约满/), brief(fFull))
  let fNow2 = await clsByName(F.name)
  check('满员被拒后 F bookedCount 仍为 1（未超卖）', fNow2?.bookedCount === 1, JSON.stringify(fNow2 && { bookedCount: fNow2.bookedCount }))
  const bFview = data(await cB.get(`/api/member/classes${q({ keyword: F.name })}`))
  const bFitem = bFview?.items?.find((c) => c.id === F.id)
  check('会员 B 课程列表：F 状态为 FULL（不可预约态）', Boolean(bFitem) && bFitem.status === 'FULL' && bFitem.booked === false && bFitem.availableSeats === 0, JSON.stringify(bFitem && { status: bFitem.status, booked: bFitem.booked, availableSeats: bFitem.availableSeats, conflict: bFitem.conflict }))
  const fDelBlocked = await S.admin.delete(`/api/admin/classes/${F.id}`)
  check('删除已有 CONFIRMED 预约的课程 F 被拒（409 + 中文提示“已有预约/先取消”）', conflict(fDelBlocked, /已有预约|先取消|预约/), brief(fDelBlocked))
  const fStill = await clsByName(F.name)
  check('删除被拒后课程 F 仍存在', Boolean(fStill) && fStill.bookedCount === 1, JSON.stringify(fStill && { id: fStill.id, bookedCount: fStill.bookedCount }))

  // ── W：并发双请求（capacity=1） ──
  const [wAres, wBres] = await Promise.all([
    cA.post(`/api/member/classes/${W.id}/book`),
    cB.post(`/api/member/classes/${W.id}/book`),
  ])
  const wStatuses = [wAres.status, wBres.status].sort((a, b) => a - b)
  check('并发预约（capacity=1，A/B 同时请求）：恰好一个 200、一个 409', wStatuses[0] === 200 && wStatuses[1] === 409, `A=${wAres.status} ${brief(wAres)} || B=${wBres.status} ${brief(wBres)}`)
  const wWinner = wAres.status === 200 ? { client: cA, res: wAres } : { client: cB, res: wBres }
  const wLoser = wAres.status === 409 ? { client: cA, res: wAres } : { client: cB, res: wBres }
  if (wStatuses[0] === 200 && wStatuses[1] === 409) {
    check('并发失败方 409 + 中文提示（已满/已预约/冲突/占用）', conflict(wLoser.res, /已满|满员|名额|已预约|重复|时段|冲突|占用/), brief(wLoser.res))
    const wNow = await clsByName(W.name)
    check('并发后 W bookedCount=1、availableSeats=0、status=FULL', wNow?.bookedCount === 1 && wNow?.availableSeats === 0 && wNow?.status === 'FULL', JSON.stringify(wNow && { bookedCount: wNow.bookedCount, availableSeats: wNow.availableSeats, status: wNow.status }))
    const wConf = await S.admin.get(`/api/admin/bookings${q({ keyword: W.name, status: 'CONFIRMED', pageSize: 100 })}`)
    check('并发后 W 仅 1 条 CONFIRMED 预约（无超卖）', ok(wConf) && data(wConf)?.total === 1, brief(wConf).slice(0, 300))
    const wWinData = data(wWinner.res)
    if (wWinData?.id) {
      const wCancel = await wWinner.client.post(`/api/member/class-bookings/${wWinData.id}/cancel`)
      check('并发胜者取消 W 预约成功，bookedCount 恢复 0', ok(wCancel) && (await clsByName(W.name))?.bookedCount === 0, brief(wCancel))
    }
  }
  const wCancelClass = await S.admin.post(`/api/admin/classes/${W.id}/cancel`)
  check('管理员取消 W 成功（CANCELLED、bookedCount=0）', ok(wCancelClass) && data(wCancelClass)?.status === 'CANCELLED' && data(wCancelClass)?.bookedCount === 0, brief(wCancelClass))
  const wDel = await S.admin.delete(`/api/admin/classes/${W.id}`)
  check('取消后删除 W 成功', ok(wDel) && data(wDel) === null, brief(wDel))

  // ── F 后续：取消级联 + 重复操作 + 删除 ──
  const fCancel = await S.admin.post(`/api/admin/classes/${F.id}/cancel`)
  check('管理员取消满员课程 F 成功（CANCELLED、bookedCount=0）', ok(fCancel) && data(fCancel)?.status === 'CANCELLED' && data(fCancel)?.bookedCount === 0, brief(fCancel))
  const fCancelAgain = await S.admin.post(`/api/admin/classes/${F.id}/cancel`)
  check('重复取消已取消课程 F → 400 + 中文提示', err(fCancelAgain, 400), brief(fCancelAgain))
  const fEditCancelled = await S.admin.put(`/api/admin/classes/${F.id}`, { name: F.name, category: F.category, coachId: C1.id, venueId: V1.id, startTime: F.startTime, endTime: F.endTime, capacity: 2, calories: 300, difficulty: '初级', description: F.description })
  check('编辑已取消课程 F → 400 + 中文提示', err(fEditCancelled, 400), brief(fEditCancelled))
  const fBookCancelled = await cB.post(`/api/member/classes/${F.id}/book`)
  check('会员预约已取消课程 F → 非 200 + 中文提示', !ok(fBookCancelled) && err(fBookCancelled, [400, 404, 409]), brief(fBookCancelled))
  const fHist = data(await cA.get('/api/member/class-bookings?scope=history&pageSize=100'))
  check('取消 F 后 A 的预约状态转为 CANCELLED', Boolean(BF_A?.id && fHist?.items?.some((b) => b.id === BF_A.id && b.status === 'CANCELLED')), JSON.stringify(fHist?.items?.filter((b) => b.id === BF_A?.id).map((b) => b.status)))
  const fDel = await S.admin.delete(`/api/admin/classes/${F.id}`)
  check('取消后删除 F 成功（已取消预约不算“有效预约”）', ok(fDel) && data(fDel) === null, brief(fDel))

  // ── C：管理员取消团课预约（释放名额）→ 取消课程 → 删除 ──
  const cBook = await cA.post(`/api/member/classes/${C.id}/book`)
  const BC_A = data(cBook)
  check('会员 A 预约课程 C 成功', ok(cBook) && BC_A?.id != null && BC_A.status === 'CONFIRMED', brief(cBook))
  const cNow1 = await clsByName(C.name)
  check('预约 C 后 bookedCount=1', cNow1?.bookedCount === 1, JSON.stringify(cNow1 && { bookedCount: cNow1.bookedCount }))
  const cAdminList = await S.admin.get(`/api/admin/bookings${q({ keyword: A.memberNo, type: 'CLASS', status: 'CONFIRMED', scope: 'upcoming', pageSize: 100 })}`)
  const cAdminBooking = (data(cAdminList)?.items || []).find((b) => b.itemName === C.name && b.startTime === C.startTime)
  check('管理员预约列表（会员号+CLASS+upcoming+CONFIRMED）可定位 C 的预约', ok(cAdminList) && Boolean(cAdminBooking) && cAdminBooking.id === BC_A?.id && cAdminBooking.memberId === A.id, brief(cAdminList).slice(0, 400))
  if (cAdminBooking) {
    const cAdminCancel = await S.admin.post(`/api/admin/class-bookings/${cAdminBooking.id}/cancel`)
    check('管理员取消团课预约成功（data=null）', ok(cAdminCancel) && data(cAdminCancel) === null, brief(cAdminCancel))
    const cNow2 = await clsByName(C.name)
    check('管理员取消预约后 C bookedCount 1→0、availableSeats 恢复 5', cNow2?.bookedCount === 0 && cNow2?.availableSeats === 5, JSON.stringify(cNow2 && { bookedCount: cNow2.bookedCount, availableSeats: cNow2.availableSeats }))
    const cAdminCancelAgain = await S.admin.post(`/api/admin/class-bookings/${cAdminBooking.id}/cancel`)
    soft('管理员重复取消已取消预约被拒（400/409 + 中文）', err(cAdminCancelAgain, [400, 409]), brief(cAdminCancelAgain))
  }
  const cCancelClass = await S.admin.post(`/api/admin/classes/${C.id}/cancel`)
  check('管理员取消空课程 C 成功', ok(cCancelClass) && data(cCancelClass)?.status === 'CANCELLED' && data(cCancelClass)?.bookedCount === 0, brief(cCancelClass))
  const cDel = await S.admin.delete(`/api/admin/classes/${C.id}`)
  check('删除已取消课程 C 成功', ok(cDel) && data(cDel) === null, brief(cDel))

  // ── E：编辑空课程并删除 ──
  const eEdit = await S.admin.put(`/api/admin/classes/${E.id}`, { name: E.name, category: E.category, coachId: C1.id, venueId: V1.id, startTime: E.startTime, endTime: E.endTime, capacity: 4, calories: 320, difficulty: '中级', description: `QA 编辑课程描述 ${RUN}` })
  const eEdited = data(eEdit)
  check('编辑空课程 E 成功：capacity 2→4、availableSeats 4、calories 320、difficulty 中级', ok(eEdit) && eEdited?.capacity === 4 && eEdited?.availableSeats === 4 && eEdited?.calories === 320 && eEdited?.difficulty === '中级' && eEdited?.bookedCount === 0 && eEdited?.description === `QA 编辑课程描述 ${RUN}`, brief(eEdit))
  const eDel = await S.admin.delete(`/api/admin/classes/${E.id}`)
  check('删除无预约课程 E 成功（data=null）', ok(eDel) && data(eDel) === null, brief(eDel))

  // ═════════════════ 私教时段：预约 / 占用 / 冲突 / 并发 ═════════════════
  setGroup('16. 私教时段 · 预约与取消 / 时段被占 409 / 教练私教冲突 / 时段重叠 / 并发抢时段')
  const mkSlot = async (coachClient, key, start, end, note) => {
    const rr = await coachClient.post('/api/coach/slots', { startTime: start, endTime: end, note })
    const slot = data(rr)
    if (slot?.id != null) S.createdSlots.push(slot.id)
    S.slots = S.slots || {}
    S.slots[key] = slot
    return { rr, slot }
  }

  // P1：A 预约 → 教练看到 BOOKED → 删除被拒 → 重叠团课被拒 → 管理员排课被拒 → 取消恢复
  const { rr: p1r, slot: P1 } = await mkSlot(S.coachC2, 'P1', dayAt(5, '14:30'), dayAt(5, '15:30'), `QA私教时段P1-${RUN}`)
  check('教练 C2 新增可约时段 P1（未来、AVAILABLE、SlotVO 字段完整）', ok(p1r) && P1?.id != null && P1.coachId === C2.id && P1.startTime === dayAt(5, '14:30') && P1.endTime === dayAt(5, '15:30') && P1.status === 'AVAILABLE' && P1.note === `QA私教时段P1-${RUN}` && P1.bookingId == null, brief(p1r))
  if (P1?.id) {
    const aBookP1 = await cA.post('/api/member/coach-bookings', { slotId: P1.id, focus: 'QA 体态与核心训练', note: 'QA 自动化私教预约' })
    const BP1 = data(aBookP1)
    check('会员 A 预约私教时段 P1 成功（BookingVO：COACH/CONFIRMED、教练/时段/focus 正确、itemName 含“私教”）', ok(aBookP1) && BP1?.id != null && BP1.type === 'COACH' && BP1.status === 'CONFIRMED' && BP1.memberId === A.id && BP1.memberName === A.name && BP1.memberNo === A.memberNo && BP1.coachId === C2.id && BP1.coachName === C2.name && BP1.startTime === P1.startTime && BP1.endTime === P1.endTime && BP1.focus === 'QA 体态与核心训练' && BP1.note === 'QA 自动化私教预约' && /私教/.test(BP1.itemName || '') && BP1.bookingNo && BP1.createdAt, brief(aBookP1))
    if (BP1?.id) {
      const c2SlotsAll = data(await S.coachC2.get('/api/coach/slots?scope=all')) || []
      const p1Now = c2SlotsAll.find((s) => s.id === P1.id)
      check('预约后槽位状态 BOOKED，回填 memberName=A、bookingId=预约 id', p1Now?.status === 'BOOKED' && p1Now?.memberName === A.name && p1Now?.bookingId === BP1.id, JSON.stringify(p1Now))
      const aCoachUp = data(await cA.get('/api/member/coach-bookings?scope=upcoming&pageSize=100'))
      check('会员 A 我的私教预约 upcoming 包含 P1 预约', Array.isArray(aCoachUp?.items) && aCoachUp.items.some((b) => b.id === BP1.id && b.status === 'CONFIRMED'), JSON.stringify(aCoachUp?.items?.map((b) => [b.id, b.status])?.slice(0, 5)))
      const c2Bookings = await S.coachC2.get('/api/coach/bookings?type=COACH&scope=upcoming&pageSize=100')
      check('教练 C2 预约列表（COACH/upcoming）包含 A 的 P1 预约', ok(c2Bookings) && data(c2Bookings)?.items?.some((b) => b.id === BP1.id && b.memberId === A.id && b.type === 'COACH'), brief(c2Bookings).slice(0, 400))

      const p1DelBlocked = await S.coachC2.delete(`/api/coach/slots/${P1.id}`)
      check('删除已被预约的时段 P1 被拒（400/409 + 中文提示含“已被预约/无法删除”）', err(p1DelBlocked, [400, 409]) && /已被预约|已预约|无法|不可|占用|取消|BOOKED/.test(p1DelBlocked.json.message || ''), brief(p1DelBlocked))
      const p1Still = (data(await S.coachC2.get('/api/coach/slots?scope=all')) || []).find((s) => s.id === P1.id)
      check('删除被拒后 P1 仍为 BOOKED', p1Still?.status === 'BOOKED' && p1Still?.bookingId === BP1.id, JSON.stringify(p1Still && { id: p1Still.id, status: p1Still.status }))

      // A 持 P1（14:30–15:30），预约重叠团课 Z（14:00–15:00）→ 409
      const aView2 = data(await cA.get('/api/member/classes?pageSize=100'))
      const zViewA = aView2?.items?.find((c) => c.id === Z.id)
      check('会员 A 持私教 P1 时：与其重叠的团课 Z 标记 conflict=true', Boolean(zViewA) && zViewA.conflict === true && zViewA.booked === false, JSON.stringify(zViewA && { id: zViewA.id, conflict: zViewA.conflict, booked: zViewA.booked }))
      const aBookZ = await cA.post(`/api/member/classes/${Z.id}/book`)
      check('同会员已有私教 P1 时预约重叠团课 Z → 409 + 中文提示含“时段/已有预约”', conflict(aBookZ, /时段|冲突|重叠|已有.*预约|已有其他/) && /预约/.test(aBookZ.json.message || ''), brief(aBookZ))
      const zNow = await clsByName(Z.name)
      check('Z 被拒后 bookedCount 仍为 0', zNow?.bookedCount === 0, JSON.stringify(zNow && { bookedCount: zNow.bookedCount }))

      // 管理员排课与已确认私教冲突（C2 15:00–16:00）
      const g3 = await S.admin.post('/api/admin/classes', { name: `QA冲突尝试-私教-${RUN}`, category: '体能训练', coachId: C2.id, venueId: V2.id, startTime: dayAt(5, '15:00'), endTime: dayAt(5, '16:00'), capacity: 5, calories: 250, difficulty: '初级', description: 'QA 教练私教冲突尝试' })
      check('排课冲突：教练在该时段已有 CONFIRMED 私教预约 → 409 + 中文提示（教练/私教/冲突）', conflict(g3, /教练|私教|预约|冲突/), brief(g3))

      // 教练新增时段与已确认私教重叠
      const p1b = await S.coachC2.post('/api/coach/slots', { startTime: dayAt(5, '15:00'), endTime: dayAt(5, '15:45'), note: `QA冲突时段-P1重叠-${RUN}` })
      check('教练新增可约时段与已确认私教 P1 重叠 → 409 + 中文提示', conflict(p1b, /重叠|冲突|已有|预约|时段/), brief(p1b))

      // 取消 P1 → 槽位恢复 AVAILABLE → 可删除
      const aCancelP1 = await cA.post(`/api/member/coach-bookings/${BP1.id}/cancel`)
      check('会员 A 取消私教预约 P1 成功（data=null）', ok(aCancelP1) && data(aCancelP1) === null, brief(aCancelP1))
      const p1AfterCancel = (data(await S.coachC2.get('/api/coach/slots?scope=all')) || []).find((s) => s.id === P1.id)
      check('取消私教后 P1 槽位恢复 AVAILABLE、memberName/bookingId 清空', p1AfterCancel?.status === 'AVAILABLE' && p1AfterCancel?.bookingId == null && p1AfterCancel?.memberName == null, JSON.stringify(p1AfterCancel))
      const aHistP1 = data(await cA.get('/api/member/coach-bookings?scope=history&pageSize=100'))
      check('取消后 A 的 P1 预约在 history 中为 CANCELLED、不在 upcoming', Boolean(aHistP1?.items?.some((b) => b.id === BP1.id && b.status === 'CANCELLED')) && !(data(await cA.get('/api/member/coach-bookings?scope=upcoming&pageSize=100'))?.items || []).some((b) => b.id === BP1.id), JSON.stringify(aHistP1?.items?.filter((b) => b.id === BP1.id).map((b) => b.status)))
      const aView3 = data(await cA.get('/api/member/classes?pageSize=100'))
      check('取消 P1 后 A 的课程列表 Z conflict 恢复 false', aView3?.items?.find((c) => c.id === Z.id)?.conflict === false, JSON.stringify(aView3?.items?.find((c) => c.id === Z.id) && { conflict: aView3.items.find((c) => c.id === Z.id).conflict }))
      const p1Del = await S.coachC2.delete(`/api/coach/slots/${P1.id}`)
      check('取消后删除 P1 成功（data=null）', ok(p1Del) && data(p1Del) === null, brief(p1Del))
    }
  }

  // P2：槽位被占 409 → 管理员取消私教预约 → 槽位恢复
  const { rr: p2r, slot: P2 } = await mkSlot(S.coachC2, 'P2', dayAt(6, '10:00'), dayAt(6, '11:00'), `QA私教时段P2-${RUN}`)
  check('教练 C2 新增时段 P2 成功', ok(p2r) && P2?.id != null && P2.status === 'AVAILABLE', brief(p2r))
  if (P2?.id) {
    const aBookP2 = await cA.post('/api/member/coach-bookings', { slotId: P2.id, focus: 'QA 力量训练' })
    const BP2_A = data(aBookP2)
    check('会员 A 预约 P2 成功', ok(aBookP2) && BP2_A?.id != null && BP2_A.status === 'CONFIRMED', brief(aBookP2))
    const bBookP2 = await cB.post('/api/member/coach-bookings', { slotId: P2.id, focus: 'QA 抢占测试' })
    check('时段已被预约时会员 B 预约 P2 → 409 + 中文提示（已被占用/不可约）', conflict(bBookP2, /已被预约|已预约|占用|不可约|已被占用|时段/), brief(bBookP2))
    const p2Booked = (data(await S.coachC2.get('/api/coach/slots?scope=all')) || []).find((s) => s.id === P2.id)
    check('B 预约被拒后 P2 仍归属 A（BOOKED、bookingId=BP2_A）', p2Booked?.status === 'BOOKED' && p2Booked?.bookingId === BP2_A?.id && p2Booked?.memberName === A.name, JSON.stringify(p2Booked))
    if (BP2_A?.id) {
      const bBookP2Again = await cB.post('/api/member/coach-bookings', { slotId: P2.id, focus: 'QA 抢占测试' })
      check('再次尝试抢已被占 P2 仍为 409', conflict(bBookP2Again, /已被预约|已预约|占用|不可约|已被占用|时段/), brief(bBookP2Again))
      const aCancelP2 = await cA.post(`/api/member/coach-bookings/${BP2_A.id}/cancel`)
      check('A 取消 P2 成功，槽位恢复 AVAILABLE', ok(aCancelP2) && (data(await S.coachC2.get('/api/coach/slots?scope=all')) || []).find((s) => s.id === P2.id)?.status === 'AVAILABLE', brief(aCancelP2))
      const bBookP2Ok = await cB.post('/api/member/coach-bookings', { slotId: P2.id, focus: 'QA 抢占测试' })
      const BP2_B = data(bBookP2Ok)
      check('槽位释放后 B 可预约 P2 成功', ok(bBookP2Ok) && BP2_B?.id != null && BP2_B.status === 'CONFIRMED' && BP2_B.memberId === B.id, brief(bBookP2Ok))
      if (BP2_B?.id) {
        const adminCancelCoachBk = await S.admin.post(`/api/admin/coach-bookings/${BP2_B.id}/cancel`)
        check('管理员取消私教预约成功（data=null）', ok(adminCancelCoachBk) && data(adminCancelCoachBk) === null, brief(adminCancelCoachBk))
        const p2AfterAdmin = (data(await S.coachC2.get('/api/coach/slots?scope=all')) || []).find((s) => s.id === P2.id)
        check('管理员取消私教后 P2 槽位恢复 AVAILABLE、bookingId 清空', p2AfterAdmin?.status === 'AVAILABLE' && p2AfterAdmin?.bookingId == null, JSON.stringify(p2AfterAdmin))
        const bHistP2 = data(await cB.get('/api/member/coach-bookings?scope=history&pageSize=100'))
        check('管理员取消后 B 的 P2 预约在 history 为 CANCELLED', Boolean(bHistP2?.items?.some((b) => b.id === BP2_B.id && b.status === 'CANCELLED')), JSON.stringify(bHistP2?.items?.filter((b) => b.id === BP2_B.id).map((b) => b.status)))
        const adminCancelAgain = await S.admin.post(`/api/admin/coach-bookings/${BP2_B.id}/cancel`)
        soft('管理员重复取消已取消私教预约被拒（400/409 + 中文）', err(adminCancelAgain, [400, 409]), brief(adminCancelAgain))
      }
    }
    const p2Del = await S.coachC2.delete(`/api/coach/slots/${P2.id}`)
    check('P2 释放后删除成功', ok(p2Del) && data(p2Del) === null, brief(p2Del))
  }

  // P3：并发抢同一个私教时段（A/B 同时）
  const { rr: p3r, slot: P3 } = await mkSlot(S.coachC2, 'P3', dayAt(6, '14:00'), dayAt(6, '15:00'), `QA私教时段P3-${RUN}`)
  check('教练 C2 新增时段 P3 成功', ok(p3r) && P3?.id != null && P3.status === 'AVAILABLE', brief(p3r))
  if (P3?.id) {
    const [p3A, p3B] = await Promise.all([
      cA.post('/api/member/coach-bookings', { slotId: P3.id, focus: 'QA 并发A' }),
      cB.post('/api/member/coach-bookings', { slotId: P3.id, focus: 'QA 并发B' }),
    ])
    const p3Statuses = [p3A.status, p3B.status].sort((a, b) => a - b)
    check('并发预约同一私教时段（A/B 同时）：恰好一个 200、一个 409', p3Statuses[0] === 200 && p3Statuses[1] === 409, `A=${p3A.status} ${brief(p3A)} || B=${p3B.status} ${brief(p3B)}`)
    const p3Winner = p3A.status === 200 ? { client: cA, res: p3A } : { client: cB, res: p3B }
    const p3Loser = p3A.status === 409 ? { client: cA, res: p3A } : { client: cB, res: p3B }
    if (p3Statuses[0] === 200 && p3Statuses[1] === 409) {
      check('并发抢时段失败方 409 + 中文提示', conflict(p3Loser.res, /已被预约|已预约|占用|不可约|已被占用|时段|冲突/), brief(p3Loser.res))
      const p3Now = (data(await S.coachC2.get('/api/coach/slots?scope=all')) || []).find((s) => s.id === P3.id)
      check('并发后 P3 为 BOOKED 且仅归属胜者', p3Now?.status === 'BOOKED' && p3Now?.bookingId === data(p3Winner.res)?.id && p3Now?.memberName === data(p3Winner.res)?.memberName, JSON.stringify(p3Now))
      const p3BookingCount = await S.admin.get(`/api/admin/bookings${q({ type: 'COACH', keyword: p3Winner.res ? data(p3Winner.res).memberName : 'x', status: 'CONFIRMED', scope: 'upcoming', pageSize: 100 })}`)
      const p3Rows = (data(p3BookingCount)?.items || []).filter((b) => b.startTime === P3.startTime && b.endTime === P3.endTime)
      check('并发后该时段仅 1 条 CONFIRMED 私教预约（无超卖）', p3Rows.length === 1, JSON.stringify(p3Rows.map((b) => [b.id, b.memberName, b.status])))
      const p3WinId = data(p3Winner.res)?.id
      if (p3WinId) {
        const p3Cancel = await p3Winner.client.post(`/api/member/coach-bookings/${p3WinId}/cancel`)
        check('并发胜者取消 P3 成功，槽位恢复 AVAILABLE', ok(p3Cancel) && (data(await S.coachC2.get('/api/coach/slots?scope=all')) || []).find((s) => s.id === P3.id)?.status === 'AVAILABLE', brief(p3Cancel))
      }
    }
    const p3Del = await S.coachC2.delete(`/api/coach/slots/${P3.id}`)
    check('P3 释放后删除成功', ok(p3Del) && data(p3Del) === null, brief(p3Del))
  }

  // P4/P5/P6：教练时段互相重叠 / 边界不重叠
  const { rr: p4r, slot: P4 } = await mkSlot(S.coachC2, 'P4', dayAt(6, '16:00'), dayAt(6, '17:00'), `QA私教时段P4-${RUN}`)
  check('教练 C2 新增时段 P4（16:00–17:00）成功', ok(p4r) && P4?.id != null && P4.status === 'AVAILABLE', brief(p4r))
  const p5 = await S.coachC2.post('/api/coach/slots', { startTime: dayAt(6, '16:30'), endTime: dayAt(6, '17:30'), note: `QA冲突时段-P5-${RUN}` })
  check('教练新增与 P4 重叠的时段 P5（16:30–17:30）→ 409 + 中文提示含“重叠/已有/冲突”', conflict(p5, /重叠|冲突|已有|时段/), brief(p5))
  const { rr: p6r, slot: P6 } = await mkSlot(S.coachC2, 'P6', dayAt(6, '17:00'), dayAt(6, '18:00'), `QA私教时段P6-${RUN}`)
  check('教练新增与 P4 首尾相接（17:00 开始）的时段 P6 成功（边界不重叠）', ok(p6r) && P6?.id != null && P6.status === 'AVAILABLE', brief(p6r))
  if (P6?.id) {
    const p6Del = await S.coachC2.delete(`/api/coach/slots/${P6.id}`)
    check('删除未被预约的时段 P6 成功', ok(p6Del) && data(p6Del) === null, brief(p6Del))
  }
  if (P4?.id) {
    const p4Del = await S.coachC2.delete(`/api/coach/slots/${P4.id}`)
    check('删除未被预约的时段 P4 成功', ok(p4Del) && data(p4Del) === null, brief(p4Del))
  }

  // 时段参数校验
  const pastSlot = await S.coachC2.post('/api/coach/slots', { startTime: dayAt(-1, '10:00'), endTime: dayAt(-1, '11:00'), note: 'QA过去时段' })
  check('教练时段：开始时间早于当前 → 400 + 中文', err(pastSlot, 400), brief(pastSlot))
  const shortSlot = await S.coachC2.post('/api/coach/slots', { startTime: dayAt(8, '10:00'), endTime: dayAt(8, '10:15'), note: 'QA过短时段' })
  check('教练时段：时长 15 分钟（<30）→ 400 + 中文', err(shortSlot, 400), brief(shortSlot))
  const longSlot = await S.coachC2.post('/api/coach/slots', { startTime: dayAt(8, '10:00'), endTime: dayAt(8, '15:00'), note: 'QA过长时段' })
  check('教练时段：时长 300 分钟（>240）→ 400 + 中文', err(longSlot, 400), brief(longSlot))
  const reverseSlot = await S.coachC2.post('/api/coach/slots', { startTime: dayAt(8, '11:00'), endTime: dayAt(8, '10:00'), note: 'QA倒置时段' })
  check('教练时段：结束时间早于开始时间 → 400 + 中文', err(reverseSlot, 400), brief(reverseSlot))
  const ghostSlotBooking = await cA.post('/api/member/coach-bookings', { slotId: 99999999, focus: 'QA 不存在时段' })
  check('预约不存在的私教时段 → 404 + 中文（或 400）', err(ghostSlotBooking, [400, 404]) && !ok(ghostSlotBooking), brief(ghostSlotBooking))

  // Y / Z 仍存在，未被预约 → 删除（为空课程）
  const yDel = await S.admin.delete(`/api/admin/classes/${Y.id}`)
  check('删除空课程 Y 成功（data=null）', ok(yDel) && data(yDel) === null, brief(yDel))
  const zDel = await S.admin.delete(`/api/admin/classes/${Z.id}`)
  check('删除空课程 Z 成功（data=null）', ok(zDel) && data(zDel) === null, brief(zDel))
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 18-22 · 会员 M1001 主流程
// ═══════════════════════════════════════════════════════════════════════════
async function phase8M1001() {
  const m = S.m1001
  setGroup('18a. 会员 M1001 · 意见反馈与管理员筛选')
  const mine = await m.get('/api/member/feedback')
  check('会员只能看到自己的反馈', ok(mine) && data(mine)?.items?.every(row => row.memberNo === 'M1001'), brief(mine))
  for (const [category, content] of [['COURSE', '   '], ['OTHER', '长'.repeat(1001)], ['UNKNOWN', '无效类型']]) {
    const invalid = await m.post('/api/member/feedback', { category, content })
    check(`拒绝无效反馈（${category}，长度 ${content.length}）`, err(invalid, 400), brief(invalid))
  }
  for (const status of ['PENDING', 'REPLIED']) {
    const found = await S.admin.get(`/api/admin/feedback${q({ keyword: 'M1001', status })}`)
    check(`管理员按会员号和回复状态筛选（${status}）`, ok(found) &&
      data(found)?.items?.every(row => row.memberNo === 'M1001' && Boolean(row.reply) === (status === 'REPLIED')), brief(found))
  }
  const cid = S.m1001Id

  setGroup('18. 会员 M1001 · 首页 dashboard')
  const d0 = await m.get('/api/member/dashboard')
  const dash = data(d0)
  check('M1001 GET /api/member/dashboard 成功且 data 为对象', ok(d0) && dash && typeof dash === 'object', brief(d0))
  if (!ok(d0) || !dash) throw new Error('M1001 dashboard 不可用，会员端阶段中止')
  S.m1001DashBefore = dash
  check('dashboard.member 为登录会员 M1001（ACTIVE），cards 非空', dash.member?.memberNo === 'M1001' && dash.member?.name === S.m1001Name && dash.member?.status === 'ACTIVE' && Array.isArray(dash.cards) && dash.cards.length >= 1, JSON.stringify({ member: dash.member && { memberNo: dash.member.memberNo, name: dash.member.name, status: dash.member.status }, cards: dash.cards?.length }))
  check('dashboard.activeCard 为 ACTIVE 且未过期（endDate>=今天）', Boolean(dash.activeCard) && dash.activeCard.status === 'ACTIVE' && dash.activeCard.endDate >= TODAY, JSON.stringify(dash.activeCard && { id: dash.activeCard.id, status: dash.activeCard.status, endDate: dash.activeCard.endDate }))
  check('dashboard.stats 字段齐全且均为数字', ['upcomingBookings', 'totalCheckins', 'monthCheckins', 'streakDays', 'trainingMinutes'].every((k) => typeof dash.stats?.[k] === 'number'), JSON.stringify(dash.stats))
  soft('M1001 stats.upcomingBookings > 0（种子有未来预约）', dash.stats?.upcomingBookings > 0, JSON.stringify(dash.stats))
  check('dashboard.nextBooking 非空且为未来 CONFIRMED 预约', Boolean(dash.nextBooking) && dash.nextBooking.status === 'CONFIRMED' && dash.nextBooking.startTime > nowIso() && dash.nextBooking.bookingNo, JSON.stringify(dash.nextBooking && { id: dash.nextBooking.id, type: dash.nextBooking.type, startTime: dash.nextBooking.startTime, status: dash.nextBooking.status }))
  check('dashboard.upcomingBookings 非空（≤4）且均为未来 CONFIRMED', Array.isArray(dash.upcomingBookings) && dash.upcomingBookings.length >= 1 && dash.upcomingBookings.length <= 4 && dash.upcomingBookings.every((b) => b.status === 'CONFIRMED' && b.startTime > nowIso() && b.bookingNo), JSON.stringify(dash.upcomingBookings?.map((b) => [b.type, b.startTime, b.status])))
  check('dashboard.recommendedClasses 非空（≤4）且含 booked/conflict 布尔字段', Array.isArray(dash.recommendedClasses) && dash.recommendedClasses.length >= 1 && dash.recommendedClasses.length <= 4 && dash.recommendedClasses.every((c) => typeof c.booked === 'boolean' && typeof c.conflict === 'boolean' && c.startTime > nowIso()), JSON.stringify(dash.recommendedClasses?.map((c) => [c.name, c.booked, c.conflict])))
  check('dashboard.attendance 为最近 7 天（升序、末项今天、minutes/checkins 为数字）', Array.isArray(dash.attendance) && dash.attendance.length === 7 && dash.attendance[6]?.date === TODAY && dash.attendance.every((a) => typeof a.date === 'string' && typeof a.label === 'string' && typeof a.minutes === 'number' && typeof a.checkins === 'number') && dash.attendance.every((a, i) => i === 0 || dash.attendance[i - 1].date < a.date), JSON.stringify(dash.attendance))
  check('dashboard.recentRecords 非空（≤3）且为 TrainingRecordVO', Array.isArray(dash.recentRecords) && dash.recentRecords.length >= 1 && dash.recentRecords.length <= 3 && dash.recentRecords.every((r) => r.id != null && r.memberId === cid && r.trainingContent && r.coachName && r.recordDate), JSON.stringify(dash.recentRecords?.map((r) => [r.id, r.recordDate, r.trainingContent?.slice(0, 20)])))

  setGroup('19. 会员 M1001 · 我的会员卡 / 课程列表 / 我的预约')
  const cardsR = await m.get('/api/member/cards')
  const cards = data(cardsR)
  check('M1001 GET /api/member/cards 非空且含 ACTIVE 有效卡', ok(cardsR) && Array.isArray(cards) && cards.length >= 1 && cards.some((c) => c.status === 'ACTIVE') && cards.some((c) => c.status === 'ACTIVE' && c.endDate >= TODAY), brief(cardsR).slice(0, 400))
  check('M1001 会员卡字段完整（cardNo/planName/cardType/status/paidAmount/startDate/endDate）', Array.isArray(cards) && cards.every((c) => c.id != null && c.cardNo && c.memberId === cid && c.memberName === S.m1001Name && c.memberNo === 'M1001' && c.planName && ['DURATION', 'SESSION'].includes(c.cardType) && typeof c.paidAmount === 'number' && c.startDate && c.endDate && c.status), JSON.stringify(cards?.[0]))
  check('M1001 会员卡次数自洽（次卡 used+remaining=total；期限卡次数为 null）', Array.isArray(cards) && cards.every((c) => (c.cardType === 'DURATION' ? c.totalSessions == null && c.remainingSessions == null && c.usedSessions == null : c.usedSessions + c.remainingSessions === c.totalSessions && c.remainingSessions >= 0)), JSON.stringify(cards?.map((c) => ({ id: c.id, cardType: c.cardType, total: c.totalSessions, remaining: c.remainingSessions, used: c.usedSessions }))))

  const mpR = await m.get('/api/member/card-plans')
  check('M1001 GET /api/member/card-plans：非空、全部 ACTIVE、包含 QA 测试套餐', ok(mpR) && Array.isArray(data(mpR)) && data(mpR).length >= 1 && data(mpR).every((p) => p.status === 'ACTIVE') && data(mpR).some((p) => p.id === S.qaPlan.id), brief(mpR).slice(0, 300))

  const clR = await m.get('/api/member/classes?pageSize=100')
  const clItems = data(clR)?.items || []
  check('M1001 GET /api/member/classes：返回未来未取消课程（升序、含 booked/myBookingId/conflict）', ok(clR) && clItems.length >= 1 && clItems.every((c) => c.status !== 'CANCELLED' && c.startTime > nowIso() && typeof c.booked === 'boolean' && typeof c.conflict === 'boolean' && 'myBookingId' in c) && clItems.every((c, i) => i === 0 || clItems[i - 1].startTime <= c.startTime), brief(clR).slice(0, 400))
  const clDef = await m.get('/api/member/classes')
  check('会员课程列表默认 pageSize=12', ok(clDef) && data(clDef)?.pageSize === 12, brief(clDef).slice(0, 200))

  const cbUpR = await m.get('/api/member/class-bookings?scope=upcoming&pageSize=100')
  const cbUp = data(cbUpR)
  check('M1001 我的团课预约 upcoming 非空（种子 1 条）且均为未来 CONFIRMED', ok(cbUpR) && isPage(cbUp) && cbUp.items.length >= 1 && cbUp.items.every((b) => b.type === 'CLASS' && b.status === 'CONFIRMED' && b.startTime > nowIso() && b.memberId === cid), brief(cbUpR).slice(0, 400))
  const coUpR = await m.get('/api/member/coach-bookings?scope=upcoming&pageSize=100')
  const coUp = data(coUpR)
  check('M1001 我的私教预约 upcoming 非空（种子 1 条）且均为未来 CONFIRMED', ok(coUpR) && isPage(coUp) && coUp.items.length >= 1 && coUp.items.every((b) => b.type === 'COACH' && b.status === 'CONFIRMED' && b.startTime > nowIso() && b.memberId === cid), brief(coUpR).slice(0, 400))

  // 用种子数据验证 M1001 的重复预约 / 重叠冲突（失败请求不会改数据）
  const bookedSeed = clItems.find((c) => c.booked === true)
  if (bookedSeed) {
    const dup = await m.post(`/api/member/classes/${bookedSeed.id}/book`)
    check('M1001 重复预约自己已预约的种子团课 → 409 + 中文提示含“已预约/重复”', conflict(dup, /已预约|重复|已报名|不可重复/), brief(dup))
  } else {
    soft('种子数据中 M1001 有已预约的未来团课（用于重复预约校验）', false, '未找到 booked=true 的课程')
  }
  const conflictSeed = clItems.find((c) => c.conflict === true)
  if (conflictSeed) {
    const cf = await m.post(`/api/member/classes/${conflictSeed.id}/book`)
    check('M1001 预约与现有预约时段重叠的种子团课 → 409 + 中文提示含“时段/已有预约”', conflict(cf, /时段|冲突|重叠|已有.*预约|已有其他/), brief(cf))
  } else {
    soft('种子数据中 M1001 存在冲突（conflict=true）的团课（用于重叠校验）', false, '未找到 conflict=true 的课程；重叠冲突已由 QA 会员用例覆盖')
  }

  // ── M1001 预约一节无冲突团课 → 取消 ──
  const classById = async (id) => (data(await S.admin.get('/api/admin/classes?scope=all&pageSize=100'))?.items || []).find((c) => c.id === id)
  const candidates = clItems
    .filter((c) => !c.booked && !c.conflict && c.availableSeats > 0 && c.status !== 'FULL' && new Date(c.startTime).getTime() > Date.now() + 20 * 60 * 1000)
    .sort((a, b) => (a.startTime < b.startTime ? 1 : -1)) // 越晚开始越稳，避免临近开课
  let mClassDone = false
  let lastClassRes = null
  for (const cand of candidates.slice(0, 3)) {
    const beforeCls = await classById(cand.id)
    if (!beforeCls) continue
    const br = await m.post(`/api/member/classes/${cand.id}/book`)
    lastClassRes = br
    const bk = data(br)
    if (!ok(br) || !bk?.id) continue
    mClassDone = true
    check(`M1001 预约无冲突未来团课成功（${cand.name}）`, bk.type === 'CLASS' && bk.status === 'CONFIRMED' && bk.memberId === cid && bk.memberNo === 'M1001' && bk.memberName === S.m1001Name && bk.memberPhone && bk.itemName === cand.name && bk.coachId === cand.coachId && bk.coachName === cand.coachName && bk.venueId === cand.venueId && bk.venueName === cand.venueName && bk.startTime === cand.startTime && bk.endTime === cand.endTime && bk.bookingNo && bk.createdAt, brief(br))
    const afterCls = await classById(cand.id)
    check('M1001 报名后一致性：bookedCount +1、availableSeats -1', afterCls?.bookedCount === beforeCls.bookedCount + 1 && afterCls?.availableSeats === beforeCls.availableSeats - 1 && afterCls?.status === (afterCls.bookedCount >= afterCls.capacity ? 'FULL' : 'OPEN'), JSON.stringify({ before: { booked: beforeCls.bookedCount, seats: beforeCls.availableSeats }, after: afterCls && { booked: afterCls.bookedCount, seats: afterCls.availableSeats, status: afterCls.status } }))
    const upAfter = data(await m.get('/api/member/class-bookings?scope=upcoming&pageSize=100'))
    check('M1001 我的团课预约 upcoming 出现新预约', Boolean(upAfter?.items?.some((b) => b.id === bk.id && b.status === 'CONFIRMED')), JSON.stringify(upAfter?.items?.map((b) => [b.id, b.status])?.slice(0, 5)))
    const viewAfter = data(await m.get('/api/member/classes?pageSize=100'))?.items || []
    const v = viewAfter.find((c) => c.id === cand.id)
    check('M1001 课程列表：该课程 booked=true、myBookingId=新预约 id', v?.booked === true && v?.myBookingId === bk.id, JSON.stringify(v && { booked: v.booked, myBookingId: v.myBookingId }))
    const cr = await m.post(`/api/member/class-bookings/${bk.id}/cancel`)
    check('M1001 取消刚预约的团课成功（data=null）', ok(cr) && data(cr) === null, brief(cr))
    const afterCancelCls = await classById(cand.id)
    check('M1001 取消后一致性：bookedCount 与 availableSeats 恢复', afterCancelCls?.bookedCount === beforeCls.bookedCount && afterCancelCls?.availableSeats === beforeCls.availableSeats, JSON.stringify({ expected: { booked: beforeCls.bookedCount, seats: beforeCls.availableSeats }, actual: afterCancelCls && { booked: afterCancelCls.bookedCount, seats: afterCancelCls.availableSeats } }))
    const up2 = data(await m.get('/api/member/class-bookings?scope=upcoming&pageSize=100'))
    const his2 = data(await m.get('/api/member/class-bookings?scope=history&pageSize=100'))
    check('M1001 取消后：新预约不在 upcoming、在 history 且 CANCELLED', !(up2?.items || []).some((b) => b.id === bk.id) && Boolean(his2?.items?.some((b) => b.id === bk.id && b.status === 'CANCELLED')), JSON.stringify({ up: up2?.items?.filter((b) => b.id === bk.id), his: his2?.items?.filter((b) => b.id === bk.id).map((b) => b.status) }))
    const view2 = data(await m.get('/api/member/classes?pageSize=100'))?.items || []
    check('M1001 取消后课程列表中该课程 booked 恢复 false', view2.find((c) => c.id === cand.id)?.booked === false, JSON.stringify(view2.find((c) => c.id === cand.id) && { booked: view2.find((c) => c.id === cand.id).booked }))
    break
  }
  if (!mClassDone) {
    soft('M1001 存在可预约的种子团课并完成“预约→取消”流程', false, `未能预约到无冲突种子课程；最后一响应：${brief(lastClassRes)}`)
  }

  setGroup('20. 会员 M1001 · 私教时段预约与取消（可约时段 / 冲突规避）')
  const coR = await m.get('/api/member/coaches')
  const coaches = data(coR)
  check('GET /api/member/coaches 返回 ACTIVE 教练数组且 availableSlots 为数字', ok(coR) && Array.isArray(coaches) && coaches.length >= 1 && coaches.every((c) => c.status === 'ACTIVE' && typeof c.availableSlots === 'number' && c.id != null && c.name), brief(coR).slice(0, 400))

  // M1001 当前已确认的预约区间（用于避开重叠时段）
  const busyIntervals = [...(cbUp?.items || []), ...(coUp?.items || [])].map((b) => [new Date(b.startTime).getTime(), new Date(b.endTime).getTime()])
  const overlapsBusy = (s, e, list) => list.some(([a, b]) => s < b && e > a)
  const mBusy = (slot) => overlapsBusy(new Date(slot.startTime).getTime(), new Date(slot.endTime).getTime(), busyIntervals)

  let firstSlotList = null
  const candidateSlots = []
  for (const coach of [...(coaches || [])].sort((a, b) => (b.availableSlots || 0) - (a.availableSlots || 0))) {
    if (!(coach.availableSlots > 0)) continue
    const sr = await m.get(`/api/member/coaches/${coach.id}/slots`)
    const slots = data(sr)
    if (!ok(sr) || !Array.isArray(slots)) continue
    if (!firstSlotList && slots.length > 0) firstSlotList = { coach, slots }
    for (const slot of slots) {
      if (slot.status === 'AVAILABLE' && slot.startTime > nowIso() && !mBusy(slot)) candidateSlots.push({ coach, slot })
    }
    if (candidateSlots.length >= 8) break
  }
  if (firstSlotList) {
    const fl = firstSlotList
    check('GET /api/member/coaches/{id}/slots 返回未来 AVAILABLE 时段（升序、字段完整）', fl.slots.every((s) => s.id != null && s.coachId === fl.coach.id && s.status === 'AVAILABLE' && s.startTime > nowIso() && s.startTime < s.endTime) && fl.slots.every((s, i) => i === 0 || fl.slots[i - 1].startTime <= s.startTime), JSON.stringify(fl.slots.slice(0, 3)))
    soft('coach.availableSlots 数量与 /slots 返回的可用时段数一致', fl.coach.availableSlots === fl.slots.length, `availableSlots=${fl.coach.availableSlots} slots=${fl.slots.length}`)
  } else {
    soft('M1001 可查到教练可约时段', false, '没有教练返回可用时段')
  }

  let mCoachDone = false
  let lastCoachRes = null
  for (const cand of candidateSlots.slice(0, 10)) {
    const br = await m.post('/api/member/coach-bookings', { slotId: cand.slot.id, focus: 'QA 体态与呼吸训练', note: 'QA 自动化 M1001 私教预约' })
    lastCoachRes = br
    const bk = data(br)
    if (!ok(br) || !bk?.id) continue
    mCoachDone = true
    check('M1001 预约无冲突私教时段成功（COACH/CONFIRMED/M1001/字段完整）', bk.type === 'COACH' && bk.status === 'CONFIRMED' && bk.memberId === cid && bk.memberNo === 'M1001' && bk.memberName === S.m1001Name && bk.coachId === cand.coach.id && bk.coachName === cand.coach.name && bk.startTime === cand.slot.startTime && bk.endTime === cand.slot.endTime && bk.focus === 'QA 体态与呼吸训练' && bk.note === 'QA 自动化 M1001 私教预约' && /私教/.test(bk.itemName || '') && bk.bookingNo && bk.createdAt, brief(br))
    const up = data(await m.get('/api/member/coach-bookings?scope=upcoming&pageSize=100'))
    check('M1001 我的私教预约 upcoming 出现新预约', Boolean(up?.items?.some((b) => b.id === bk.id && b.status === 'CONFIRMED')), JSON.stringify(up?.items?.map((b) => [b.id, b.status])?.slice(0, 5)))
    const sr2 = data(await m.get(`/api/member/coaches/${cand.coach.id}/slots`)) || []
    check('预约后该时段不再出现在教练可约列表', !sr2.some((s) => s.id === cand.slot.id), JSON.stringify(sr2.filter((s) => s.id === cand.slot.id)))
    const adminBk = await S.admin.get(`/api/admin/bookings${q({ keyword: 'M1001', type: 'COACH', scope: 'upcoming', status: 'CONFIRMED', pageSize: 100 })}`)
    check('管理员预约列表可见 M1001 的新私教预约', ok(adminBk) && data(adminBk)?.items?.some((b) => b.id === bk.id && b.coachName === cand.coach.name), brief(adminBk).slice(0, 400))
    const cancel = await m.post(`/api/member/coach-bookings/${bk.id}/cancel`)
    check('M1001 取消刚预约的私教成功（data=null）', ok(cancel) && data(cancel) === null, brief(cancel))
    const sr3 = data(await m.get(`/api/member/coaches/${cand.coach.id}/slots`)) || []
    check('取消后该时段恢复出现在可约列表（AVAILABLE）', sr3.some((s) => s.id === cand.slot.id && s.status === 'AVAILABLE'), JSON.stringify(sr3.filter((s) => s.id === cand.slot.id)))
    const up3 = data(await m.get('/api/member/coach-bookings?scope=upcoming&pageSize=100'))
    const his3 = data(await m.get('/api/member/coach-bookings?scope=history&pageSize=100'))
    check('M1001 取消后：新私教预约不在 upcoming、在 history 且 CANCELLED', !(up3?.items || []).some((b) => b.id === bk.id) && Boolean(his3?.items?.some((b) => b.id === bk.id && b.status === 'CANCELLED')), JSON.stringify({ up: up3?.items?.filter((b) => b.id === bk.id), his: his3?.items?.filter((b) => b.id === bk.id).map((b) => b.status) }))
    break
  }
  if (!mCoachDone) {
    soft('M1001 存在无冲突可约私教时段并完成“预约→取消”流程', false, `未找到可预约时段；最后一响应：${brief(lastCoachRes)}`)
  }

  setGroup('21. 会员 M1001 · 个人资料更新（改后改回原值）')
  const profR = await m.get('/api/member/profile')
  const prof = data(profR)
  check('GET /api/member/profile 返回 M1001 完整资料', ok(profR) && prof?.memberNo === 'M1001' && prof?.name === S.m1001Name && prof?.phone && prof?.gender && prof?.id === cid, brief(profR).slice(0, 400))
  if (ok(profR) && prof) {
    S.m1001ProfileOriginal = prof
    const changed = { name: prof.name, gender: prof.gender, age: prof.age, heightCm: prof.heightCm, weightKg: prof.weightKg, phone: prof.phone, email: `qa_${RUN}_m1001@example.com`, emergencyContact: `QA 紧急联系人 ${RUN}`, notes: `QA 自动化资料测试 ${RUN}` }
    const pr = await m.put('/api/member/profile', changed)
    check('PUT /api/member/profile 更新成功（email/emergencyContact/notes 回显、memberNo 不变）', ok(pr) && data(pr)?.email === changed.email && data(pr)?.emergencyContact === changed.emergencyContact && data(pr)?.notes === changed.notes && data(pr)?.memberNo === 'M1001' && data(pr)?.name === prof.name, brief(pr))
    const pgR = await m.get('/api/member/profile')
    check('更新后 GET /api/member/profile 持久化', data(pgR)?.email === changed.email && data(pgR)?.emergencyContact === changed.emergencyContact && data(pgR)?.notes === changed.notes, brief(pgR).slice(0, 300))
    const revert = { name: prof.name, gender: prof.gender, age: prof.age, heightCm: prof.heightCm, weightKg: prof.weightKg, phone: prof.phone, email: prof.email ?? null, emergencyContact: prof.emergencyContact ?? null, notes: prof.notes ?? null }
    const rr = await m.put('/api/member/profile', revert)
    const rg = data(await m.get('/api/member/profile'))
    check('改回原资料成功（email/emergencyContact/notes 与初始一致）', ok(rr) && rg?.email === (prof.email ?? null) && rg?.emergencyContact === (prof.emergencyContact ?? null) && rg?.notes === (prof.notes ?? null) && rg?.phone === prof.phone && rg?.name === prof.name && rg?.memberNo === 'M1001', JSON.stringify({ before: { email: prof.email, ec: prof.emergencyContact, notes: prof.notes }, after: { email: rg?.email, ec: rg?.emergencyContact, notes: rg?.notes } }))
  }

  setGroup('22. 会员 M1001 · 健身打卡（器械关联）与统计一致性')
  const venR = await m.get('/api/member/venues')
  const venues = data(venR)
  check('GET /api/member/venues 返回可用场地（全部 ACTIVE、字段完整）', ok(venR) && Array.isArray(venues) && venues.length >= 1 && venues.every((v) => v.id != null && v.name && v.type && v.location && v.capacity != null && v.status === 'ACTIVE' && v.openTime && v.closeTime), brief(venR).slice(0, 400))
  const eqVR = await m.get(`/api/member/equipment${q({ venueId: S.equipVenue.id })}`)
  const eqV = data(eqVR)
  check('GET /api/member/equipment?venueId=QA器械区 返回 NORMAL 器械且含两件 QA 打卡器械', ok(eqVR) && Array.isArray(eqV) && eqV.length >= 2 && eqV.every((e) => e.status === 'NORMAL') && eqV.some((e) => e.id === S.equipUsedA.id) && eqV.some((e) => e.id === S.equipUsedB.id), brief(eqVR).slice(0, 400))
  const eqAllR = await m.get('/api/member/equipment')
  check('GET /api/member/equipment（不带 venueId）返回数组且全部 NORMAL', ok(eqAllR) && Array.isArray(data(eqAllR)) && data(eqAllR).length >= 1 && data(eqAllR).every((e) => e.status === 'NORMAL'), brief(eqAllR).slice(0, 300))

  const mDashBefore = data(await m.get('/api/member/dashboard'))
  const sumBefore = data(await S.admin.get('/api/admin/checkins/summary'))
  const adminDashBefore = data(await S.admin.get('/api/admin/dashboard'))?.stats
  const a30Before = data(await S.admin.get('/api/admin/analytics?days=30'))
  const checkinBody = { venueId: S.equipVenue.id, durationMinutes: 45, intensity: 'HIGH', equipmentIds: [S.equipUsedA.id, S.equipUsedB.id], note: `QA自动化打卡-${RUN}` }
  const cir = await m.post('/api/member/checkins', checkinBody)
  const CI = data(cir)
  check(
    'M1001 打卡成功（CheckinVO：45 分钟/HIGH/卡路里 405/GYM/场地/2 件器械/时间今天）',
    ok(cir) && CI?.id != null && CI.memberId === cid && CI.memberNo === 'M1001' && CI.memberName === S.m1001Name && CI.venueId === S.equipVenue.id && CI.venueName === S.equipVenue.name && CI.durationMinutes === 45 && CI.intensity === 'HIGH' && CI.calories === 405 && CI.checkinType === 'GYM' && CI.note === checkinBody.note && Array.isArray(CI.equipment) && CI.equipment.length === 2 && CI.equipment.some((e) => e.id === S.equipUsedA.id) && CI.equipment.some((e) => e.id === S.equipUsedB.id) && CI.equipment.every((e) => e.name && e.category) && String(CI.checkinTime || '').startsWith(TODAY),
    brief(cir),
  )
  if (CI?.id) {
    S.m1001CheckinId = CI.id
    const listM = data(await m.get('/api/member/checkins?pageSize=5'))
    check('M1001 自身打卡记录分页首条为本次打卡（含 2 件器械）', Array.isArray(listM?.items) && listM.items[0]?.id === CI.id && listM.items[0].equipment?.length === 2, JSON.stringify(listM?.items?.slice(0, 2).map((x) => [x.id, x.equipment?.length])))
    const adminCi = data(await S.admin.get(`/api/admin/checkins${q({ keyword: 'M1001', pageSize: 10 })}`))
    check('管理员打卡记录按 M1001 检索，首条为本次打卡且含器械', Array.isArray(adminCi?.items) && adminCi.items[0]?.id === CI.id && adminCi.items[0].equipment?.length === 2, JSON.stringify(adminCi?.items?.slice(0, 2).map((x) => [x.id, x.equipment?.length])))
    const mDashAfter = data(await m.get('/api/member/dashboard'))
    check('打卡后 M1001 stats：totalCheckins +1、trainingMinutes +45、monthCheckins +1', mDashAfter?.stats?.totalCheckins === mDashBefore.stats.totalCheckins + 1 && mDashAfter?.stats?.trainingMinutes === mDashBefore.stats.trainingMinutes + 45 && mDashAfter?.stats?.monthCheckins === mDashBefore.stats.monthCheckins + 1, JSON.stringify({ before: mDashBefore?.stats, after: mDashAfter?.stats }))
    check('打卡后 M1001 attendance 今日 minutes/checkins 相应增加', (() => { const b = mDashBefore.attendance.at(-1); const a = mDashAfter?.attendance?.at(-1); return a && a.minutes === b.minutes + 45 && a.checkins === b.checkins + 1 })(), JSON.stringify({ before: mDashBefore.attendance.at(-1), after: mDashAfter?.attendance?.at(-1) }))
    const sumAfter = data(await S.admin.get('/api/admin/checkins/summary'))
    check('打卡后管理员 summary：todayCount +1、monthCount +1、weekCount +1', sumAfter?.todayCount === sumBefore.todayCount + 1 && sumAfter?.monthCount === sumBefore.monthCount + 1 && sumAfter?.weekCount === sumBefore.weekCount + 1, JSON.stringify({ before: sumBefore, after: sumAfter }))
    soft('打卡后 summary.uniqueMembers 不减少', sumAfter?.uniqueMembers >= sumBefore.uniqueMembers, `${sumBefore?.uniqueMembers}→${sumAfter?.uniqueMembers}`)
    const adminDashAfter = data(await S.admin.get('/api/admin/dashboard'))?.stats
    check('打卡后管理员 dashboard.stats.todayCheckins +1', adminDashAfter?.todayCheckins === adminDashBefore.todayCheckins + 1, `${adminDashBefore?.todayCheckins}→${adminDashAfter?.todayCheckins}`)
    const a30After = data(await S.admin.get('/api/admin/analytics?days=30'))
    check('打卡后 analytics?days=30 overview.totalCheckins +1', a30After?.overview?.totalCheckins === a30Before?.overview?.totalCheckins + 1, `${a30Before?.overview?.totalCheckins}→${a30After?.overview?.totalCheckins}`)
    const a7After = data(await S.admin.get('/api/admin/analytics?days=7'))
    const a7BeforeLast = S.analytics?.[7]?.attendanceTrend?.at(-1)?.checkins
    check('打卡后 analytics?days=7 今日出勤 checkins +1（相对基线）', typeof a7BeforeLast === 'number' && a7After?.attendanceTrend?.at(-1)?.checkins === a7BeforeLast + 1, `${a7BeforeLast}→${a7After?.attendanceTrend?.at(-1)?.checkins}`)
  }

  // 打卡参数校验（失败请求不产生记录）
  const ciShort = await m.post('/api/member/checkins', { venueId: S.equipVenue.id, durationMinutes: 5, intensity: 'LOW' })
  check('打卡时长 5 分钟（<15）→ 400 + 中文', err(ciShort, 400), brief(ciShort))
  const ciLong = await m.post('/api/member/checkins', { venueId: S.equipVenue.id, durationMinutes: 300, intensity: 'LOW' })
  check('打卡时长 300 分钟（>240）→ 400 + 中文', err(ciLong, 400), brief(ciLong))
  const normalIds = (S.normalEquipment || []).map((e) => e.id).filter((id) => id !== S.equipUsedA.id && id !== S.equipUsedB.id).slice(0, 6)
  if (normalIds.length >= 6) {
    const ciTooMany = await m.post('/api/member/checkins', { venueId: S.equipVenue.id, durationMinutes: 30, intensity: 'MEDIUM', equipmentIds: normalIds })
    check('打卡器械超过 5 件 → 400 + 中文', err(ciTooMany, 400), brief(ciTooMany))
  } else {
    soft('打卡器械超过 5 件校验（可用 NORMAL 器械不足 6 件）', false, `normalIds=${normalIds.length}`)
  }
  if (S.maintenanceEquipment) {
    const ciBadEq = await m.post('/api/member/checkins', { venueId: S.equipVenue.id, durationMinutes: 30, intensity: 'MEDIUM', equipmentIds: [S.maintenanceEquipment.id] })
    check('打卡包含非 NORMAL 状态器械 → 400 + 中文', err(ciBadEq, 400), brief(ciBadEq))
  } else {
    soft('打卡非 NORMAL 器械校验（无 MAINTENANCE 器械）', false, '未取到维修中器械')
  }
  if (S.nonActiveVenue) {
    const ciBadVenue = await m.post('/api/member/checkins', { venueId: S.nonActiveVenue.id, durationMinutes: 30, intensity: 'MEDIUM' })
    check('打卡使用非 ACTIVE 场地 → 400 + 中文', err(ciBadVenue, 400), brief(ciBadVenue))
  } else {
    soft('打卡非 ACTIVE 场地校验（无维护中场地）', false, '未取到非 ACTIVE 场地')
  }

  // 有使用记录的器械不可删除
  if (S.equipUsedA?.id) {
    const eqUsedDel = await S.admin.delete(`/api/admin/equipment/${S.equipUsedA.id}`)
    check('删除已有使用记录的器械（打卡关联）被拒（409 + 中文提示“使用记录”）', conflict(eqUsedDel, /使用记录|无法删除|器械/), brief(eqUsedDel))
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 23-26 · 教练 coach01 主流程
// ═══════════════════════════════════════════════════════════════════════════
async function phase9Coach01() {
  const c = S.coach01
  const cid = S.coach01Id
  const cA = S.memberAClient

  setGroup('23. 教练 coach01 · 工作台 dashboard')
  const d0 = await c.get('/api/coach/dashboard')
  const d = data(d0)
  check('GET /api/coach/dashboard 成功且 data 为对象', ok(d0) && d && typeof d === 'object', brief(d0))
  if (!ok(d0) || !d) throw new Error('coach01 dashboard 不可用，教练端阶段中止')
  check('coach dashboard.stats 字段齐全且为非负数字', ['todaySessions', 'upcomingSessions', 'totalStudents', 'monthSessions', 'monthCompleted', 'monthStudentCheckins'].every((k) => typeof d.stats?.[k] === 'number' && d.stats[k] >= 0), JSON.stringify(d.stats))
  check('coach stats.totalStudents > 0 且 monthSessions > 0', d.stats?.totalStudents > 0 && d.stats?.monthSessions > 0, JSON.stringify(d.stats))
  check('coach todaySessions/upcomingSessions 为数组，元素为 BookingVO 且 coachId=本人', Array.isArray(d.todaySessions) && Array.isArray(d.upcomingSessions) && [...d.todaySessions, ...d.upcomingSessions].every((b) => b.bookingNo && ['CLASS', 'COACH'].includes(b.type) && b.status && b.memberName && b.startTime && b.endTime && b.coachId === cid), JSON.stringify({ today: d.todaySessions?.length, upcoming: d.upcomingSessions?.length }))
  check('coach upcomingSessions ≤5 且均为未来 CONFIRMED', Array.isArray(d.upcomingSessions) && d.upcomingSessions.length <= 5 && d.upcomingSessions.every((b) => b.status === 'CONFIRMED' && b.startTime > nowIso()), JSON.stringify(d.upcomingSessions?.map((b) => [b.type, b.startTime, b.status])))
  check('coach weeklySessions 为未来 7 天（升序、字段完整）', Array.isArray(d.weeklySessions) && d.weeklySessions.length === 7 && d.weeklySessions[0]?.date === TODAY && d.weeklySessions[6]?.date === shiftDate(TODAY, 6) && d.weeklySessions.every((x) => typeof x.date === 'string' && typeof x.label === 'string' && typeof x.count === 'number' && x.count >= 0) && d.weeklySessions.every((x, i) => i === 0 || d.weeklySessions[i - 1].date < x.date), JSON.stringify(d.weeklySessions))
  check('coach studentActivity ≤5 且字段完整（memberId/name/checkins/sessions）', Array.isArray(d.studentActivity) && d.studentActivity.length <= 5 && d.studentActivity.every((x) => x.memberId != null && x.name && typeof x.checkins === 'number' && typeof x.sessions === 'number'), JSON.stringify(d.studentActivity?.slice(0, 2)))
  check('coach recentRecords ≤4 且为 TrainingRecordVO（coachId=本人）', Array.isArray(d.recentRecords) && d.recentRecords.length <= 4 && d.recentRecords.every((r) => r.id != null && r.memberId != null && r.coachId === cid && r.trainingContent && r.recordDate), JSON.stringify(d.recentRecords?.map((r) => [r.id, r.memberName, r.recordDate])))

  setGroup('24. 教练 coach01 · 预约排期（类型/范围筛选）')
  const bAllR = await c.get('/api/coach/bookings?page=1&pageSize=10')
  check('GET /api/coach/bookings 分页结构正确', ok(bAllR) && isPage(data(bAllR)), brief(bAllR).slice(0, 300))
  const bAll = data(await c.get('/api/coach/bookings?scope=all&pageSize=100'))
  check('coach 全部预约非空且 coachId 均为 coach01（仅本人私教与所授团课）', Array.isArray(bAll?.items) && bAll.items.length >= 1 && bAll.items.every((b) => b.coachId === cid), JSON.stringify(bAll?.items?.slice(0, 5).map((b) => [b.id, b.type, b.coachId, b.coachName])))
  const bUp = data(await c.get('/api/coach/bookings?scope=upcoming&pageSize=100'))
  check('coach bookings scope=upcoming：均为未来 CONFIRMED 且 coachId=本人', Array.isArray(bUp?.items) && bUp.items.every((b) => b.status === 'CONFIRMED' && b.startTime >= nowIso() && b.coachId === cid), JSON.stringify(bUp?.items?.slice(0, 6).map((b) => [b.type, b.startTime, b.status])))
  const bTypeCoach = data(await c.get('/api/coach/bookings?type=COACH&scope=all&pageSize=100'))
  check('coach bookings type=COACH：全部为 COACH 且 coachId=本人', Array.isArray(bTypeCoach?.items) && bTypeCoach.items.length >= 1 && bTypeCoach.items.every((b) => b.type === 'COACH' && b.coachId === cid), JSON.stringify(bTypeCoach?.items?.slice(0, 3).map((b) => [b.id, b.type, b.coachId])))
  const bTypeClass = data(await c.get('/api/coach/bookings?type=CLASS&scope=all&pageSize=100'))
  check('coach bookings type=CLASS：全部为 CLASS 且 coachId=本人', Array.isArray(bTypeClass?.items) && bTypeClass.items.length >= 1 && bTypeClass.items.every((b) => b.type === 'CLASS' && b.coachId === cid), JSON.stringify(bTypeClass?.items?.slice(0, 3).map((b) => [b.id, b.type, b.coachId])))
  const bHist = data(await c.get('/api/coach/bookings?scope=history&pageSize=100'))
  check('coach bookings scope=history：均为已结束或非 CONFIRMED 状态', Array.isArray(bHist?.items) && bHist.items.every((b) => b.endTime < nowIso() || b.status !== 'CONFIRMED'), JSON.stringify(bHist?.items?.filter((b) => !(b.endTime < nowIso() || b.status !== 'CONFIRMED'))?.slice(0, 3)))

  setGroup('25. 教练 coach01 · 我的学员 / 学员详情 / 训练记录新增与删除')
  const stR = await c.get('/api/coach/students?page=1&pageSize=100')
  const st = data(stR)
  check('GET /api/coach/students 分页非空且 StudentVO 字段完整', ok(stR) && isPage(st) && st.total >= 1 && st.items.every((s) => s.memberId != null && s.memberNo && s.name && s.gender && s.phone && typeof s.checkinCount === 'number' && typeof s.coachSessions === 'number' && typeof s.classSessions === 'number' && typeof s.totalSessions === 'number'), brief(stR).slice(0, 500))
  check('StudentVO totalSessions = coachSessions + classSessions', Boolean(st?.items) && st.items.every((s) => s.totalSessions === s.coachSessions + s.classSessions), JSON.stringify(st?.items?.map((s) => [s.name, s.coachSessions, s.classSessions, s.totalSessions])?.slice(0, 4)))
  const student = st?.items?.[0]
  if (!student) throw new Error('coach01 学员列表为空，教练端阶段中止')
  const detR = await c.get(`/api/coach/students/${student.memberId}`)
  const det = data(detR)
  check('GET /api/coach/students/{memberId} 返回 {member, stats, bookings, checkins, trainingRecords}', ok(detR) && det?.member?.id === student.memberId && det?.member?.memberNo === student.memberNo && det?.stats && Array.isArray(det.bookings) && Array.isArray(det.checkins) && Array.isArray(det.trainingRecords), brief(detR).slice(0, 300))
  check('学员详情 stats 字段齐全，totalSessions = coachSessions + classSessions', Boolean(det?.stats) && ['totalCheckins', 'avgDuration', 'coachSessions', 'classSessions', 'totalSessions'].every((k) => typeof det.stats[k] === 'number') && det.stats.totalSessions === det.stats.coachSessions + det.stats.classSessions, JSON.stringify(det?.stats))
  check('学员详情 checkins ≤20 且 trainingRecords 属该学员', Array.isArray(det?.checkins) && det.checkins.length <= 20 && det.checkins.every((x) => x.memberId === student.memberId) && Array.isArray(det?.trainingRecords) && det.trainingRecords.every((r) => r.memberId === student.memberId), JSON.stringify({ checkins: det?.checkins?.length, records: det?.trainingRecords?.length }))
  check('学员详情 bookings 为本人预约', Array.isArray(det?.bookings) && det.bookings.every((b) => b.memberId === student.memberId), JSON.stringify(det?.bookings?.map((b) => [b.type, b.startTime, b.status])?.slice(0, 4)))

  const nonStudent = await c.get(`/api/coach/students/${S.memberA.id}`)
  check('教练查看非本人学员（QA 会员 A）详情被拒（403/404 + 中文）', err(nonStudent, [403, 404]) && !ok(nonStudent), brief(nonStudent))

  // 训练记录新增 → 列表 → 学员详情 → 删除
  const recBody = { memberId: student.memberId, recordDate: TODAY, trainingContent: `QA自动化训练记录 ${RUN}`, durationMinutes: 45, intensity: 'MEDIUM', notes: 'QA 自动化创建，测试后删除' }
  const trR = await c.post('/api/coach/training-records', recBody)
  const TR = data(trR)
  check('coach01 为学员新增训练记录成功（TrainingRecordVO 字段完整、教练姓名与登录一致、recordDate=今天）', ok(trR) && TR?.id != null && TR.memberId === student.memberId && TR.memberName === student.name && TR.memberNo === student.memberNo && TR.coachId === cid && TR.coachName === S.coach01Name && TR.recordDate === TODAY && TR.trainingContent === recBody.trainingContent && TR.durationMinutes === 45 && TR.intensity === 'MEDIUM' && TR.notes === recBody.notes && TR.createdAt, brief(trR))
  if (TR?.id) {
    const trListR = await c.get(`/api/coach/training-records${q({ memberId: student.memberId, pageSize: 100 })}`)
    const trList = data(trListR)
    check('教练训练记录列表（memberId 筛选）分页正确且包含新记录', ok(trListR) && isPage(trList) && trList.items.some((r) => r.id === TR.id) && trList.items.every((r) => r.memberId === student.memberId && r.coachId === cid), brief(trListR).slice(0, 400))
    const det2 = data(await c.get(`/api/coach/students/${student.memberId}`))
    check('学员详情 trainingRecords 包含新增训练记录', Boolean(det2?.trainingRecords?.some((r) => r.id === TR.id)), JSON.stringify(det2?.trainingRecords?.map((r) => r.id)))
    const delR = await c.delete(`/api/coach/training-records/${TR.id}`)
    check('coach01 删除自己新增的训练记录成功（data=null）', ok(delR) && data(delR) === null, brief(delR))
    const trList2 = data(await c.get(`/api/coach/training-records${q({ memberId: student.memberId, pageSize: 100 })}`))
    check('删除后训练记录列表不再包含该记录', Array.isArray(trList2?.items) && !trList2.items.some((r) => r.id === TR.id), JSON.stringify(trList2?.items?.map((r) => r.id)?.slice(0, 5)))
    const delAgain = await c.delete(`/api/coach/training-records/${TR.id}`)
    soft('重复删除训练记录被拒（400/404/409 + 中文）', err(delAgain, [400, 404, 409]), brief(delAgain))
  }
  const trFuture = await c.post('/api/coach/training-records', { ...recBody, recordDate: dayDate(1), trainingContent: `QA未来训练记录-${RUN}` })
  check('训练记录日期晚于今天 → 400 + 中文', err(trFuture, 400), brief(trFuture))
  const trShort = await c.post('/api/coach/training-records', { ...recBody, durationMinutes: 5, trainingContent: `QA过短训练记录-${RUN}` })
  check('训练记录时长 5 分钟（<15）→ 400 + 中文', err(trShort, 400), brief(trShort))
  const trNonStudent = await c.post('/api/coach/training-records', { ...recBody, memberId: S.memberA.id, trainingContent: `QA非学员训练记录-${RUN}` })
  check('为非本人学员新增训练记录被拒（400/403/404 + 中文）', err(trNonStudent, [400, 403, 404]) && !ok(trNonStudent), brief(trNonStudent))
  const trEmpty = await c.post('/api/coach/training-records', { ...recBody, trainingContent: '   ' })
  check('训练记录内容为空 → 400 + 中文', err(trEmpty, 400), brief(trEmpty))

  setGroup('26. 教练 coach01 · 可约时段（新增/重叠/已预约不可删/删除）')
  const slotsAllR = await c.get('/api/coach/slots?scope=all')
  const slotsAll = data(slotsAllR) || []
  check('GET /api/coach/slots?scope=all 返回数组且 SlotVO 字段完整', ok(slotsAllR) && Array.isArray(slotsAll) && slotsAll.length >= 1 && slotsAll.every((s) => s.id != null && s.coachId === cid && s.startTime && s.endTime && ['AVAILABLE', 'BOOKED'].includes(s.status) && 'bookingId' in s && 'memberName' in s), brief(slotsAllR).slice(0, 400))
  check('coach01 slots 按开始时间升序', slotsAll.every((s, i) => i === 0 || slotsAll[i - 1].startTime <= slotsAll[i].startTime), JSON.stringify(slotsAll.slice(0, 4).map((s) => s.startTime)))
  const upSlotsR = await c.get('/api/coach/slots')
  const upSlots = data(upSlotsR) || []
  check('GET /api/coach/slots 默认 scope=upcoming（endTime>=now）', ok(upSlotsR) && Array.isArray(upSlots) && upSlots.every((s) => s.endTime >= nowIso()), brief(upSlotsR).slice(0, 300))

  // 种子中若有未来 BOOKED 时段 → 直接验证不可删除
  const seedBooked = slotsAll.find((s) => s.status === 'BOOKED' && s.startTime > nowIso())
  if (seedBooked) {
    const delBlocked = await c.delete(`/api/coach/slots/${seedBooked.id}`)
    check('coach01 删除种子数据中“已被预约”的时段 → 400/409 + 中文提示', err(delBlocked, [400, 409]) && /已被预约|已预约|无法|不可|占用|取消|BOOKED/.test(delBlocked.json.message || ''), brief(delBlocked))
    const still = (data(await c.get('/api/coach/slots?scope=all')) || []).find((s) => s.id === seedBooked.id)
    check('删除被拒后该种子已预约时段仍存在且为 BOOKED', still?.status === 'BOOKED', JSON.stringify(still))
  } else {
    soft('coach01 种子数据存在未来 BOOKED 时段（用于已预约不可删校验）', false, '未找到；由下方 A 新预约后覆盖')
  }

  // 计算 coach01 与 A 均空闲的 60 分钟窗口（用于新增时段 + A 预约 + 删除校验）
  const allUpClasses = data(await S.admin.get('/api/admin/classes?scope=upcoming&pageSize=100'))?.items || []
  const c1Classes = allUpClasses.filter((x) => x.coachId === cid)
  const c1Bookings = (data(await c.get('/api/coach/bookings?scope=all&pageSize=100'))?.items || []).filter((b) => b.type === 'COACH' && b.status === 'CONFIRMED' && b.endTime >= nowIso())
  const c1Busy = [...c1Classes.map((x) => [new Date(x.startTime).getTime(), new Date(x.endTime).getTime()]), ...c1Bookings.map((b) => [new Date(b.startTime).getTime(), new Date(b.endTime).getTime()]), ...slotsAll.map((s) => [new Date(s.startTime).getTime(), new Date(s.endTime).getTime()])]
  const aBookingsAdmin = data(await S.admin.get(`/api/admin/bookings${q({ keyword: S.memberA.memberNo, status: 'CONFIRMED', scope: 'upcoming', pageSize: 100 })}`))?.items || []
  const aBusy = aBookingsAdmin.map((b) => [new Date(b.startTime).getTime(), new Date(b.endTime).getTime()])
  let freeWindow = null
  outer: for (let dd = 1; dd <= 6 && !freeWindow; dd++) {
    for (let hh = 8; hh <= 19; hh++) {
      for (const mm of [0, 30]) {
        const s = addDays(startOfDay(NOW), dd)
        s.setHours(hh, mm, 0, 0)
        const e = new Date(s.getTime() + 60 * 60 * 1000)
        if (s.getTime() <= Date.now() + 15 * 60 * 1000) continue
        const overlaps = (list) => list.some(([a, b]) => s.getTime() < b && e.getTime() > a)
        if (!overlaps(c1Busy) && !overlaps(aBusy)) {
          freeWindow = { start: dateTimeStr(s), end: dateTimeStr(e) }
          break outer
        }
      }
    }
  }

  if (freeWindow) {
    const s1r = await c.post('/api/coach/slots', { startTime: freeWindow.start, endTime: freeWindow.end, note: `QA coach01 时段 ${RUN}` })
    const S1 = data(s1r)
    check('coach01 新增可约时段 S1 成功（AVAILABLE、coachId=本人、时间/备注回显）', ok(s1r) && S1?.id != null && S1.coachId === cid && S1.startTime === freeWindow.start && S1.endTime === freeWindow.end && S1.status === 'AVAILABLE' && S1.note === `QA coach01 时段 ${RUN}` && S1.bookingId == null && S1.memberName == null, brief(s1r))
    if (S1?.id) {
      const inAll = (data(await c.get('/api/coach/slots?scope=all')) || []).find((s) => s.id === S1.id)
      check('新增时段 S1 出现在 coach01 可约列表（AVAILABLE）', inAll?.status === 'AVAILABLE', JSON.stringify(inAll))
      const s2r = await c.post('/api/coach/slots', { startTime: addMinutes(freeWindow.start, 30), endTime: addMinutes(freeWindow.end, 30), note: `QA coach01 重叠时段 ${RUN}` })
      check('coach01 新增与 S1 重叠的时段（+30 分钟）→ 409 + 中文提示含“重叠/冲突/已有”', conflict(s2r, /重叠|冲突|已有|时段/), brief(s2r))
      const ab = await cA.post('/api/member/coach-bookings', { slotId: S1.id, focus: 'QA coach01 学员验证' })
      const ABS = data(ab)
      check('会员 A 预约 coach01 时段 S1 成功（成为 coach01 的学员）', ok(ab) && ABS?.id != null && ABS.type === 'COACH' && ABS.status === 'CONFIRMED' && ABS.coachId === cid && ABS.memberId === S.memberA.id && ABS.coachName === S.coach01Name, brief(ab))
      if (ABS?.id) {
        const delBlocked = await c.delete(`/api/coach/slots/${S1.id}`)
        check('coach01 删除已被 A 预约的时段 S1 被拒（400/409 + 中文提示“已被预约/无法删除”）', err(delBlocked, [400, 409]) && /已被预约|已预约|无法|不可|占用|取消|BOOKED/.test(delBlocked.json.message || ''), brief(delBlocked))
        const still = (data(await c.get('/api/coach/slots?scope=all')) || []).find((s) => s.id === S1.id)
        check('被拒后 S1 仍为 BOOKED，memberName=A、bookingId=预约 id', still?.status === 'BOOKED' && still?.memberName === S.memberA.name && still?.bookingId === ABS.id, JSON.stringify(still))
        const aCancel = await cA.post(`/api/member/coach-bookings/${ABS.id}/cancel`)
        check('A 取消 S1 私教预约成功，时段恢复 AVAILABLE', ok(aCancel) && (data(await c.get('/api/coach/slots?scope=all')) || []).find((s) => s.id === S1.id)?.status === 'AVAILABLE', brief(aCancel))
        const delOk = await c.delete(`/api/coach/slots/${S1.id}`)
        check('coach01 在预约取消后删除 S1 成功（data=null）', ok(delOk) && data(delOk) === null, brief(delOk))
        const gone = (data(await c.get('/api/coach/slots?scope=all')) || []).find((s) => s.id === S1.id)
        check('删除后 S1 不再出现在可约列表', !gone, JSON.stringify(gone))
      }
    }
  } else {
    soft('coach01 与会员 A 存在共同空闲的未来 60 分钟窗口', false, '未找到可用窗口，跳过 coach01 新时段联动')
  }

  // 若前面没有种子 BOOKED，验证由 A 新预约流程已覆盖；此处补充 coach01 直接删除空时段
  const s3r = await c.post('/api/coach/slots', { startTime: dayAt(8, '11:00'), endTime: dayAt(8, '12:00'), note: `QA coach01 可删除时段 ${RUN}` })
  const S3 = data(s3r)
  if (ok(s3r) && S3?.id) {
    const del3 = await c.delete(`/api/coach/slots/${S3.id}`)
    check('coach01 新增并直接删除未预约时段 S3 成功（data=null）', ok(del3) && data(del3) === null && !(data(await c.get('/api/coach/slots?scope=all')) || []).some((s) => s.id === S3.id), brief(del3))
  } else {
    check('coach01 新增未预约时段 S3 成功（用于直接删除）', false, brief(s3r))
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 27 · 收尾：一致性、清理与交付状态
// ═══════════════════════════════════════════════════════════════════════════
async function phase10CleanupAndConsistency() {
  setGroup('27. 收尾一致性 / 清理 / 服务保持运行')
  const A = S.memberA
  const B = S.memberB
  const V1 = S.venueV1
  const V2 = S.venueV2

  // 总览 / 分析口径的最终核对
  const finalDash = data(await S.admin.get('/api/admin/dashboard'))
  if (finalDash?.stats && S.dashBefore?.stats) {
    check('收尾：管理员 dashboard.totalMembers ≥ 基线 + 2（新增 QA 会员 A/B）', finalDash.stats.totalMembers >= S.dashBefore.stats.totalMembers + 2, `${S.dashBefore.stats.totalMembers}→${finalDash.stats.totalMembers}`)
    if (S.m1001CheckinId) check('收尾：管理员 dashboard.stats.todayCheckins ≥ 基线 + 1（M1001 打卡）', finalDash.stats.todayCheckins >= S.dashBefore.stats.todayCheckins + 1, `${S.dashBefore.stats.todayCheckins}→${finalDash.stats.todayCheckins}`)
    check('收尾：dashboard 月利润 = 月营收 - 月支出', Math.abs(finalDash.stats.monthProfit - (finalDash.stats.monthRevenue - finalDash.stats.monthExpense)) < 0.01, JSON.stringify(finalDash.stats))
  }
  const finalA30 = data(await S.admin.get('/api/admin/analytics?days=30'))
  if (finalA30?.overview && S.analytics30Before?.overview) {
    check('收尾：analytics 30 天 overview.newMembers ≥ 基线 + 2', finalA30.overview.newMembers >= S.analytics30Before.overview.newMembers + 2, `${S.analytics30Before.overview.newMembers}→${finalA30.overview.newMembers}`)
    if (S.m1001CheckinId) check('收尾：analytics 30 天 overview.totalCheckins ≥ 基线 + 1', finalA30.overview.totalCheckins >= S.analytics30Before.overview.totalCheckins + 1, `${S.analytics30Before.overview.totalCheckins}→${finalA30.overview.totalCheckins}`)
    check('收尾：analytics 30 天 profit = income - expense', Math.abs(finalA30.overview.profit - (finalA30.overview.income - finalA30.overview.expense)) < 0.01, JSON.stringify(finalA30.overview))
  }

  // M1001 资料已恢复
  if (S.m1001ProfileOriginal) {
    const orig = S.m1001ProfileOriginal
    const cur = data(await S.m1001.get('/api/member/profile'))
    check('收尾：M1001 个人资料已恢复为测试前原值（email/emergencyContact/notes/phone/name）', cur?.email === (orig.email ?? null) && cur?.emergencyContact === (orig.emergencyContact ?? null) && cur?.notes === (orig.notes ?? null) && cur?.phone === orig.phone && cur?.name === orig.name, JSON.stringify({ orig: { email: orig.email, ec: orig.emergencyContact, notes: orig.notes }, cur: cur && { email: cur.email, ec: cur.emergencyContact, notes: cur.notes } }))
  }

  // 缴费统计：待支付应回到基线附近（我们创建的 PENDING 均已确认/取消）
  const finalPayStats = data(await S.admin.get('/api/admin/payments/stats'))
  if (S.payStatsInitial && finalPayStats) {
    soft('收尾：pendingCount 回到验收前水平（本次创建的待支付均已确认/取消）', finalPayStats.pendingCount <= S.payStatsInitial.pendingCount, `initial=${S.payStatsInitial.pendingCount} final=${finalPayStats.pendingCount}`)
  }

  // 清理本轮创建的 QA 课程 / 时段
  if (A) {
    const leftoverClasses = data(await S.admin.get(`/api/admin/classes${q({ keyword: RUN, pageSize: 100 })}`))
    check('清理：本轮创建的 QA 课程均已删除/清理（keyword=RUN 无残留）', (leftoverClasses?.total ?? 0) === 0, JSON.stringify(leftoverClasses?.items?.map((c) => [c.id, c.name]))?.slice(0, 400))
  }

  // 清理 V1/V2：现在应无排期课程 → 可停用、可删除
  if (V1) {
    const vbody = { name: V1.name, type: V1.type, location: V1.location, capacity: V1.capacity, openTime: '06:00', closeTime: '23:00', description: V1.description }
    const setMaint = await S.admin.put(`/api/admin/venues/${V1.id}`, { ...vbody, status: 'MAINTENANCE' })
    check('清理：课程清空后场地 V1 可改为维护中（200）', ok(setMaint) && data(setMaint)?.status === 'MAINTENANCE', brief(setMaint))
    const setActive = await S.admin.put(`/api/admin/venues/${V1.id}`, { ...vbody, status: 'ACTIVE' })
    check('清理：场地 V1 恢复为 ACTIVE（200）', ok(setActive) && data(setActive)?.status === 'ACTIVE', brief(setActive))
    const delV1 = await S.admin.delete(`/api/admin/venues/${V1.id}`)
    check('清理：无课程/器械引用的场地 V1 可删除（data=null）', ok(delV1) && data(delV1) === null, brief(delV1))
  }
  if (V2) {
    const delV2 = await S.admin.delete(`/api/admin/venues/${V2.id}`)
    check('清理：无课程/器械引用的场地 V2 可删除（data=null）', ok(delV2) && data(delV2) === null, brief(delV2))
  }

  // 清理由本轮创建的 QA 教练（如有业务记录被拒属预期，仅记录）
  const cleanupNotes = []
  for (const [label, row] of [['C1', S.coachC1Row], ['C2', S.coachC2Row]]) {
    if (!row?.id) continue
    const rr = await S.admin.delete(`/api/admin/coaches/${row.id}`)
    if (ok(rr)) {
      cleanupNotes.push(`QA 教练 ${label}（${row.name}，id=${row.id}）已清理`)
    } else {
      // 有业务记录不可删（符合契约）→ 置为停用，避免 QA 教练出现在会员端“私教预约”列表
      const off = await S.admin.patch(`/api/admin/coaches/${row.id}/status`, { status: 'INACTIVE' })
      cleanupNotes.push(`QA 教练 ${label}（${row.name}，id=${row.id}）保留为离职/停用（DELETE HTTP ${rr.status} ${rr.json?.message || ''}；PATCH INACTIVE HTTP ${off.status}）`)
    }
  }
  // 清理由本轮创建/复用的 C2 时段（若还有残留）
  if (S.coachC2) {
    const c2slots = data(await S.coachC2.get('/api/coach/slots?scope=all')) || []
    for (const s of c2slots.filter((x) => String(x.note || '').includes(RUN))) {
      const rr = await S.coachC2.delete(`/api/coach/slots/${s.id}`)
      cleanupNotes.push(`C2 残留时段 ${s.id} 删除：HTTP ${rr.status}`)
    }
  }
  const coach01LeftSlots = (data(await S.coach01.get('/api/coach/slots?scope=all')) || []).filter((s) => String(s.note || '').includes(RUN))
  if (coach01LeftSlots.length) {
    for (const s of coach01LeftSlots) {
      const rr = await S.coach01.delete(`/api/coach/slots/${s.id}`)
      cleanupNotes.push(`coach01 残留时段 ${s.id} 删除：HTTP ${rr.status}`)
    }
  }
  const c2Left = S.coachC2 ? (data(await S.coachC2.get('/api/coach/slots?scope=all')) || []).filter((s) => String(s.note || '').includes(RUN)) : []
  check('清理：本轮创建的 QA 可约时段均已删除/清理', c2Left.length === 0 && coach01LeftSlots.length === 0, JSON.stringify([...c2Left, ...coach01LeftSlots].map((s) => [s.id, s.note])))
  for (const n of cleanupNotes) note(n)

  // 保留资源说明
  note(`保留的 QA 资源：会员 A=${A?.memberNo}/id=${A?.id}、B=${B?.memberNo}/id=${B?.id}（已有业务记录不可删）；QA 测试套餐 id=${S.qaPlan?.id}（已有售出记录）；QA 器械区 id=${S.equipVenue?.id} 及两件已使用器械（已有关联打卡）。`)
  note(`运行标识 ${RUN}：查询 QA 数据可用 keyword=${RUN} 或姓名中的 “QA测试”。`)

  // 服务保持运行
  try {
    const h = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(5000) })
    check('收尾：8081 后端健康检查仍为 200（未停止服务）', h.status === 200)
  } catch {
    check('收尾：8081 后端健康检查仍为 200（未停止服务）', false, '健康检查连接失败')
  }
  let front = null
  try {
    const fr = await fetch('http://localhost:5173/', { signal: AbortSignal.timeout(5000) })
    front = fr.status
  } catch {
    front = 0
  }
  check('收尾：5173 前端开发服务器仍可访问（200）', front === 200, `frontend HTTP ${front}`)
}

// ==== MAIN ====
async function main() {
  console.log('══════════════════════════════════════════════════════════════════════')
  console.log(' 跃动健身 YUE FITNESS · API 冒烟验收（独立 QA）')
  console.log(` 后端: ${BASE}    运行标识: ${RUN}    本地时间: ${dateTimeStr(NOW)}`)
  console.log('══════════════════════════════════════════════════════════════════════')
  const started = Date.now()

  // 健康检查（可选等待）
  const waitSec = Number(process.env.QA_WAIT_HEALTH || 0)
  const deadline = Date.now() + (Number.isFinite(waitSec) && waitSec > 0 ? waitSec * 1000 : 0)
  let healthy = false
  for (;;) {
    try {
      const res = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(4000) })
      if (res.status === 200) {
        healthy = true
        break
      }
    } catch {
      /* retry */
    }
    if (Date.now() >= deadline) break
    await new Promise((rs) => setTimeout(rs, 3000))
  }
  if (!healthy) {
    console.error(`\n[FATAL] 后端健康检查不可用：${BASE}/api/health（请确认 gym-server 已在 8081 启动）`)
    RESULTS.push({ group: '0. 健康检查与认证（三角色 / 未登录 / 跨角色 / 退出）', name: 'GET /api/health 返回 200，data.status=UP，time 为 ISO 本地时间', status: 'FAIL', detail: '后端健康检查不可用（连接失败）' })
    finish(started, reportPath, 1)
    return
  }

  const phases = [
    ['0. 健康检查与认证', phase0HealthAndAuth],
    ['1-3. 管理员总览、数据洞察与各模块 GET', phase1AdminReads],
    ['4. 账号状态与登录限制', phase2AuthRestrictions],
    ['5. 管理员 · 会员 CRUD', phase3MemberCrud],
    ['6. 管理员 · 教练 CRUD', phase4CoachCrud],
    ['7-9. 管理员 · 套餐/场地/器械/收支 CRUD', phase5PlansVenuesEquipmentFinance],
    ['10-12. 缴费 / 开卡 / 退款 / 待支付', phase6Payments],
    ['13-17. 排课冲突 / 团课预约 / 满员并发 / 私教时段', phase7ClassesAndConflicts],
    ['18-22. 会员 M1001 主流程', phase8M1001],
    ['23-26. 教练 coach01 主流程', phase9Coach01],
    ['27. 收尾一致性 / 清理 / 服务保持运行', phase10CleanupAndConsistency],
  ]
  for (const [, fn] of phases) {
    try {
      if (fn) await fn()
    } catch (err) {
      check(`阶段执行未中断（异常：${err?.message || err}）`, false, String(err?.stack || err).slice(0, 1200))
    }
  }
  finish(started, reportPath)
}

function finish(started, reportFile, forcedExit) {
  const pass = RESULTS.filter((x) => x.status === 'PASS').length
  const fail = RESULTS.filter((x) => x.status === 'FAIL').length
  const warn = RESULTS.filter((x) => x.status === 'WARN').length
  const total = RESULTS.length
  const elapsed = ((Date.now() - started) / 1000).toFixed(1)
  console.log('\n══════════════════════════════════════════════════════════════════════')
  console.log(` 汇总：共 ${total} 项 → PASS ${pass} / FAIL ${fail} / WARN ${warn}    用时 ${elapsed}s    运行标识 ${RUN}`)
  if (fail) {
    console.log(' 失败项：')
    for (const x of RESULTS.filter((i) => i.status === 'FAIL')) console.log(`  ✗ [${x.group}] ${x.name}\n      ${String(x.detail).slice(0, 500)}`)
  }
  if (warn) {
    console.log(' 警告项（不影响退出码）：')
    for (const x of RESULTS.filter((i) => i.status === 'WARN')) console.log(`  ! [${x.group}] ${x.name}\n      ${String(x.detail).slice(0, 500)}`)
  }
  if (NOTES.length) {
    console.log(' 备注：')
    for (const n of NOTES) console.log(`  · ${n}`)
  }
  console.log(` 结论：${fail ? '存在 FAIL，不可交付' : '全部断言通过' + (warn ? `（${warn} 项 WARN 见上）` : '')}`)
  console.log('══════════════════════════════════════════════════════════════════════')

  if (reportFile) {
    try {
      writeFileSync(
        reportFile,
        JSON.stringify(
          {
            run: RUN,
            base: BASE,
            startedAt: new Date(started).toISOString(),
            finishedAt: new Date().toISOString(),
            elapsedSeconds: Number(elapsed),
            summary: { total, pass, fail, warn },
            results: RESULTS,
            notes: NOTES,
          },
          null,
          2,
        ),
        'utf8',
      )
      console.log(` 报告已写入：${reportFile}`)
    } catch (e) {
      console.error(`[WARN] 写入 JSON 报告失败：${e?.message || e}`)
    }
  }
  process.exitCode = forcedExit ?? (fail ? 1 : 0)
}

main().catch((e) => {
  console.error('[FATAL] 冒烟脚本未捕获异常：', e)
  process.exitCode = 1
})
