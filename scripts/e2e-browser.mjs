#!/usr/bin/env node
/**
 * 健身房管理系统 · 浏览器 E2E 验收（独立 QA）
 * ---------------------------------------------------------------------------
 * 同时覆盖桌面折叠侧栏、移动端抽屉和三个角色的业务流程。
 * 运行：node scripts/e2e-browser.mjs
 * 依赖：根部 playwright-core + 本机 Chrome（C:\Program Files\Google\Chrome\Application\chrome.exe）
 * 环境：GYM_WEB_BASE=http://localhost:5173、GYM_API_BASE=http://localhost:8081、CHROME_PATH 可覆盖。
 *
 * 覆盖：
 *  - 登录页：会员主入口、教练与管理员切换、空表单登录、会员注册入口、登录/退出、未登录/跨角色路由守卫
 *  - 设计回归：主题颜色、导航选中态、菜单图标、手机导航与页面宽度
 *  - 管理员 14 页全部打开：顶栏标题、非占位、无 console error/pageerror/5xx/非预期 4xx、无横向溢出；
 *    dashboard/analytics 报表 有数据并切换 7/30/90 天；
 *  - 运营闭环：新增会员（账号/初始密码提示）→ 线下现金缴费开卡 → 待支付订单确认收款开卡 → 退款；
 *    新会员卡在已发行会员卡中冻结/解冻；
 *  - 课程：新增成功 → 同教练/场地时间重叠 409（弹窗保留、中文提示、未落库）→ 取消 → 删除；
 *  - 会员/教练/套餐/场地/器械/支出：新增/编辑/删除/状态（按页面实际能力）；
 *  - 会员 M1001：首页 → 买卡（模拟支付、不产生真实扣款）→ 课程预约 → 取消 → 私教预约 → 取消 →
 *    健身打卡（场地/时长/强度/器械/备注）→ 资料改后恢复；检查已预约/时间冲突/已满标签；
 *  - 意见反馈：会员提交 → 管理员按关键词查询、查看并回复 → 会员看到回复；
 *  - 教练 coach01：工作台（报表）→ 预约排期 → 学员详情 → 新增训练记录 → 删除 → 可约时段新增/删除；
 *  - 移动端 390×844：登录页、会员首页、课程页，无横向溢出；
 *  - 末尾汇总 console error / pageerror / 5xx / 非预期 4xx / 预期 409；截图 27–42 张。
 *
 * 写操作落在本次运行新建的独立资源或可恢复的既有记录上；不重置数据库、不停止服务。
 * 截图输出 docs/screenshots/e2e/e2e-XX-*.png；结果输出 docs/screenshots/e2e/e2e-report.json。
 */
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

function trimTrailingSlashes(url) {
  let end = url.length
  while (end > 0 && url[end - 1] === '/') end--
  return url.slice(0, end)
}

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const SHOTS = join(ROOT, 'docs', 'screenshots', 'e2e')
const REPORT_PATH = join(SHOTS, 'e2e-report.json')
const BASE = trimTrailingSlashes(process.env.GYM_WEB_BASE || 'http://localhost:5173')
const API = trimTrailingSlashes(process.env.GYM_API_BASE || 'http://localhost:8081')
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const RUN = `e2e${Date.now().toString(36).slice(-5)}`
const SUF = Date.now().toString(36).slice(-4).toUpperCase()
const PHONE_A = `199${String(Date.now()).slice(-8)}`
const PHONE_B = `198${String(Date.now()).slice(-8)}`
const PHONE_C = `197${String(Date.now()).slice(-8)}`

const DESKTOP = { width: 1440, height: 960 }
const MOBILE = { width: 390, height: 844 }

// ───────────────────────── 结果记录 ─────────────────────────
const RESULTS = []
let currentGroup = '初始化'
function setGroup(name) {
  currentGroup = name
  console.log(`\n── ${name} ──`)
}
function check(name, cond, detail = '') {
  const pass = Boolean(cond)
  RESULTS.push({ group: currentGroup, name, status: pass ? 'PASS' : 'FAIL', detail: pass ? '' : String(detail ?? '').slice(0, 900) })
  if (pass) console.log(`  [PASS] ${name}`)
  else console.log(`  [FAIL] ${name}\n         ↳ ${String(detail ?? '').slice(0, 800)}`)
  return pass
}
const SHOTS_LIST = []
const NOTES = []

// ───────────────────────── 浏览器错误采集 ─────────────────────────
const consoleErrors = []
const pageErrors = []
const serverErrors = []
const unexpected4xx = []
const expected4xxSeen = []
let expecting4xx = 0

function watchPage(page, tag) {
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const t = m.text()
    if (/Failed to load resource.*status of 4\d\d/i.test(t)) return // 4xx 由 response 监听统一归类
    consoleErrors.push(`[${tag}] ${t.slice(0, 320)}`)
  })
  page.on('pageerror', (e) => pageErrors.push(`[${tag}] ${String(e?.stack || e).slice(0, 500)}`))
  page.on('response', (res) => {
    const s = res.status()
    if (s < 400) return
    const req = res.request()
    const info = `[${tag}] ${s} ${req.method()} ${res.url().replace(BASE, '').replace(API, '')}`
    if (s >= 500) serverErrors.push(info)
    else if (s === 401 && req.url().includes('/api/auth/me')) expected4xxSeen.push(info + '（退出后会话探活）')
    else if (expecting4xx > 0) expected4xxSeen.push(info)
    else unexpected4xx.push(info)
  })
}

/** 在回调内发生的 4xx 视为预期（如排课冲突 409）；回调需等到错误提示出现后再返回 */
async function withExpected4xx(fn) {
  expecting4xx += 1
  try {
    return await fn()
  } finally {
    expecting4xx -= 1
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()

// ───────────────────────── 通用 UI 辅助 ─────────────────────────
const pad2 = (n) => String(n).padStart(2, '0')
function fmtPicker(ms) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}
function dateStr(ms) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}
const addMinutes = (ms, m) => ms + m * 60000

async function shot(page, name, { fullPage = false } = {}) {
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(SHOTS, name), animations: 'disabled', fullPage })
  SHOTS_LIST.push(name)
  await page.waitForTimeout(420)
}

async function goto(page, path, { settle = 1000 } = {}) {
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 25000 })
  await page.waitForLoadState('networkidle', { timeout: 9000 }).catch(() => {})
  await page.waitForTimeout(settle)
}

async function pageText(page) {
  return clean(await page.locator('body').innerText())
}

async function noHScroll(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
}

async function layoutStats(page) {
  return page.evaluate(() => {
    const doc = document.documentElement
    const main = document.querySelector('.role-main')
    const page = document.querySelector('.role-main .page')
    return {
      overflow: doc.scrollWidth - doc.clientWidth,
      mainOverflow: main ? main.scrollWidth - main.clientWidth : 0,
      pageOverflow: page ? page.scrollWidth - page.clientWidth : 0,
      mainWidth: main ? Math.round(main.getBoundingClientRect().width) : 0,
    }
  })
}

function reportRows(page, kind) {
  return page.locator(`[data-report="${kind}"]:visible .el-table__row`)
}

async function moreAction(page, row, name) {
  await rowButton(row, '更多').click()
  await page.getByRole('menuitem', { name, exact: true }).click()
}

async function apiGet(page, path) {
  return page.evaluate(async (p) => {
    try {
      const r = await fetch(p, { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      const text = await r.text()
      let body = null
      try {
        body = JSON.parse(text)
      } catch {
        /* ignore */
      }
      return { status: r.status, body, text: text.slice(0, 300) }
    } catch (e) {
      return { status: 0, body: null, text: String(e) }
    }
  }, path)
}

const loginRoles = { 会员: 'MEMBER', 教练: 'COACH', 管理员: 'ADMIN' }

async function selectLoginRole(page, label) {
  const role = loginRoles[label]
  const card = page.locator('.login-card')
  await card.waitFor({ state: 'visible', timeout: 8000 })
  if (await card.getAttribute('data-role') !== role) {
    await page.locator(`button[data-login-role="${role}"]`).click({ timeout: 5000 })
  }
  await page.locator(`.login-card[data-role="${role}"] .login-title`).waitFor({ state: 'visible', timeout: 5000 })
}

/** 会员默认直接登录，其他身份先切换入口。 */
async function login(page, roleLabel, account) {
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle', { timeout: 9000 }).catch(() => {})
  await selectLoginRole(page, roleLabel)
  const inputs = page.locator('.login-form input')
  const prefilled = await inputs.nth(0).inputValue()
  if (prefilled !== account) await inputs.nth(0).fill(account)
  await inputs.nth(1).fill('123456')
  await page.locator('.login-button').click({ timeout: 6000 })
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15000 })
  await page.waitForLoadState('networkidle', { timeout: 9000 }).catch(() => {})
  await page.waitForTimeout(1000)
}

/** 通过账户菜单“退出登录”并确认 ElMessageBox（默认确定按钮） */
async function logout(page) {
  await page.locator('.user-menu').click()
  await page.locator('.role-logout').click()
  const box = page.locator('.el-message-box:visible').last()
  await box.waitFor({ state: 'visible', timeout: 6000 })
  const text = clean(await box.innerText())
  const btn = box.getByRole('button', { name: '确定', exact: true })
  if (await btn.count()) await btn.click()
  else await box.locator('.el-message-box__btns .el-button--primary').click()
  await page.waitForURL('**/login', { timeout: 10000 })
  await page.waitForTimeout(600)
  return text
}

/** 等待 toast（ElMessage）；超时返回 '' 而不是抛错 */
async function toastText(page, re, timeout = 7000) {
  try {
    const msg = page.locator('.el-message').filter({ hasText: re }).last()
    await msg.waitFor({ state: 'visible', timeout })
    return clean(await msg.innerText())
  } catch {
    return ''
  }
}

/** 确认弹窗：优先按按钮文字精确匹配，否则点主按钮 */
async function confirmBox(page, buttonText, { timeout = 7000 } = {}) {
  const box = page.locator('.el-message-box:visible').last()
  await box.waitFor({ state: 'visible', timeout })
  await page.waitForTimeout(250)
  const text = clean(await box.innerText())
  let btn = buttonText ? box.getByRole('button', { name: buttonText, exact: true }) : null
  if (!btn || !(await btn.count())) {
    btn = box.getByRole('button', { name: '确定', exact: true })
  }
  if (!(await btn.count())) btn = box.locator('.el-message-box__btns .el-button--primary').last()
  await btn.click()
  await page.waitForTimeout(550)
  return text
}

async function visibleDialog(page, titleRe) {
  const all = page.locator('.el-dialog:visible')
  if (titleRe) {
    const dlg = all.filter({ hasText: titleRe }).last()
    await dlg.waitFor({ state: 'visible', timeout: 7000 })
    await page.waitForTimeout(300)
    return dlg
  }
  const dlg = all.last()
  await dlg.waitFor({ state: 'visible', timeout: 7000 })
  await page.waitForTimeout(300)
  return dlg
}

async function closeDialog(page) {
  const dlg = page.locator('.el-dialog:visible').last()
  if (await dlg.count()) {
    const cancel = dlg.getByRole('button', { name: /^取消$/ }).first()
    if (await cancel.count()) await cancel.click()
    else await dlg.locator('.el-dialog__headerbtn').click()
    await page.waitForTimeout(450)
  }
}

/** 在弹窗/表单 scope 内按 label 找 el-form-item */
function formItem(scope, label) {
  return scope
    .locator('.el-form-item')
    .filter({ has: scope.page().locator('.el-form-item__label', { hasText: label }) })
    .first()
}

/** 在表单项内填普通 input / textarea / el-input-number */
async function fillFormItem(scope, label, value) {
  const item = formItem(scope, label)
  const input = item.locator('input:not([type=hidden]), textarea').first()
  await input.click({ timeout: 5000 }).catch(() => {})
  await input.fill(String(value))
  await input.press('Tab').catch(() => {})
  await scope.page().waitForTimeout(200)
  return item
}

/** 点击 el-select 并按选项文字选择（支持 filterable 远程/本地搜索） */
async function pickSelect(page, scope, label, optionText, { search = false, timeout = 6000 } = {}) {
  const item = formItem(scope, label)
  const wrapper = item.locator('.el-select__wrapper').first()
  const trigger = (await wrapper.count()) ? wrapper : item.locator('.el-select').first()
  await trigger.click()
  await page.waitForTimeout(320)
  if (search) {
    const input = item.locator('input').first()
    if (await input.count()) {
      await input.fill(optionText)
      await page.waitForTimeout(650)
    }
  }
  const dd = page.locator('.el-select-dropdown:visible').last()
  await dd.waitFor({ state: 'visible', timeout: 4000 }).catch(() => {})
  const opt = dd.locator('.el-select-dropdown__item').filter({ hasText: optionText }).first()
  await opt.waitFor({ state: 'visible', timeout })
  await opt.click()
  await page.waitForTimeout(420)
}

/** 在 el-date-picker 中输入 “YYYY-MM-DD HH:mm” 并回车确认 */
async function setDateTime(page, scope, label, display) {
  const item = formItem(scope, label)
  const input = item.locator('input').first()
  await input.click()
  await page.waitForTimeout(350)
  await input.fill(display)
  await page.waitForTimeout(200)
  await input.press('Enter')
  await page.waitForTimeout(500)
  // 点一下弹窗标题让日期面板失焦收起
  await scope.locator('.el-dialog__header').click({ position: { x: 20, y: 10 } }).catch(() => {})
  await page.waitForTimeout(300)
}

/** 查找可见行（el-table 行），按文本过滤 */
function tableRow(page, text) {
  return page.locator('.el-table:visible .el-table__row').filter({ hasText: text }).first()
}

/** 行内按钮（el-button link / small 等），返回定位器 */
function rowButton(row, text) {
  return row.locator('button').filter({ hasText: text }).first()
}

async function waitRowGone(page, text, timeout = 6000) {
  try {
    await page.locator('.el-table:visible .el-table__row').filter({ hasText: text }).first().waitFor({ state: 'detached', timeout })
    return true
  } catch {
    return false
  }
}

async function searchKeyword(page, placeholder, keyword, { query = true } = {}) {
  const input = page.getByPlaceholder(placeholder).first()
  await input.fill(keyword)
  if (query) {
    await page.getByRole('button', { name: '查询', exact: true }).first().click()
    await page.waitForTimeout(900)
  }
}

async function resetKeyword(page, placeholder) {
  const input = page.getByPlaceholder(placeholder).first()
  await input.fill('')
  const reset = page.getByRole('button', { name: '重置', exact: true }).first()
  if (await reset.count()) await reset.click()
  await page.waitForTimeout(700)
}

async function assertDesignBasics(page, label) {
  const info = await page.evaluate(() => {
    const cs = (el) => (el ? getComputedStyle(el) : null)
    const aside = document.querySelector('.role-aside')
    const main = document.querySelector('.role-main')
    const active = document.querySelector('.role-menu .el-menu-item.is-active')
    const primary = document.querySelector('.page-actions .el-button--primary')
    return {
      asideBg: aside ? cs(aside).backgroundColor : '',
      activeBg: active ? cs(active).backgroundColor : '',
      activeCurrent: active?.getAttribute('aria-current'),
      mainBg: main ? cs(main).backgroundColor : '',
      primaryBg: primary ? cs(primary).backgroundColor : '',
      iconCount: [...document.querySelectorAll('.role-menu .el-menu-item svg')].filter(el => el.getBBox().width > 0).length,
      menuLabels: [...document.querySelectorAll('.role-menu .el-menu-item')].map((e) => e.innerText.trim()),
      title: document.querySelector('.work-header h1')?.innerText.trim(),
      activeLabel: active?.innerText.trim(),
    }
  })
  check(`${label}：白色导航`, info.asideBg === 'rgb(255, 255, 255)', info.asideBg)
  check(`${label}：主内容区为浅灰底`, info.mainBg === 'rgb(245, 246, 250)', info.mainBg)
  check(`${label}：菜单高亮与当前页面匹配`, info.activeBg === 'rgb(234, 248, 246)' && info.activeCurrent === 'page', JSON.stringify(info))
  check(`${label}：主要操作按钮使用主题色`, info.primaryBg === 'rgb(7, 132, 125)', info.primaryBg)
  check(`${label}：顶栏标题与当前菜单一致`, info.title && info.title === info.activeLabel, JSON.stringify(info))
  check(`${label}：每个菜单项均有可见图标`, info.iconCount > 0 && info.iconCount === info.menuLabels.length, JSON.stringify(info))
  return info
}

async function assertNoOverflow(page, label) {
  const s = await layoutStats(page)
  check(`${label}：无横向溢出（根 scrollWidth-clientWidth<=1 且主区<=1）`, s.overflow <= 1 && s.mainOverflow <= 1 && s.pageOverflow <= 1, JSON.stringify(s))
}

async function assertTextBasics(page, label, { minLen = 220 } = {}) {
  const txt = await pageText(page)
  check(`${label}：非占位/非白屏（无“页面正在构建中”，正文完整）`, !txt.includes('页面正在构建中') && txt.length >= minLen, `len=${txt.length} head=${txt.slice(0, 120)}`)
  check(`${label}：无 undefined / [object Object] 渲染`, !/\bundefined\b|\[object Object\]/.test(txt), `命中：${(txt.match(/.{0,30}(undefined|\[object Object\]).{0,30}/) || [''])[0]}`)
  return txt
}

const P = {}

// 演示姓名可变。先按固定编号读取本次样本，用于跨角色核对同一人的显示和检索。
async function readDemoNames(page) {
  const [members, coaches] = await Promise.all([
    apiGet(page, '/api/admin/members?keyword=M1001'),
    apiGet(page, '/api/admin/coaches/options'),
  ])
  const member = members.body?.data?.items?.find((m) => m.memberNo === 'M1001')?.name
  const instructors = ['C001', 'C002', 'C003'].map((no) =>
    coaches.body?.data?.find((c) => c.coachNo === no)?.name,
  )
  if (!member?.trim() || instructors.some((name) => !name?.trim())) {
    throw new Error('演示资料缺失，请核对会员 M1001 和教练 C001 至 C003')
  }
  return { member, coach: instructors[0], instructors }
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 1 · 登录页（会员主入口 / 身份切换 / 会员注册入口）
// ═══════════════════════════════════════════════════════════════════════════
async function phaseLogin(browser) {
  setGroup('1. 登录页 · 会员主入口 / 角色切换 / 演示账号 / 管理员登录')
  const ctx = await browser.newContext({ viewport: DESKTOP, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', reducedMotion: 'no-preference' })
  const page = await ctx.newPage()
  watchPage(page, 'admin')
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
  const moveToForm = () => page.mouse.move(DESKTOP.width * 0.8, DESKTOP.height / 2)
  await moveToForm()
  await page.waitForLoadState('networkidle', { timeout: 9000 }).catch(() => {})
  await page.locator('.login-card').waitFor({ state: 'visible', timeout: 8000 })
  await page.waitForTimeout(700)

  check('登录页标题为“登录 · 健身房管理系统”', (await page.title()).includes('登录 · 健身房管理系统'), await page.title())
  const loginInfo = await page.evaluate(() => {
    const card = document.querySelector('.login-card')
    const form = document.querySelector('.login-form').getBoundingClientRect()
    const visual = document.querySelector('.auth-visual')?.getBoundingClientRect()
    const switches = [...document.querySelectorAll('button[data-login-role]')]
    return {
      formFits: form.width >= 320 && form.left >= 0 && form.right <= window.innerWidth,
      hasVisual: visual?.width >= window.innerWidth * 0.3 && visual?.height > 0,
      switches: switches.filter(el => el.offsetWidth && el.offsetHeight)
        .map(el => el.dataset.loginRole)
        .sort((a, b) => a.localeCompare(b, 'en')),
      activeRole: card.dataset.role,
      heading: card.querySelector('.login-title')?.innerText.trim(),
      empty: [...document.querySelectorAll('.login-form input')].filter(input => input.value === '').length === 2,
      registerLink: document.querySelector('.login-register a')?.textContent?.trim() || '',
      buttonW: Math.round(document.querySelector('.login-button')?.getBoundingClientRect().width || 0),
      formW: Math.round(document.querySelector('.login-form')?.getBoundingClientRect().width || 0),
    }
  })
  check('桌面登录表单宽度适合输入且完整显示', loginInfo.formFits, JSON.stringify(loginInfo))
  check('登录页有可见的健身主题主图区域', loginInfo.hasVisual, JSON.stringify(loginInfo))
  check('会员登录页仅显示教练和管理员两个切换入口', loginInfo.switches.join(',') === 'ADMIN,COACH', JSON.stringify(loginInfo.switches))
  check('登录页默认显示会员登录', loginInfo.activeRole === 'MEMBER' && loginInfo.heading === '会员登录' && await page.locator('.login-title').isVisible(), loginInfo.heading)
  check('登录页不预置演示账号：账号与密码输入框均为空', loginInfo.empty)
  check('登录页提供“立即注册”会员注册入口', loginInfo.registerLink === '立即注册', loginInfo.registerLink)
  check('登录按钮为全宽（与表单同宽）', loginInfo.formW > 0 && Math.abs(loginInfo.buttonW - loginInfo.formW) <= 2, `button=${loginInfo.buttonW} form=${loginInfo.formW}`)

  await shot(page, 'e2e-01-login.png')
  await assertNoOverflow(page, '登录页')
  const visual = page.locator('.auth-visual')
  const markers = visual.locator('.slide-position button')
  const slideCount = await markers.count()
  check('登录页五张训练图均可加载', slideCount === 5 && await visual.locator('.auth-photo').evaluateAll(async images => {
    await Promise.all(images.map(img => img.decode()))
    return new Set(images.map(img => img.currentSrc)).size === 5
  }))
  const slide = async () => Number(await visual.getAttribute('data-slide'))
  const photo = () => visual.locator('.auth-photo.is-current').evaluate(async img => {
    await img.decode()
    return img.currentSrc
  })
  const start = await slide()
  await page.locator(`.auth-visual[data-slide="${(start + 1) % slideCount}"]`).waitFor({ timeout: 8500 })
  await page.getByRole('button', { name: '暂停轮播' }).click()
  const paused = await slide()
  const pausedPhoto = await photo()
  const play = page.getByRole('button', { name: '播放轮播' })
  check('登录主图自动轮播到下一张', paused === (start + 1) % slideCount)
  check('暂停后显示播放按钮并停止计时动画', await play.isVisible() && await visual.locator('.slide-progress').count() === 0)
  await page.getByRole('button', { name: '下一张训练图' }).click()
  check('下一张训练图可加载且已切换', await slide() === (paused + 1) % slideCount && await photo() !== pausedPhoto)
  await page.getByRole('button', { name: '上一张训练图' }).click()
  check('上一张训练图可回到暂停位置', await slide() === paused && await photo() === pausedPhoto)
  await markers.nth(start).click()
  check('点击指示条可跳转且只有选中位置高亮', await slide() === start && await photo() !== pausedPhoto &&
    await markers.nth(start).getAttribute('aria-current') === 'true' &&
    await visual.locator('.slide-position button[aria-current="false"]').count() === slideCount - 1)
  await play.click()
  check('播放按钮可恢复轮播', await page.getByRole('button', { name: '暂停轮播' }).isVisible())
  const inputs = page.locator('.login-form input')
  // 轮播控制按钮也在左侧热区，先移回表单并等到先前的过渡结束。
  const galleryFits = expanded => page.waitForFunction(full => {
    const area = document.querySelector('.auth-visual').getBoundingClientRect()
    const gallery = document.querySelector('.auth-gallery').getBoundingClientRect()
    return Math.abs(gallery.left) <= 2 && Math.abs(gallery.width - (full ? innerWidth : area.width)) <= 2
  }, expanded, { timeout: 3500 }).then(() => true, err => {
    if (err.name !== 'TimeoutError') throw err
    return false
  })
  await moveToForm()
  check('登录主图初始收在左侧热区内', await galleryFits(false))
  const area = await visual.boundingBox()
  const hoverPhoto = () => page.mouse.move(area.x + area.width / 2, area.y + area.height / 2)
  await inputs.first().fill('sample-account')
  await inputs.first().blur()
  await hoverPhoto()
  check('鼠标停在左侧主图后轮播铺满视口', await galleryFits(true))
  await moveToForm()
  check('移回登录区域后主图收起且账号保留', await galleryFits(false) && await inputs.first().inputValue() === 'sample-account')
  await hoverPhoto()
  check('再次悬停可重新展开主图', await galleryFits(true))
  await page.keyboard.press('Escape')
  check('鼠标未移出时按 Esc 可收起主图', await galleryFits(false))
  await moveToForm()
  await inputs.first().fill('')
  await page.locator('.login-button').click()
  const loginError = page.locator('.login-error')
  await loginError.waitFor({ state: 'visible', timeout: 4000 })
  await selectLoginRole(page, '教练')
  check('切换身份后清除原来的账号错误提示', await loginError.isHidden())
  for (const [label, placeholder] of [['会员', '请输入账号、会员号或手机号'], ['教练', '请输入教练账号'], ['管理员', '请输入管理员账号']]) {
    await inputs.nth(0).fill('sample-account')
    await inputs.nth(1).fill('sample-password')
    await selectLoginRole(page, label)
    const v = await inputs.nth(0).inputValue()
    const pwd = await inputs.nth(1).inputValue()
    const ph = await inputs.nth(0).getAttribute('placeholder')
    const title = (await page.locator('.login-title').innerText()).trim()
    check(`切换“${label}”后标题正确、输入框清空且提示正确`, title === label + '登录' && !v && !pwd && ph === placeholder, `标题=${title} 占位=${ph}`)
    check(`${label}登录页的注册入口符合身份`, await page.locator('.login-register a').isVisible() === (label === '会员'))
  }

  await page.locator('.login-form input').nth(0).fill('admin')
  await page.locator('.login-form input').nth(1).fill('123456')
  await page.locator('.login-button').click({ timeout: 6000 })
  await page.waitForURL((u) => u.pathname === '/admin/dashboard', { timeout: 15000 })
  await page.waitForLoadState('networkidle', { timeout: 9000 }).catch(() => {})
  await page.waitForTimeout(1300)
  check('管理员 admin/123456 登录后跳转 /admin/dashboard', page.url().endsWith('/admin/dashboard'), page.url())
  const user = page.locator('.work-header .user-menu')
  const userLabel = await user.getAttribute('aria-label')
  await user.click()
  await page.locator('.role-logout').waitFor()
  check('账户菜单显示陈伟、管理员身份与退出登录', /陈伟/.test(userLabel) && /管理员/.test(userLabel) && await page.locator('.role-logout').isVisible(), userLabel)
  await page.keyboard.press('Escape')
  const menuCount = await page.locator('.role-menu .el-menu-item').count()
  check(`管理员侧边栏含 ${ADMIN_PAGES.length} 个图文菜单项`, menuCount === ADMIN_PAGES.length, `count=${menuCount}`)
  await assertDesignBasics(page, '管理员布局')
  return { ctx, page }
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 2 · 管理员页面巡检 + dashboard / analytics
// ═══════════════════════════════════════════════════════════════════════════
const ADMIN_PAGES = [
  ['/admin/dashboard', '运营总览'],
  ['/admin/members', '会员管理'],
  ['/admin/coaches', '教练管理'],
  ['/admin/cards', '会员卡'],
  ['/admin/payments', '缴费管理'],
  ['/admin/finance', '收支管理'],
  ['/admin/classes', '健身项目'],
  ['/admin/bookings', '预约管理'],
  ['/admin/venues', '场地管理'],
  ['/admin/equipment', '器械管理'],
  ['/admin/checkins', '打卡记录'],
  ['/admin/analytics', '数据洞察'],
  ['/admin/assistant', 'AI 经营决策'],
  ['/admin/feedback', '用户反馈'],
]

async function phaseAdminSweep(page) {
  setGroup(`2. 管理员 · ${ADMIN_PAGES.length} 页全部打开（标题/无错误/无溢出/报表）`)
  for (const [path, title] of ADMIN_PAGES) {
    await goto(page, path, { settle: 1100 })
    await page.locator('.work-header h1').first().waitFor({ state: 'visible', timeout: 7000 }).catch(() => {})
    await page.waitForTimeout(700)
    const txt = await pageText(page)
    check(`${title}（${path}）可打开：顶栏标题 为“${title}”`, clean(await page.locator('.work-header h1').first().innerText().catch(() => '')) === title, (await page.locator('.work-header h1').first().innerText().catch(() => '')).slice(0, 60))
    const hasContent = path === '/admin/feedback'
      ? await page.locator('.feedback-page .toolbar').getByRole('button', { name: '查询' }).isVisible()
      : txt.length > 180
    check(`${title}：非占位页且内容完整（无“页面正在构建中”）`, !txt.includes('页面正在构建中') && hasContent, `len=${txt.length}`)
    check(`${title}：无 undefined / NaN / [object Object] 渲染`, !/\bundefined\b|\bNaN\b|\[object Object\]/.test(txt), `命中：${(txt.match(/.{0,24}(undefined|NaN|\[object Object\]).{0,24}/) || [''])[0]}`)
    await assertNoOverflow(page, title)
    // 其余页面截图在各业务阶段（带数据/弹窗状态）拍摄，避免重复
    if (path === '/admin/coaches') await shot(page, 'e2e-05-admin-coaches.png')
  }

  // ── Dashboard 报表 / 数据 ──
  setGroup('3. 管理员 · 运营总览 dashboard 数据与报表')
  await goto(page, '/admin/dashboard', { settle: 1300 })
  await page.waitForTimeout(700)
  check('运营总览展示 6 个月的收支和近 7 天的出勤',
    await reportRows(page, 'revenueTrend').count() === 6 && await page.locator('.weekly-visits .el-progress').count() === 7)
  let txt = await pageText(page)
  check('运营总览：KPI 与报表标题有数据（会员/营收/出勤/课程/器械/卡销售）', /会员/.test(txt) && /(营收|收入)/.test(txt) && /出勤/.test(txt) && /(热门课程|课程排行)/.test(txt) && /(热门器械|器械)/.test(txt), txt.slice(0, 260))
  check('运营总览：无“暂无数据”空态覆盖全页', !/暂无会员数据/.test(txt))
  const dashApi = await apiGet(page, '/api/admin/dashboard')
  const ds = dashApi.body?.data?.stats || {}
  check('运营总览接口数据：totalMembers>0 / monthRevenue>0 / activeCards>0 / equipmentTotal>0', dashApi.status === 200 && ds.totalMembers > 0 && ds.monthRevenue > 0 && ds.activeCards > 0 && ds.equipmentTotal > 0, JSON.stringify(ds).slice(0, 260))
  await shot(page, 'e2e-02-admin-dashboard.png')

  // ── Analytics 7/30/90 ──
  setGroup('4. 管理员 · 数据洞察 analytics（7/30/90 天切换与报表）')
  await goto(page, '/admin/analytics', { settle: 1400 })
  await page.waitForTimeout(700)
  check('数据洞察默认展示 30 天明细和每周分布',
    await reportRows(page, 'attendanceTrend').count() === 30 && await reportRows(page, 'weekdayDistribution').count() === 7)
  for (const [label, kind] of [['热门器械', 'popularEquipment'], ['会员卡销售', 'cardSales'], ['近 6 个月收支', 'revenueTrend'], ['近 6 个月会员增长', 'memberGrowth'], ['热门课程', 'popularClasses']]) {
    await page.getByRole('tab', { name: label, exact: true }).click()
    await page.locator(`[data-report="${kind}"]`).waitFor()
    check(`统计报表显示${label}`, await reportRows(page, kind).count() > 0)
  }
  txt = await pageText(page)
  check('数据洞察：默认展示近 30 天区间与出勤/增长/排行指标', /近 30 天/.test(txt) && /(出勤率|出勤趋势)/.test(txt) && /(会员增长|会员)/.test(txt) && /(课程|器械)/.test(txt), txt.slice(0, 260))
  await shot(page, 'e2e-03-admin-analytics.png')
  for (const d of [7, 90, 30]) {
    const respP = page.waitForResponse((r) => r.url().includes('/api/admin/analytics') && r.url().includes(`days=${d}`), { timeout: 9000 }).catch(() => null)
    await page.locator('.el-radio-button').filter({ hasText: `近 ${d} 天` }).first().click()
    const response = await respP
    await page.locator(`[data-report="attendanceTrend"] tbody tr:nth-child(${d}):last-child`).waitFor({ state: 'attached' })
    const range = await page.locator('.el-radio-button.is-active').first().innerText()
    check(`近 ${d} 天的请求成功且报表天数正确`, response?.ok() && range.trim() === `近 ${d} 天` && await reportRows(page, 'attendanceTrend').count() === d)
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 5 · 管理员 · 会员管理（新增/账号提示/详情/编辑/冻结解冻/重置密码/删除）
// ═══════════════════════════════════════════════════════════════════════════
async function createMember(page, { name, phone, notes = '' }) {
  await page.getByRole('button', { name: '新增会员', exact: true }).first().click()
  const dlg = await visibleDialog(page, '新增会员')
  await dlg.getByPlaceholder('请输入会员姓名').fill(name)
  await dlg.getByPlaceholder('请输入手机号').fill(phone)
  await dlg.getByPlaceholder('1-120').fill('28')
  await dlg.getByPlaceholder('100-250').fill('172')
  await dlg.getByPlaceholder('20-300').fill('65')
  if (notes) await dlg.getByPlaceholder('选填，如训练目标、身体情况等').fill(notes)
  await page.waitForTimeout(250)
  return dlg
}

async function phaseAdminMembers(page) {
  setGroup('5. 管理员 · 会员管理（新增会员 + 账号提示 → 详情 → 编辑 → 冻结/解冻 → 重置密码 → 删除）')
  await goto(page, '/admin/members', { settle: 1000 })
  const txt = await pageText(page)
  check('会员管理：列表含 M1001 及其姓名与新增入口', (await tableRow(page, 'M1001').innerText()).includes(P.demo.member) && /新增会员/.test(txt), txt.slice(0, 200))
  await shot(page, 'e2e-04-admin-members.png')

  // 运营会员 A：无卡，用于后续线下缴费/确认收款/退款
  const nameA = `E2E会员A${SUF}`
  P.memberA = { name: nameA, phone: PHONE_A }
  let dlg = await createMember(page, { name: nameA, phone: PHONE_A, notes: `E2E验收会员 ${RUN}` })
  await shot(page, 'e2e-14-admin-member-create-dialog.png')
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const createToast = await toastText(page, /会员创建成功/, 8000)
  check('新增会员成功，toast 给出登录账号（M 开头会员号）与初始密码 123456', /会员创建成功/.test(createToast) && /登录账号：M\d+/.test(createToast) && /初始密码：123456/.test(createToast), `toast=${createToast}`)
  P.memberA.account = (createToast.match(/登录账号：(M\d+)/) || [])[1] || ''
  P.memberA.password = '123456'
  NOTES.push(`新建运营会员 A：${nameA} / ${PHONE_A} / 账号 ${P.memberA.account}（初始密码 123456）`)
  await page.waitForTimeout(900)

  await searchKeyword(page, '姓名 / 会员号 / 手机号', nameA)
  let row = tableRow(page, nameA)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  let rowTxt = clean(await row.innerText())
  check('新增会员出现在列表（姓名/手机号/正常/无有效卡/加入日期）', rowTxt.includes(nameA) && rowTxt.includes(PHONE_A) && /正常/.test(rowTxt) && /无有效卡/.test(rowTxt) && /\d{4}-\d{2}-\d{2}/.test(rowTxt), rowTxt.slice(0, 240))

  // 详情抽屉
  await rowButton(row, '详情').click()
  const drawer = page.locator('.el-drawer:visible').last()
  await drawer.waitFor({ state: 'visible', timeout: 7000 })
  await page.waitForTimeout(900)
  const dTxt = clean(await drawer.innerText())
  check('会员详情抽屉展示档案与关联数据分区（会员信息/会员卡/打卡/预约）', dTxt.includes(nameA) && /会员详情/.test(dTxt) && /(会员卡|打卡|预约)/.test(dTxt), dTxt.slice(0, 240))
  await shot(page, 'e2e-15-admin-member-detail.png')
  await drawer.locator('.el-drawer__close-btn').click().catch(async () => {
    await page.keyboard.press('Escape')
  })
  await page.waitForTimeout(650)

  // 编辑
  row = tableRow(page, nameA)
  await rowButton(row, '编辑').click()
  dlg = await visibleDialog(page, '编辑会员')
  const nameA2 = `${nameA}改`
  await dlg.getByPlaceholder('请输入会员姓名').fill(nameA2)
  await dlg.getByPlaceholder('选填，如训练目标、身体情况等').fill(`E2E验收会员（已编辑）${RUN}`)
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const editToast = await toastText(page, /会员信息已更新/, 7000)
  check('编辑会员保存成功（toast “会员信息已更新”）', /会员信息已更新/.test(editToast), `toast=${editToast}`)
  await page.waitForTimeout(800)
  P.memberA.name = nameA2
  await searchKeyword(page, '姓名 / 会员号 / 手机号', nameA2)
  row = tableRow(page, nameA2)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  check('编辑后的姓名出现在检索结果中', clean(await row.innerText()).includes(nameA2))

  // 冻结 / 解冻
  await moreAction(page, row, '冻结')
  let boxTxt = await confirmBox(page, '确定冻结')
  check('冻结确认框提示冻结后无法登录', /冻结/.test(boxTxt) && /无法登录/.test(boxTxt), boxTxt.slice(0, 160))
  const freezeToast = await toastText(page, /会员已冻结/, 7000)
  await page.waitForTimeout(900)
  row = tableRow(page, nameA2)
  check('冻结后会员行状态显示“已冻结”', /已冻结/.test(clean(await row.innerText())), clean(await row.innerText()).slice(0, 200))
  await moreAction(page, row, '解冻')
  await confirmBox(page, '确定解冻')
  const unfreezeToast = await toastText(page, /会员已解冻/, 7000)
  await page.waitForTimeout(900)
  row = tableRow(page, nameA2)
  check('解冻后会员行恢复“正常”', /正常/.test(clean(await row.innerText())) && /解冻/.test(unfreezeToast), `toast=${unfreezeToast} row=${clean(await row.innerText()).slice(0, 160)}`)

  // 重置密码
  await moreAction(page, row, '重置密码')
  boxTxt = await confirmBox(page, '确定重置')
  const resetToast = await toastText(page, /密码已重置/, 7000)
  check('重置密码成功，toast 给出登录账号与新密码 123456', /密码已重置/.test(resetToast) && /新密码：123456/.test(resetToast) && resetToast.includes(P.memberA.account), `toast=${resetToast}`)
  await page.waitForTimeout(600)

  // 可删除的临时会员 B（无业务记录）
  const nameB = `E2E临时会员${SUF}`
  dlg = await createMember(page, { name: nameB, phone: PHONE_B })
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const toastB = await toastText(page, /会员创建成功/, 8000)
  check('再次新增临时会员 B 成功（用于验证删除）', /会员创建成功/.test(toastB), `toast=${toastB}`)
  await page.waitForTimeout(800)
  await searchKeyword(page, '姓名 / 会员号 / 手机号', nameB)
  row = tableRow(page, nameB)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  await moreAction(page, row, '删除')
  boxTxt = await confirmBox(page, '确定删除')
  check('删除确认框提示仅无业务记录会员可删除', /仅无业务记录/.test(boxTxt), boxTxt.slice(0, 180))
  const delToast = await toastText(page, /会员已删除/, 7000)
  await page.waitForTimeout(1000)
  const bGone = (await page.locator('.el-table:visible .el-table__row').filter({ hasText: nameB }).count()) === 0
  check('临时会员 B 删除成功并从列表消失', /会员已删除/.test(delToast) && bGone, `toast=${delToast} gone=${bGone}`)
  NOTES.push(`会员删除验证使用临时会员 B：${nameB}（已删除）；运营会员 A 因后续产生业务记录保留。`)
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 6 · 管理员 · 教练管理（新增 → 账号提示 → 编辑 → 停用/恢复 → 删除）
// ═══════════════════════════════════════════════════════════════════════════
async function phaseAdminCoaches(page) {
  setGroup('6. 管理员 · 教练管理（新增 → 编辑 → 停用/恢复 → 删除）')
  await goto(page, '/admin/coaches', { settle: 1000 })
  let txt = await pageText(page)
  check('教练管理：列表含 coach01 及其姓名与新增入口', (await tableRow(page, 'coach01').innerText()).includes(P.demo.coach) && /新增教练/.test(txt), txt.slice(0, 200))
  const coachName = `E2E教练${SUF}`
  P.coach = { name: coachName, name2: `${coachName}改` }
  await page.getByRole('button', { name: '新增教练', exact: true }).first().click()
  let dlg = await visibleDialog(page, '新增教练')
  await dlg.getByPlaceholder('请输入教练姓名').fill(coachName)
  await dlg.getByPlaceholder('请输入手机号').fill(PHONE_C)
  await dlg.getByPlaceholder('如：瑜伽普拉提 / 力量塑形').fill('体态矫正 / 核心训练')
  await dlg.getByPlaceholder('如：高级瑜伽导师').fill('E2E 验收教练')
  await fillFormItem(dlg, '从业年限', '6')
  await fillFormItem(dlg, '课时费', '320')
  await dlg.getByPlaceholder('选填，教练资历与教学风格').fill(`E2E 验收临时教练 ${RUN}`)
  await page.waitForTimeout(300)
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const cToast = await toastText(page, /教练创建成功/, 8000)
  check('新增教练成功，toast 给出登录账号（coach 开头）与初始密码 123456', /教练创建成功/.test(cToast) && /登录账号：coach\d+/.test(cToast) && /初始密码：123456/.test(cToast), `toast=${cToast}`)
  await page.waitForTimeout(900)
  await searchKeyword(page, '姓名 / 教练编号 / 手机号 / 账号', coachName)
  let row = tableRow(page, coachName)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  let rowTxt = clean(await row.innerText())
  check('新增教练出现在列表（姓名/手机号/在职/擅长领域）', rowTxt.includes(coachName) && rowTxt.includes(PHONE_C) && /在职/.test(rowTxt) && /体态矫正/.test(rowTxt), rowTxt.slice(0, 260))

  // 编辑
  await rowButton(row, '编辑').click()
  dlg = await visibleDialog(page, '编辑教练')
  await dlg.getByPlaceholder('请输入教练姓名').fill(P.coach.name2)
  await dlg.getByPlaceholder('如：高级瑜伽导师').fill('E2E 验收教练（已编辑）')
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const eToast = await toastText(page, /教练信息已更新/, 7000)
  check('编辑教练保存成功（toast “教练信息已更新”）', /教练信息已更新/.test(eToast), `toast=${eToast}`)
  await page.waitForTimeout(800)
  await searchKeyword(page, '姓名 / 教练编号 / 手机号 / 账号', P.coach.name2)
  row = tableRow(page, P.coach.name2)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  check('编辑后的教练姓名出现在检索结果中', clean(await row.innerText()).includes(P.coach.name2))

  // 停用 / 恢复
  await rowButton(row, '停用').click()
  const b1 = await confirmBox(page, '确定停用')
  check('停用教练确认框提示停用后无法登录且不可排课', /停用/.test(b1) && /无法登录/.test(b1), b1.slice(0, 160))
  const dToast = await toastText(page, /教练已停用/, 7000)
  await page.waitForTimeout(900)
  row = tableRow(page, P.coach.name2)
  check('停用后教练行状态显示“已停用”', /已停用/.test(clean(await row.innerText())), clean(await row.innerText()).slice(0, 200))
  await rowButton(row, '恢复在职').click()
  await confirmBox(page, '确定恢复')
  const rToast = await toastText(page, /教练已恢复在职/, 7000)
  await page.waitForTimeout(900)
  row = tableRow(page, P.coach.name2)
  check('恢复在职后教练行状态恢复“在职”', /在职/.test(clean(await row.innerText())) && /恢复在职/.test(rToast), `toast=${rToast}`)

  // 删除（无业务记录）
  await moreAction(page, row, '删除')
  const b2 = await confirmBox(page, '确定删除')
  check('删除教练确认框提示仅无业务记录可删除', /仅无业务记录/.test(b2), b2.slice(0, 160))
  const delToast = await toastText(page, /教练已删除/, 7000)
  await page.waitForTimeout(1000)
  check('临时教练删除成功并从列表消失', /教练已删除/.test(delToast) && (await page.locator('.el-table:visible .el-table__row').filter({ hasText: P.coach.name2 }).count()) === 0, `toast=${delToast}`)
  NOTES.push(`教练 CRUD 使用临时教练：${coachName}（已删除，未产生业务记录）。`)
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 7 · 管理员 · 会员卡（套餐 新增/编辑/上下架/删除 + 已发卡 冻结/解冻）
// ═══════════════════════════════════════════════════════════════════════════
async function phaseAdminCards(page) {
  setGroup('7. 管理员 · 会员卡（套餐 CRUD/上下架；已发行会员卡 检索/冻结/解冻）')
  await goto(page, '/admin/cards', { settle: 1100 })
  let txt = await pageText(page)
  check('会员卡页：Tab（会员卡套餐 / 已发行会员卡）与套餐列表加载', /会员卡套餐/.test(txt) && /已发行会员卡/.test(txt) && /轻享月卡/.test(txt), txt.slice(0, 220))
  await shot(page, 'e2e-06-admin-cards.png')

  P.plan = { name: `E2E测试套餐${SUF}`, name2: `E2E测试套餐${SUF}改` }
  await page.getByRole('button', { name: '新增套餐', exact: true }).first().click()
  let dlg = await visibleDialog(page, '新增套餐')
  await dlg.getByPlaceholder('请输入套餐名称').fill(P.plan.name)
  await dlg.getByPlaceholder('0 表示免费').fill('199')
  await dlg.getByPlaceholder('如：入门首选').fill('E2E')
  await dlg.getByPlaceholder('选填，套餐的简短介绍').fill('E2E 自动化验收临时套餐')
  await dlg.getByPlaceholder('每行一条权益，例如：30 天全馆自由训练').fill('30 天全馆自由训练\nE2E 验收专用')
  await page.waitForTimeout(300)
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const pToast = await toastText(page, /套餐已创建/, 7000)
  check('新增会员卡套餐成功（toast “套餐已创建”）', /套餐已创建/.test(pToast), `toast=${pToast}`)
  await page.waitForTimeout(900)
  await page.getByPlaceholder('搜索套餐名称 / 标签 / 简介').fill(P.plan.name)
  await page.waitForTimeout(600)
  let row = tableRow(page, P.plan.name)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  let rowTxt = clean(await row.innerText())
  check('新套餐出现在列表（期限卡 / ¥199.00 / 在售）', rowTxt.includes(P.plan.name) && /期限卡/.test(rowTxt) && /199(\.00)?/.test(rowTxt) && /在售/.test(rowTxt), rowTxt.slice(0, 220))

  // 编辑
  await rowButton(row, '编辑').click()
  dlg = await visibleDialog(page, '编辑套餐')
  await dlg.getByPlaceholder('请输入套餐名称').fill(P.plan.name2)
  await dlg.getByPlaceholder('如：入门首选').fill('E2E改')
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const puToast = await toastText(page, /套餐已更新/, 7000)
  check('编辑套餐保存成功（toast “套餐已更新”）', /套餐已更新/.test(puToast), `toast=${puToast}`)
  await page.waitForTimeout(900)
  await page.getByPlaceholder('搜索套餐名称 / 标签 / 简介').fill(P.plan.name2)
  await page.waitForTimeout(600)
  row = tableRow(page, P.plan.name2)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  check('编辑后的套餐名称出现在列表', clean(await row.innerText()).includes(P.plan.name2))

  // 下架 / 上架
  await rowButton(row, '下架').click()
  const b1 = await confirmBox(page, '确定下架')
  check('下架套餐确认框提示下架后会员无法购买', /下架/.test(b1) && /无法购买/.test(b1), b1.slice(0, 160))
  const offToast = await toastText(page, /套餐已下架/, 7000)
  await page.waitForTimeout(900)
  row = tableRow(page, P.plan.name2)
  check('下架后套餐行状态显示“已下架”', /已下架/.test(clean(await row.innerText())), clean(await row.innerText()).slice(0, 200))
  await rowButton(row, '上架').click()
  await confirmBox(page, '确定上架')
  const onToast = await toastText(page, /套餐已上架/, 7000)
  await page.waitForTimeout(900)
  row = tableRow(page, P.plan.name2)
  check('重新上架后套餐行状态恢复“在售”', /在售/.test(clean(await row.innerText())) && /已上架/.test(onToast), `toast=${onToast}`)

  // 删除
  await rowButton(row, '删除').click()
  const b2 = await confirmBox(page, '确定删除')
  check('删除套餐确认框提示仅未售出套餐可删除', /仅未售出/.test(b2), b2.slice(0, 160))
  const delToast = await toastText(page, /套餐已删除/, 7000)
  await page.waitForTimeout(1000)
  check('临时套餐删除成功并从列表消失', /套餐已删除/.test(delToast) && (await page.locator('.el-table:visible .el-table__row').filter({ hasText: P.plan.name2 }).count()) === 0, `toast=${delToast}`)
  await page.getByPlaceholder('搜索套餐名称 / 标签 / 简介').fill('')
  await page.waitForTimeout(500)

  // 已发行会员卡：A 的卡（由缴费流程开卡）
  if (P.memberA?.name) {
    await page.locator('.el-tabs__item').filter({ hasText: '已发行会员卡' }).first().click()
    await page.waitForTimeout(1100)
    await page.getByPlaceholder('卡号 / 会员名 / 会员号 / 套餐名').fill(P.memberA.name)
    await page.getByRole('button', { name: '查询', exact: true }).first().click()
    await page.waitForTimeout(1000)
    const cardRow = page.locator('.el-table:visible .el-table__row').filter({ hasText: P.memberA.name }).filter({ hasText: '生效中' }).first()
    await cardRow.waitFor({ state: 'visible', timeout: 6000 }).catch(() => {})
    if (await cardRow.count()) {
      let cTxt = clean(await cardRow.innerText())
      check('已发行会员卡：新会员 A 的生效卡可检索（含卡号/套餐/生效中/金额）', /MC\d+/.test(cTxt) && /(轻享月卡|活力季卡|尊享年卡|私教)/.test(cTxt) && /生效中/.test(cTxt), cTxt.slice(0, 240))
      await shot(page, 'e2e-20-admin-member-cards.png')
      await rowButton(cardRow, '冻结').click()
      const bf = await confirmBox(page, '确定冻结')
      check('冻结会员卡确认框提示冻结后无法使用', /冻结/.test(bf) && /无法使用/.test(bf), bf.slice(0, 160))
      const fToast = await toastText(page, /会员卡已冻结/, 7000)
      await page.waitForTimeout(1000)
      const frozenRow = page.locator('.el-table:visible .el-table__row').filter({ hasText: P.memberA.name }).filter({ hasText: '已冻结' }).first()
      check('冻结后会员卡行状态显示“已冻结”', /会员卡已冻结/.test(fToast) && (await frozenRow.count()) >= 1, `toast=${fToast}`)
      await rowButton(frozenRow, '解冻').click()
      await confirmBox(page, '确定解冻')
      const uToast = await toastText(page, /会员卡已解冻/, 7000)
      await page.waitForTimeout(1000)
      const activeRow = page.locator('.el-table:visible .el-table__row').filter({ hasText: P.memberA.name }).filter({ hasText: '生效中' }).first()
      check('解冻后会员卡恢复“生效中”', /会员卡已解冻/.test(uToast) && (await activeRow.count()) >= 1, `toast=${uToast}`)
    } else {
      check('已发行会员卡：新会员 A 的生效卡可检索', false, `未找到 ${P.memberA.name} 的生效卡行`)
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 8 · 管理员 · 缴费管理（线下现金开卡 → 待支付 → 确认收款 → 退款）
// ═══════════════════════════════════════════════════════════════════════════
async function openPaymentDialog(page, { member, plan, method, remark }) {
  await page.getByRole('button', { name: '新增线下缴费', exact: true }).first().click()
  const dlg = await visibleDialog(page, '新增线下缴费')
  await page.waitForTimeout(650)
  await pickSelect(page, dlg, '会员', member, { search: true, timeout: 9000 })
  await pickSelect(page, dlg, '会员卡套餐', plan, { timeout: 7000 })
  await pickSelect(page, dlg, '收款方式', method)
  if (remark) await dlg.getByPlaceholder('选填，如：门店现金收款').fill(remark)
  await page.waitForTimeout(300)
  return dlg
}

async function phaseAdminPayments(page) {
  setGroup('8. 管理员 · 缴费管理（线下现金开卡 → 待支付 → 确认收款 → 退款）')
  const nameA = P.memberA?.name
  if (!nameA) {
    check('前置：运营会员 A 已创建', false, '缺少 P.memberA')
    return
  }
  await goto(page, '/admin/payments', { settle: 1200 })
  const txt = await pageText(page)
  check('缴费管理：统计卡 + 记录列表 + “新增线下缴费”入口', /新增线下缴费/.test(txt) && /(累计收入|本月收入)/.test(txt) && /(待确认订单|待收金额)/.test(txt) && /(待支付|已支付)/.test(txt), txt.slice(0, 240))
  await shot(page, 'e2e-07-admin-payments.png')

  // 1) 线下现金缴费：立即收款并开卡
  let dlg = await openPaymentDialog(page, { member: nameA, plan: '轻享月卡', method: '现金', remark: `E2E 验收线下现金缴费 ${RUN}` })
  await shot(page, 'e2e-16-admin-payment-create-dialog.png')
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const cashToast = await toastText(page, /缴费成功/, 9000)
  check('线下现金缴费成功：toast 给出“已支付”与“会员卡 MC 开头卡号已开通”', /缴费成功/.test(cashToast) && /已支付/.test(cashToast) && /会员卡 MC\d+ 已开通/.test(cashToast), `toast=${cashToast}`)
  await page.waitForTimeout(1100)
  await searchKeyword(page, '订单号 / 会员 / 套餐', nameA)
  let cashRow = page.locator('.el-table:visible .el-table__row').filter({ hasText: nameA }).filter({ hasText: '轻享月卡' }).first()
  await cashRow.waitFor({ state: 'visible', timeout: 6000 })
  const cashRowTxt = clean(await cashRow.innerText())
  check('线下缴费记录：新会员 / 轻享月卡 / ¥499.00 / 现金 / 已支付', cashRowTxt.includes(nameA) && /轻享月卡/.test(cashRowTxt) && /499(\.00)?/.test(cashRowTxt) && /现金/.test(cashRowTxt) && /已支付/.test(cashRowTxt), cashRowTxt.slice(0, 260))

  // 2) 生成待支付订单 → 确认收款
  dlg = await openPaymentDialog(page, { member: nameA, plan: '活力季卡', method: '暂不收款', remark: `E2E 验收待支付订单 ${RUN}` })
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const pendingToast = await toastText(page, /待支付订单/, 9000)
  check('“暂不收款”生成待支付订单（toast 给出 PAY 订单号）', /待支付订单 PAY\d+ 已创建/.test(pendingToast), `toast=${pendingToast}`)
  await page.waitForTimeout(1100)
  if (!(await page.getByPlaceholder('订单号 / 会员 / 套餐').first().inputValue())) {
    await searchKeyword(page, '订单号 / 会员 / 套餐', nameA)
  }
  let pendRow = page.locator('.el-table:visible .el-table__row').filter({ hasText: nameA }).filter({ hasText: '活力季卡' }).filter({ hasText: '待支付' }).first()
  await pendRow.waitFor({ state: 'visible', timeout: 6000 })
  const pendTxt = clean(await pendRow.innerText())
  check('待支付订单行出现（新会员 / 活力季卡 / ¥1,299.00 / 待支付）', /1,299(\.00)?/.test(pendTxt) && /待支付/.test(pendTxt), pendTxt.slice(0, 240))

  await rowButton(pendRow, '确认收款').click()
  const cdlg = await visibleDialog(page, '确认收款')
  const cTxt = clean(await cdlg.innerText())
  check('确认收款弹窗展示待确认订单（会员 / 活力季卡 / ¥1,299.00 / 收款方式 / 自动开卡说明）', cTxt.includes(nameA) && /活力季卡/.test(cTxt) && /1,299\.00/.test(cTxt) && /收款方式/.test(cTxt) && /自动为会员开卡/.test(cTxt), cTxt.slice(0, 320))
  await shot(page, 'e2e-17-admin-payment-confirm.png')
  await cdlg.getByRole('button', { name: '确认收款', exact: true }).click()
  const confirmToast = await toastText(page, /已确认收款，会员卡已开通/, 9000)
  check('确认收款成功（toast “已确认收款，会员卡已开通”）', /已确认收款，会员卡已开通/.test(confirmToast), `toast=${confirmToast}`)
  await page.waitForTimeout(1400)
  let paidRow = page.locator('.el-table:visible .el-table__row').filter({ hasText: nameA }).filter({ hasText: '活力季卡' }).filter({ hasText: '已支付' }).first()
  await paidRow.waitFor({ state: 'visible', timeout: 6000 })
  check('确认收款后订单状态更新为“已支付”', /已支付/.test(clean(await paidRow.innerText())), clean(await paidRow.innerText()).slice(0, 240))

  // 3) 退款线下已支付订单（轻享月卡）→ 关联会员卡作废
  const beforePay = await apiGet(page, `/api/admin/payments?keyword=${encodeURIComponent(nameA)}&pageSize=100`)
  const payItems = beforePay.body?.data?.items || []
  check(
    '接口核对：会员 A 有两笔已支付订单（轻享月卡 / 活力季卡）',
    payItems.filter((p) => p.status === 'PAID').length === 2 && payItems.some((p) => p.planName === '轻享月卡') && payItems.some((p) => p.planName === '活力季卡'),
    JSON.stringify(payItems.map((p) => ({ n: p.planName, s: p.status, m: p.paymentMethod, card: p.cardNo }))).slice(0, 300),
  )
  let refundRow = page.locator('.el-table:visible .el-table__row').filter({ hasText: nameA }).filter({ hasText: '轻享月卡' }).filter({ hasText: '已支付' }).first()
  await refundRow.waitFor({ state: 'visible', timeout: 6000 })
  await rowButton(refundRow, '退款').click()
  const rBox = await confirmBox(page, '确认退款')
  check('退款确认框提示退款后订单与关联会员卡作废且不可恢复', /退款/.test(rBox) && /作废/.test(rBox) && /不可恢复/.test(rBox), rBox.slice(0, 200))
  const refundToast = await toastText(page, /退款成功，关联会员卡已作废/, 9000)
  check('退款成功（toast “退款成功，关联会员卡已作废”）', /退款成功，关联会员卡已作废/.test(refundToast), `toast=${refundToast}`)
  await page.waitForTimeout(1400)
  refundRow = page.locator('.el-table:visible .el-table__row').filter({ hasText: nameA }).filter({ hasText: '轻享月卡' }).first()
  await refundRow.waitFor({ state: 'visible', timeout: 6000 })
  check('退款后轻享月卡订单状态为“已退款”', /已退款/.test(clean(await refundRow.innerText())), clean(await refundRow.innerText()).slice(0, 240))
  await shot(page, 'e2e-18-admin-payment-refunded.png')

  const afterPay = await apiGet(page, `/api/admin/payments?keyword=${encodeURIComponent(nameA)}&pageSize=100`)
  const afterItems = afterPay.body?.data?.items || []
  const refunded = afterItems.find((p) => p.planName === '轻享月卡')
  const paid2 = afterItems.find((p) => p.planName === '活力季卡')
  check('接口核对：退款订单为 REFUNDED；另笔活力季卡仍 PAID 且有卡号', refunded?.status === 'REFUNDED' && paid2?.status === 'PAID' && /^MC/.test(paid2?.cardNo || ''), JSON.stringify(afterItems.map((p) => ({ n: p.planName, s: p.status, card: p.cardNo }))).slice(0, 300))
  const cardsR = await apiGet(page, `/api/admin/member-cards?keyword=${encodeURIComponent(nameA)}&pageSize=100`)
  const cards = cardsR.body?.data?.items || []
  check(
    '接口核对：关联会员卡状态同步（轻享月卡 REFUNDED、活力季卡 ACTIVE）',
    cards.some((c) => c.planName === '轻享月卡' && c.status === 'REFUNDED') && cards.some((c) => c.planName === '活力季卡' && c.status === 'ACTIVE'),
    JSON.stringify(cards.map((c) => ({ p: c.planName, s: c.status, no: c.cardNo }))).slice(0, 300),
  )
  P.memberA.activeCardPlan = '活力季卡'
  P.memberA.refundedPlan = '轻享月卡'
  NOTES.push('会员 A 缴费闭环：线下现金轻享月卡 PAID → REFUNDED；待支付活力季卡 → 确认收款 PAID 并开卡 ACTIVE。')
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 9 · 管理员 · 健身项目（新增 → 排课冲突 409 弹窗保留 → 取消 → 删除）
// ═══════════════════════════════════════════════════════════════════════════
async function findFreeClassWindow(page) {
  const [clsR, bkR, coR, veR] = await Promise.all([
    apiGet(page, '/api/admin/classes?scope=upcoming&pageSize=100'),
    apiGet(page, '/api/admin/bookings?type=COACH&scope=upcoming&status=CONFIRMED&pageSize=100'),
    apiGet(page, '/api/admin/coaches/options'),
    apiGet(page, '/api/admin/venues/options'),
  ])
  const classes = clsR.body?.data?.items || []
  const coachBookings = bkR.body?.data?.items || []
  const coaches = (coR.body?.data || []).filter((c) => c.status === 'ACTIVE')
  const venues = (veR.body?.data || []).filter((v) => v.status === 'ACTIVE')
  const overlaps = (list, s, e) => list.some((x) => new Date(x.startTime).getTime() < e && new Date(x.endTime).getTime() > s)
  const preferredCoaches = [...coaches.filter((c) => c.coachNo === 'C001'), ...coaches.filter((c) => c.coachNo !== 'C001')]
  const preferredVenues = [...venues.filter((v) => v.name.includes('瑜伽') || v.name.includes('团课')), ...venues]
  const now = new Date()
  for (let off = 2; off <= 10; off++) {
    for (let hm = 6 * 60; hm <= 21 * 60; hm += 30) {
      const s = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off, Math.floor(hm / 60), hm % 60, 0, 0)
      const e = s.getTime() + 60 * 60000
      if (s.getTime() < Date.now() + 2 * 3600000) continue
      for (const coach of preferredCoaches) {
        const coachBusy = [...classes.filter((c) => c.coachId === coach.id && c.status !== 'CANCELLED'), ...coachBookings.filter((b) => b.coachId === coach.id && b.status === 'CONFIRMED')]
        if (overlaps(coachBusy, s.getTime(), e)) continue
        for (const venue of preferredVenues) {
          const venueBusy = classes.filter((c) => c.venueId === venue.id && c.status !== 'CANCELLED')
          if (overlaps(venueBusy, s.getTime(), e)) continue
          return { coach, venue, startMs: s.getTime(), endMs: e, startText: fmtPicker(s.getTime()), endText: fmtPicker(e) }
        }
      }
    }
  }
  return null
}

async function fillClassForm(page, dlg, win, { name, category, startText, endText }) {
  await dlg.getByPlaceholder('请输入课程名称').fill(name)
  await pickSelect(page, dlg, '课程分类', category)
  await pickSelect(page, dlg, '授课教练', win.coach.name)
  await pickSelect(page, dlg, '上课场地', win.venue.name)
  await setDateTime(page, dlg, '上课时间', startText)
  await setDateTime(page, dlg, '下课时间', endText)
  await page.waitForTimeout(350)
}

async function phaseAdminClasses(page) {
  setGroup('9. 管理员 · 健身项目（新增 → 排课冲突 409 弹窗保留 → 取消 → 删除）')
  await goto(page, '/admin/classes', { settle: 1100 })
  let txt = await pageText(page)
  check('健身项目：列表加载（课程/教练/场地/状态）与“新增课程”入口', /新增课程/.test(txt) && P.demo.instructors.some((name) => txt.includes(name)) && /(报名中|已满员|已结束|已取消)/.test(txt), txt.slice(0, 240))
  await shot(page, 'e2e-08-admin-classes.png')

  const win = await findFreeClassWindow(page)
  check('接口探测到教练+场地均空闲的未来 60 分钟窗口（用于 UI 新增课程）', Boolean(win), '未找到空闲窗口')
  if (!win) return
  NOTES.push(`排课空闲窗口：${win.startText}–${win.endText} 教练=${win.coach.name} 场地=${win.venue.name}`)

  const className = `E2E验收课程${SUF}`
  const conflictName = `E2E冲突课程${SUF}`
  await page.getByRole('button', { name: '新增课程', exact: true }).first().click()
  let dlg = await visibleDialog(page, '新增课程')
  await fillClassForm(page, dlg, win, { name: className, category: '体能训练', startText: win.startText, endText: win.endText })
  const startVal = await dlg.getByPlaceholder('选择开始时间').inputValue()
  const endVal = await dlg.getByPlaceholder('选择结束时间').inputValue()
  check('课程表单已正确填入名称/分类/教练/场地/开始与结束时间', startVal === win.startText && endVal === win.endText, `start=${startVal} end=${endVal} expect=${win.startText}~${win.endText}`)
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const createToast = await toastText(page, /课程已创建/, 8000)
  check('新增课程成功（toast “课程已创建”）', /课程已创建/.test(createToast), `toast=${createToast}`)
  await page.waitForTimeout(1100)

  await searchKeyword(page, '课程名称 / 编号 / 教练 / 场地', className)
  let row = tableRow(page, className)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  let rowTxt = clean(await row.innerText())
  check('新增课程出现在列表（教练/场地/报名中/已约 0）', rowTxt.includes(className) && rowTxt.includes(win.coach.name) && rowTxt.includes(win.venue.name) && /报名中/.test(rowTxt), rowTxt.slice(0, 280))

  // 排课冲突：同教练 + 同场地 + 时间重叠 30 分钟
  await page.getByRole('button', { name: '新增课程', exact: true }).first().click()
  dlg = await visibleDialog(page, '新增课程')
  const conflictStart = fmtPicker(addMinutes(win.startMs, 30))
  const conflictEnd = fmtPicker(addMinutes(win.endMs, 30))
  await fillClassForm(page, dlg, win, { name: conflictName, category: '体能训练', startText: conflictStart, endText: conflictEnd })
  const { resp: conflictResp, toast: conflictToast } = await withExpected4xx(async () => {
    const respP = page.waitForResponse((r) => r.url().includes('/api/admin/classes') && r.request().method() === 'POST', { timeout: 9000 }).catch(() => null)
    await dlg.getByRole('button', { name: '保存', exact: true }).click()
    const resp = await respP
    const toast = await toastText(page, /该教练|该场地|冲突|已有课程|已有预约|时间重叠|已排课|排课/, 8000)
    return { resp, toast }
  })
  let conflictMsg = ''
  let conflictStatus = 0
  if (conflictResp) {
    conflictStatus = conflictResp.status()
    try {
      conflictMsg = (await conflictResp.json())?.message || ''
    } catch {
      /* ignore */
    }
  }
  check('排课冲突被服务端拒绝：HTTP 409 且返回中文冲突原因', conflictStatus === 409 && /[\u4e00-\u9fff]/.test(conflictMsg), `status=${conflictStatus} message=${conflictMsg}`)
  check('排课冲突弹出中文错误提示（该教练/该场地/已有安排/时间重叠）', /该教练|该场地|冲突|已有课程|已有预约|时间重叠|已排课/.test(conflictToast), `toast=${conflictToast}`)
  const stillOpen = await page.locator('.el-dialog:visible').filter({ hasText: '新增课程' }).count()
  const nameKept = stillOpen ? await page.locator('.el-dialog:visible').last().getByPlaceholder('请输入课程名称').inputValue() : ''
  check('冲突后新增课程弹窗仍保留、已填内容未丢失（弹窗保留可修改）', stillOpen >= 1 && nameKept === conflictName, `stillOpen=${stillOpen} name=${nameKept}`)
  await shot(page, 'e2e-19-admin-class-conflict.png')
  await page.locator('.el-dialog:visible').last().getByRole('button', { name: '取消', exact: true }).click()
  await page.waitForTimeout(650)
  const conflictApi = await apiGet(page, `/api/admin/classes?keyword=${encodeURIComponent(conflictName)}`)
  check('冲突课程未落库（按名称查询 total=0）', conflictApi.status === 200 && (conflictApi.body?.data?.total ?? 1) === 0, JSON.stringify(conflictApi.body?.data || {}).slice(0, 200))

  // 取消课程
  row = tableRow(page, className)
  await row.waitFor({ state: 'visible', timeout: 5000 })
  await rowButton(row, '取消').click()
  const cBox = await confirmBox(page, '确定取消课程')
  check('取消课程确认框提示会同步取消已确认预约并释放名额', /取消/.test(cBox) && /预约/.test(cBox) && /一并取消/.test(cBox), cBox.slice(0, 200))
  const cancelToast = await toastText(page, /课程已取消/, 8000)
  check('取消课程成功（toast “课程已取消，相关已确认预约已同步取消”）', /课程已取消/.test(cancelToast), `toast=${cancelToast}`)
  await page.waitForTimeout(1100)
  row = tableRow(page, className)
  rowTxt = clean(await row.innerText())
  check('取消后课程行状态显示“已取消”', /已取消/.test(rowTxt), rowTxt.slice(0, 240))

  // 删除空课程
  await rowButton(row, '删除').click()
  const dBox = await confirmBox(page, '确定删除')
  check('删除课程确认框提示仅无有效预约可删除', /仅无有效预约/.test(dBox), dBox.slice(0, 160))
  const delToast = await toastText(page, /课程已删除/, 8000)
  await page.waitForTimeout(1100)
  const rowsLeft = await page.locator('.el-table:visible .el-table__row').filter({ hasText: className }).count()
  check('取消后删除课程成功，列表不再包含该课程（数据清理）', /课程已删除/.test(delToast) && rowsLeft === 0, `toast=${delToast} rows=${rowsLeft}`)
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 10 · 管理员 · 场地管理 + 器械管理（新增/编辑/状态/删除）
// ═══════════════════════════════════════════════════════════════════════════
async function phaseAdminVenuesEquipment(page) {
  setGroup('10. 管理员 · 场地管理（新增/编辑/维护/恢复/删除）')
  await goto(page, '/admin/venues', { settle: 1100 })
  let txt = await pageText(page)
  check('场地管理：列表加载（力量训练区/有氧燃脂区）与新增入口', /场地管理/.test(txt) && /力量训练区/.test(txt) && /新增场地/.test(txt), txt.slice(0, 220))
  await shot(page, 'e2e-11-admin-venues.png')
  const venueName = `E2E验收场地${SUF}`
  const venueName2 = `${venueName}改`
  await page.getByRole('button', { name: '新增场地', exact: true }).first().click()
  let dlg = await visibleDialog(page, '新增场地')
  await dlg.getByPlaceholder('请输入场地名称').fill(venueName)
  await pickSelect(page, dlg, '场地类型', '团课教室')
  await dlg.getByPlaceholder('如：1F 东侧').fill('3F E2E 验收区')
  await page.waitForTimeout(300)
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const vToast = await toastText(page, /场地已新增/, 8000)
  check('新增场地成功（toast “场地已新增”）', /场地已新增/.test(vToast), `toast=${vToast}`)
  await page.waitForTimeout(1000)
  await searchKeyword(page, '场地名称 / 位置', venueName)
  let row = tableRow(page, venueName)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  let rowTxt = clean(await row.innerText())
  check('新增场地出现在列表（团课教室/位置/可用/20 人）', rowTxt.includes(venueName) && /团课教室/.test(rowTxt) && /3F E2E 验收区/.test(rowTxt) && /可用/.test(rowTxt) && /20/.test(rowTxt), rowTxt.slice(0, 260))
  await rowButton(row, '编辑').click()
  dlg = await visibleDialog(page, '编辑场地')
  await dlg.getByPlaceholder('请输入场地名称').fill(venueName2)
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const veToast = await toastText(page, /场地信息已更新/, 8000)
  check('编辑场地保存成功（toast “场地信息已更新”）', /场地信息已更新/.test(veToast), `toast=${veToast}`)
  await page.waitForTimeout(900)
  await searchKeyword(page, '场地名称 / 位置', venueName2)
  row = tableRow(page, venueName2)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  await rowButton(row, '设为维护').click()
  const vb1 = await confirmBox(page, '确定设为维护')
  check('设为维护确认框提示维护中不可排课', /维护/.test(vb1) && /不可用于排课/.test(vb1), vb1.slice(0, 160))
  const maintToast = await toastText(page, /场地已设为维护中/, 8000)
  await page.waitForTimeout(900)
  row = tableRow(page, venueName2)
  check('场地状态切换为“维护中”', /维护中/.test(clean(await row.innerText())) && /已设为维护中/.test(maintToast), `toast=${maintToast}`)
  await rowButton(row, '恢复可用').click()
  await confirmBox(page, '确定恢复')
  const restoreToast = await toastText(page, /场地已恢复可用/, 8000)
  await page.waitForTimeout(900)
  row = tableRow(page, venueName2)
  check('场地恢复可用', /可用/.test(clean(await row.innerText())) && /已恢复可用/.test(restoreToast), `toast=${restoreToast}`)
  await rowButton(row, '删除').click()
  const vb2 = await confirmBox(page, '确定删除')
  check('删除场地确认框提示仅未被引用的场地可删除', /仅未被课程或器械引用/.test(vb2), vb2.slice(0, 160))
  const vDelToast = await toastText(page, /场地已删除/, 8000)
  await page.waitForTimeout(1000)
  check('临时场地删除成功并从列表消失', /场地已删除/.test(vDelToast) && (await page.locator('.el-table:visible .el-table__row').filter({ hasText: venueName2 }).count()) === 0, `toast=${vDelToast}`)

  // ── 器械管理 ──
  setGroup('11. 管理员 · 器械管理（新增/编辑/报修/恢复/删除）')
  await goto(page, '/admin/equipment', { settle: 1100 })
  txt = await pageText(page)
  check('器械管理：列表加载（器械编号/分类/状态）与新增入口', /器械管理/.test(txt) && /新增器械/.test(txt) && /EQ\d+/.test(txt), txt.slice(0, 220))
  await shot(page, 'e2e-12-admin-equipment.png')
  const eqName = `E2E验收器械${SUF}`
  const eqName2 = `${eqName}改`
  await page.getByRole('button', { name: '新增器械', exact: true }).first().click()
  dlg = await visibleDialog(page, '新增器械')
  await dlg.getByPlaceholder('请输入器械名称').fill(eqName)
  await pickSelect(page, dlg, '器械分类', '力量器械')
  await pickSelect(page, dlg, '所属场地', '力量训练区')
  await dlg.getByPlaceholder('选填，如：舒华').fill('E2E')
  await page.waitForTimeout(300)
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const eqToast = await toastText(page, /器械已新增/, 8000)
  check('新增器械成功（toast “器械已新增”）', /器械已新增/.test(eqToast), `toast=${eqToast}`)
  await page.waitForTimeout(1000)
  await searchKeyword(page, '器械名称 / 编号 / 品牌', eqName)
  row = tableRow(page, eqName)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  rowTxt = clean(await row.innerText())
  check('新增器械出现在列表（力量器械/力量训练区/正常/E2E）', rowTxt.includes(eqName) && /力量器械/.test(rowTxt) && /力量训练区/.test(rowTxt) && /正常/.test(rowTxt) && /E2E/.test(rowTxt), rowTxt.slice(0, 260))
  await rowButton(row, '编辑').click()
  dlg = await visibleDialog(page, '编辑器械')
  await dlg.getByPlaceholder('请输入器械名称').fill(eqName2)
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const eqEditToast = await toastText(page, /器械信息已更新/, 8000)
  check('编辑器械保存成功（toast “器械信息已更新”）', /器械信息已更新/.test(eqEditToast), `toast=${eqEditToast}`)
  await page.waitForTimeout(900)
  await searchKeyword(page, '器械名称 / 编号 / 品牌', eqName2)
  row = tableRow(page, eqName2)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  await rowButton(row, '报修').click()
  const eb1 = await confirmBox(page, '确定报修')
  check('器械报修确认框提示维修期间会员无法使用', /报修/.test(eb1) && /无法选择使用/.test(eb1), eb1.slice(0, 160))
  const repairToast = await toastText(page, /器械已报修，状态为维修中/, 8000)
  await page.waitForTimeout(900)
  row = tableRow(page, eqName2)
  check('器械报修后状态显示“维修中”', /维修中/.test(clean(await row.innerText())) && /已报修/.test(repairToast), `toast=${repairToast}`)
  await rowButton(row, '恢复').click()
  await confirmBox(page, '确定恢复')
  const eqRestoreToast = await toastText(page, /器械已恢复为正常状态/, 8000)
  await page.waitForTimeout(900)
  row = tableRow(page, eqName2)
  check('器械恢复后状态显示“正常”', /正常/.test(clean(await row.innerText())) && /已恢复为正常状态/.test(eqRestoreToast), `toast=${eqRestoreToast}`)
  await rowButton(row, '删除').click()
  const eb2 = await confirmBox(page, '确定删除')
  check('删除器械确认框提示仅无使用记录可删除', /仅无使用记录/.test(eb2), eb2.slice(0, 160))
  const eqDelToast = await toastText(page, /器械已删除/, 8000)
  await page.waitForTimeout(1000)
  check('临时器械删除成功并从列表消失', /器械已删除/.test(eqDelToast) && (await page.locator('.el-table:visible .el-table__row').filter({ hasText: eqName2 }).count()) === 0, `toast=${eqDelToast}`)
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 12 · 管理员 · 收支管理（支出新增 → 检索 → 删除）
// ═══════════════════════════════════════════════════════════════════════════
async function phaseAdminFinance(page) {
  setGroup('12. 管理员 · 收支管理（汇总/报表 + 支出新增/检索/删除）')
  await goto(page, '/admin/finance', { settle: 1300 })
  let txt = await pageText(page)
  check('收支管理展示月度收入、支出、利润与支出分类',
    /本月收入/.test(txt) && /本月支出/.test(txt) && /本月利润/.test(txt) &&
    await reportRows(page, 'revenueTrend').count() === 6 && await reportRows(page, 'categoryBreakdown').count() > 0)
  check('收支管理：支出记录列表与“新增支出”入口', /新增支出/.test(txt) && /支出记录/.test(txt), txt.slice(0, 220))
  await shot(page, 'e2e-09-admin-finance.png')

  const desc = `E2E验收支出${SUF}`
  await page.getByRole('button', { name: '新增支出', exact: true }).first().click()
  const dlg = await visibleDialog(page, '新增支出')
  await pickSelect(page, dlg, '支出分类', '市场推广')
  await dlg.getByPlaceholder('请输入金额').fill('88.88')
  await dlg.getByPlaceholder('请填写支出说明，如：12 月场地房租').fill(desc)
  await page.waitForTimeout(300)
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  const addToast = await toastText(page, /支出记录已添加/, 8000)
  check('新增支出成功（toast “支出记录已添加”）', /支出记录已添加/.test(addToast), `toast=${addToast}`)
  await page.waitForTimeout(1100)
  await searchKeyword(page, '支出说明 / 分类 / 记录人', desc)
  let row = tableRow(page, desc)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  const rowTxt = clean(await row.innerText())
  check('新增支出出现在列表（市场推广 / ¥88.88 / 说明）', rowTxt.includes(desc) && /市场推广/.test(rowTxt) && /88\.88/.test(rowTxt), rowTxt.slice(0, 240))
  await rowButton(row, '删除').click()
  const bTxt = await confirmBox(page, '确定删除')
  check('删除支出确认框提示不可恢复', /删除/.test(bTxt) && /不可恢复/.test(bTxt), bTxt.slice(0, 160))
  const delToast = await toastText(page, /支出记录已删除/, 8000)
  await page.waitForTimeout(1100)
  check('临时支出删除成功并从列表消失', /支出记录已删除/.test(delToast) && (await page.locator('.el-table:visible .el-table__row').filter({ hasText: desc }).count()) === 0, `toast=${delToast}`)
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 13 · 管理员 · 预约管理（类型筛选 + 详情）+ 打卡记录（检索 + 详情）
// ═══════════════════════════════════════════════════════════════════════════
async function phaseAdminBookingsCheckins(page) {
  setGroup('13. 管理员 · 预约管理（类型筛选 / 详情）')
  await goto(page, '/admin/bookings', { settle: 1100 })
  let txt = await pageText(page)
  check('预约管理：列表加载（预约号/会员/项目/状态）与筛选入口', /预约管理/.test(txt) && /(CB|PB)\d+/.test(txt) && /(团课|私教)/.test(txt), txt.slice(0, 240))
  await shot(page, 'e2e-10-admin-bookings.png')
  await page.locator('.el-radio-button').filter({ hasText: '私教' }).first().click()
  await page.waitForTimeout(1000)
  let rowsTxt = await page.locator('.el-table:visible .el-table__row').allInnerTexts()
  check('预约管理切换“私教”：列表非空且均为私教预约', rowsTxt.length >= 1 && rowsTxt.every((t) => /私教/.test(t)), `rows=${rowsTxt.length}`)
  await page.locator('.el-radio-button').filter({ hasText: '团课' }).first().click()
  await page.waitForTimeout(1000)
  rowsTxt = await page.locator('.el-table:visible .el-table__row').allInnerTexts()
  check('预约管理切换“团课”：列表非空且为团课预约', rowsTxt.length >= 1 && rowsTxt.some((t) => /团课/.test(t)), `rows=${rowsTxt.length}`)
  await page.locator('.el-radio-button').filter({ hasText: '全部' }).first().click()
  await page.waitForTimeout(1000)
  const firstRow = page.locator('.el-table:visible .el-table__row').first()
  await firstRow.waitFor({ state: 'visible', timeout: 6000 })
  await rowButton(firstRow, '详情').click()
  const dlg = await visibleDialog(page, '预约详情')
  const dTxt = clean(await dlg.innerText())
  check('预约详情弹窗展示预约号/类型/会员/时间/状态', /预约号/.test(dTxt) && /预约类型/.test(dTxt) && /会员/.test(dTxt) && /开始时间/.test(dTxt) && /预约状态/.test(dTxt), dTxt.slice(0, 240))
  await dlg.getByRole('button', { name: '关闭', exact: true }).click()
  await page.waitForTimeout(500)

  setGroup('14. 管理员 · 打卡记录（汇总 / 检索 / 详情）')
  await goto(page, '/admin/checkins', { settle: 1200 })
  txt = await pageText(page)
  check('打卡记录：汇总统计与明细列表加载', /打卡记录/.test(txt) && /(今日打卡|本周打卡|本月打卡|累计打卡)/.test(txt) && /(打卡时间|使用器械)/.test(txt) && txt.includes(P.demo.member), txt.slice(0, 260))
  await shot(page, 'e2e-13-admin-checkins.png')
  await searchKeyword(page, '会员姓名 / 会员号', P.demo.member)
  const cRow = tableRow(page, P.demo.member)
  await cRow.waitFor({ state: 'visible', timeout: 6000 })
  check('打卡记录按 M1001 的姓名检索有结果', clean(await cRow.innerText()).includes(P.demo.member), clean(await cRow.innerText()).slice(0, 200))
  await rowButton(cRow, '详情').click()
  const cdlg = await visibleDialog(page, '打卡详情')
  const cdTxt = clean(await cdlg.innerText())
  check('打卡详情弹窗展示场地/时长/强度/热量/器械', /场地/.test(cdTxt) && /时长/.test(cdTxt) && /强度/.test(cdTxt) && /热量/.test(cdTxt) && /器械/.test(cdTxt), cdTxt.slice(0, 240))
  await cdlg.getByRole('button', { name: '关闭', exact: true }).click()
  await page.waitForTimeout(500)
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 15 · 管理员退出 / 未登录守卫 / 404
// ═══════════════════════════════════════════════════════════════════════════
async function phaseAdminLogoutAndGuards(browser, page) {
  setGroup('15. 退出登录 / 未登录守卫 / 404')
  const outTxt = await logout(page)
  check('管理员退出登录确认框提示“确定退出登录吗？”', /确定退出登录吗/.test(outTxt), outTxt.slice(0, 120))
  check('管理员退出后回到 /login', new URL(page.url()).pathname === '/login', page.url())
  await page.locator('.login-card').waitFor({ state: 'visible', timeout: 8000 })
  check('上次登录管理员后再次打开普通登录页仍优先会员', await page.locator('.login-card').getAttribute('data-role') === 'MEMBER')
  await goto(page, '/admin/dashboard', { settle: 700 })
  check('未登录访问 /admin/dashboard 被重定向到 /login（带 redirect）', new URL(page.url()).pathname === '/login' && decodeURIComponent(page.url()).includes('/admin/dashboard'), page.url())
  const loginTxt = await pageText(page)
  check('未登录守卫按 role=admin 打开管理员登录', /跃动健身/.test(loginTxt) && await page.locator('.login-card[data-role="ADMIN"] .login-title').isVisible(), loginTxt.slice(0, 100))
  await goto(page, '/no-such-page-e2e', { settle: 700 })
  const nf = await pageText(page)
  check('未知路径展示 404 页面（404 / 页面不存在）', /404/.test(nf) && /页面不存在/.test(nf), nf.slice(0, 140))
  await P.adminCtx.close().catch(() => {})
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 16-22 · 会员 M1001 主流程
// ═══════════════════════════════════════════════════════════════════════════
async function phaseMemberM1001(browser) {
  setGroup('16. 会员 M1001 · 登录 / 首页 / 路由越权守卫')
  const ctx = await browser.newContext({ viewport: DESKTOP, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' })
  const page = await ctx.newPage()
  watchPage(page, 'member')
  await login(page, '会员', 'M1001')
  check('会员 M1001/123456 登录后跳转 /member/home', new URL(page.url()).pathname === '/member/home', page.url())
  await page.locator('.work-header h1').waitFor({ state: 'visible', timeout: 8000 })
  await page.waitForTimeout(1000)
  const identity = await page.locator('.work-header .user-menu').getAttribute('aria-label')
  check('会员端有 9 项菜单，顶栏标识 M1001 的姓名和会员身份', (await page.locator('.role-menu .el-menu-item:visible').count()) === 9 && identity === `${P.demo.member}，会员`, identity)
  await assertDesignBasics(page, '会员端布局')
  let txt = await pageText(page)
  const title = clean(await page.locator('.work-header h1').innerText())
  check('会员首页的标题只在顶栏出现一次', title === '会员首页' && await page.locator('.role-main').getByRole('heading', { name: title, exact: true }).count() === 0, title)
  check('会员首页展示有效会员卡、近期预约、推荐课程和近 7 天训练', /我的会员卡/.test(txt) && /尊享年卡/.test(txt) && /近期预约/.test(txt) && /推荐课程/.test(txt) && /近 7 天训练/.test(txt), txt.slice(0, 260))
  check('会员首页展示卡状态和预约状态', /生效中/.test(txt) && /已预约/.test(txt), txt.slice(0, 200))
  await shot(page, 'e2e-21-member-home.png')
  await assertNoOverflow(page, '会员首页')
  const homeDash = await apiGet(page, '/api/member/dashboard')
  const attendance = homeDash.body?.data?.attendance ?? []
  const training = await page.locator('.el-card').filter({ hasText: '近 7 天训练' }).locator('.el-progress:visible').allInnerTexts()
  check('近 7 天训练的每日时长与接口一致', training.length === 7 && attendance.length === 7 && training.every((value, i) => clean(value) === attendance[i].minutes + ' 分钟'), JSON.stringify(training))
  const homeCard = homeDash.body?.data?.activeCard
  P.member = { totalCheckinsBefore: homeDash.body?.data?.stats?.totalCheckins ?? 0 }
  check('会员首页接口：activeCard 生效中、nextBooking 存在', homeDash.status === 200 && homeCard?.status === 'ACTIVE' && Boolean(homeDash.body?.data?.nextBooking), JSON.stringify({ card: homeCard?.planName, next: homeDash.body?.data?.nextBooking?.itemName }).slice(0, 200))

  const recommended = homeDash.body?.data?.recommendedClasses || []
  const cards = page.locator('.recommendations .session')
  check('推荐课程卡片数量与接口一致', await cards.count() === recommended.length)
  if (recommended.length) {
    const target = recommended[0]
    await cards.first().locator('img').evaluate(img => img.decode())
    await cards.first().getByRole('button', { name: '去预约' }).click()
    const detail = await visibleDialog(page, '课程详情')
    const info = await detail.innerText()
    check('推荐课程打开对应场次详情', info.includes(target.name) && info.includes(target.classNo), target.name)
    await detail.getByRole('button', { name: '关闭', exact: true }).click()
    await detail.waitFor({ state: 'hidden' })
  }

  await goto(page, '/admin/dashboard', { settle: 900 })
  check('会员访问 /admin/dashboard 被守卫重定向回 /member/home', new URL(page.url()).pathname === '/member/home', page.url())

  // ── 买卡 ──
  setGroup('17. 会员 M1001 · 买卡（确认套餐 → 待支付订单 → 模拟支付 → 自动开卡）')
  await goto(page, '/member/cards', { settle: 1300 })
  txt = await pageText(page)
  check('会员卡页：我的会员卡 / 会员卡套餐 / 购买入口', /我的会员卡/.test(txt) && /会员卡套餐/.test(txt) && /轻享月卡/.test(txt) && /购买/.test(txt), txt.slice(0, 220))
  await shot(page, 'e2e-22-member-cards.png')
  const cardsBeforeR = await apiGet(page, '/api/member/cards')
  const cardsBefore = cardsBeforeR.body?.data || []
  const planRow = page.locator('.el-table:visible .el-table__row').filter({ hasText: '轻享月卡' }).filter({ hasText: '购买' }).first()
  await planRow.waitFor({ state: 'visible', timeout: 6000 })
  await rowButton(planRow, '购买').click()
  let dlg = await visibleDialog(page, '确认购买套餐')
  const pTxt = clean(await dlg.innerText())
  check('购买确认弹窗展示轻享月卡 / ¥499.00 / 确认下单', /轻享月卡/.test(pTxt) && /499\.00/.test(pTxt) && /确认下单/.test(pTxt), pTxt.slice(0, 260))
  await dlg.getByRole('button', { name: '确认下单', exact: true }).click()
  const createdToast = await toastText(page, /订单已创建，请在收银台完成支付/, 9000)
  check('确认下单后创建待支付订单并进入收银台', /订单已创建/.test(createdToast), `toast=${createdToast}`)
  const cashier = await visibleDialog(page, '收银台')
  const cashTxt = clean(await cashier.innerText())
  check('收银台明确提示“模拟支付，不会产生真实扣款”', /模拟支付，不会产生真实扣款/.test(cashTxt), cashTxt.slice(0, 300))
  check('收银台提供微信/支付宝/银行卡三种模拟支付方式与确认支付', /微信支付/.test(cashTxt) && /支付宝/.test(cashTxt) && /银行卡/.test(cashTxt) && /确认支付/.test(cashTxt), cashTxt.slice(0, 260))
  await shot(page, 'e2e-23-member-cashier.png')
  await cashier.getByRole('button', { name: '确认支付', exact: true }).click()
  const payToast = await toastText(page, /支付成功，会员卡已开通/, 9000)
  check('模拟支付成功（toast “支付成功，会员卡已开通”）', /支付成功，会员卡已开通/.test(payToast), `toast=${payToast}`)
  await page.waitForTimeout(1500)
  const cardsAfterR = await apiGet(page, '/api/member/cards')
  const cardsAfter = cardsAfterR.body?.data || []
  const today = dateStr(Date.now())
  const newCard = cardsAfter.find((c) => c.planName === '轻享月卡' && c.status === 'ACTIVE' && c.startDate === today)
  check('接口核对：新增一张轻享月卡 ACTIVE（开始日期今天，金额 ¥499）', cardsAfter.length === cardsBefore.length + 1 && Boolean(newCard) && Number(newCard.paidAmount) === 499, JSON.stringify({ before: cardsBefore.length, after: cardsAfter.length, newCard: newCard && { no: newCard.cardNo, status: newCard.status, start: newCard.startDate, amount: newCard.paidAmount } }).slice(0, 300))
  const payList = await apiGet(page, '/api/member/payments?page=1&pageSize=10')
  const newest = payList.body?.data?.items?.[0] || {}
  check('接口核对：最新支付记录 PAID / 轻享月卡 / 微信支付 / SIM 模拟流水号', newest.planName === '轻享月卡' && newest.status === 'PAID' && newest.paymentMethod === 'WECHAT' && /^SIM/.test(newest.transactionNo || ''), JSON.stringify({ n: newest.planName, s: newest.status, m: newest.paymentMethod, t: newest.transactionNo }).slice(0, 200))
  const myCards = page.locator('.el-card:visible').filter({ hasText: '我的会员卡' }).first()
  const myCardRows = myCards.locator('.el-table__row')
  const activated = myCardRows.filter({ hasText: '轻享月卡' }).filter({ hasText: '生效中' })
  check('会员卡列表显示新开通的轻享月卡，张数与接口一致', await activated.count() > 0 && await myCardRows.count() === cardsAfter.length, clean(await myCards.innerText()).slice(0, 260))
  await shot(page, 'e2e-24-member-card-activated.png')

  // ── 课程预约 ──
  setGroup('18. 会员 M1001 · 课程预约（已预约/时间冲突/已满标签 → 无冲突课预约 → 我的预约取消）')
  await goto(page, '/member/classes', { settle: 1300 })
  await page.waitForTimeout(600)
  txt = await pageText(page)
  const paginationTotal = clean(await page.locator('.el-pagination__total').innerText())
  check('课程预约页显示总数及可预约、已预约和时间冲突标签', /共\s*16\s*条/.test(paginationTotal) && /可预约/.test(txt) && /已预约/.test(txt) && /时间冲突/.test(txt), txt.slice(0, 240))
  let seedBookedRow = tableRow(page, '全身力量塑形')
  await seedBookedRow.waitFor({ state: 'visible', timeout: 6000 })
  check('已有预约的课程行显示“已预约”（M1001 种子预约）', /已预约/.test(clean(await seedBookedRow.innerText())), clean(await seedBookedRow.innerText()).slice(0, 200))
  const conflictClsRow = tableRow(page, '搏击有氧')
  await conflictClsRow.waitFor({ state: 'visible', timeout: 6000 })
  check('时间冲突的课程行显示“时间冲突”', /时间冲突/.test(clean(await conflictClsRow.innerText())), clean(await conflictClsRow.innerText()).slice(0, 200))
  await shot(page, 'e2e-25-member-classes.png')
  await assertNoOverflow(page, '会员课程预约')
  await searchKeyword(page, '搜索课程名称 / 教练', '空中瑜伽')
  const fullRow = tableRow(page, '空中瑜伽')
  await fullRow.waitFor({ state: 'visible', timeout: 6000 })
  check('已满课程行显示“已满”且不提供“立即预约”', /已满/.test(clean(await fullRow.innerText())) && (await rowButton(fullRow, '立即预约').count()) === 0, clean(await fullRow.innerText()).slice(0, 240))
  await page.getByRole('button', { name: '重置', exact: true }).first().click()
  await page.waitForTimeout(1100)

  const clsR = await apiGet(page, '/api/member/classes?pageSize=100')
  const clsItems = clsR.body?.data?.items || []
  const cand = clsItems.find((c) => c.status === 'OPEN' && !c.booked && !c.conflict && c.availableSeats > 0)
  check('接口探测到当前会员可预约的无冲突课程', Boolean(cand), JSON.stringify(clsItems.filter((c) => c.status === 'OPEN').slice(0, 3).map((c) => ({ n: c.name, booked: c.booked, conflict: c.conflict }))))
  if (!cand) return
  P.classBook = cand
  await searchKeyword(page, '搜索课程名称 / 教练', cand.name)
  let row = tableRow(page, cand.name)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  await rowButton(row, '立即预约').click()
  const bBox = await confirmBox(page, '确定预约')
  check('预约确认框展示课程名称/时间/地点', bBox.includes(cand.name) && /预约/.test(bBox) && /地点/.test(bBox), bBox.slice(0, 220))
  const bookToast = await toastText(page, /预约成功/, 8000)
  check('预约无冲突课程成功（toast “预约成功”）', /预约成功/.test(bookToast), `toast=${bookToast}`)
  await page.waitForTimeout(1300)
  row = tableRow(page, cand.name)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  const bookedRowTxt = clean(await row.innerText())
  check('预约后该课程行显示“已预约”且不再提供“立即预约”', /已预约/.test(bookedRowTxt) && (await rowButton(row, '立即预约').count()) === 0, bookedRowTxt.slice(0, 240))
  await shot(page, 'e2e-26-member-classes-booked.png')
  const clsAfter = await apiGet(page, '/api/member/classes?pageSize=100')
  const cAfter = (clsAfter.body?.data?.items || []).find((c) => c.id === cand.id)
  check('接口核对：课程 booked=true 且生成 myBookingId', cAfter?.booked === true && Boolean(cAfter?.myBookingId), JSON.stringify({ booked: cAfter?.booked, myBookingId: cAfter?.myBookingId }).slice(0, 120))

  await goto(page, '/member/bookings', { settle: 1200 })
  row = tableRow(page, cand.name)
  await row.waitFor({ state: 'visible', timeout: 6000 })
  check('我的预约-团课预约（即将开始）出现刚预约的课程', /已预约/.test(clean(await row.innerText())) && clean(await row.innerText()).includes(cand.name), clean(await row.innerText()).slice(0, 200))
  await rowButton(row, '取消预约').click()
  const cBox = await confirmBox(page, '确定取消')
  check('取消团课预约确认框提示取消后名额释放', /取消/.test(cBox) && /释放/.test(cBox), cBox.slice(0, 200))
  const cancelToast = await toastText(page, /预约已取消/, 8000)
  check('取消团课预约成功（toast “预约已取消”）', /预约已取消/.test(cancelToast), `toast=${cancelToast}`)
  await page.waitForTimeout(1300)
  check('取消后“即将开始”列表不再显示该课程预约', (await page.locator('.el-table:visible .el-table__row').filter({ hasText: cand.name }).count()) === 0, `rows=${await page.locator('.el-table:visible .el-table__row').filter({ hasText: cand.name }).count()}`)
  const clsAfterCancel = await apiGet(page, '/api/member/classes?pageSize=100')
  const cAfterCancel = (clsAfterCancel.body?.data?.items || []).find((c) => c.id === cand.id)
  check('接口核对：取消后课程 booked=false、myBookingId=null', cAfterCancel?.booked === false && cAfterCancel?.myBookingId == null, JSON.stringify({ booked: cAfterCancel?.booked, myBookingId: cAfterCancel?.myBookingId }).slice(0, 120))

  // ── 私教预约 ──
  setGroup('19. 会员 M1001 · 私教预约（选教练/时段 → 提交 → 我的预约取消）')
  const coachesR = await apiGet(page, '/api/member/coaches')
  const coaches = coachesR.body?.data || []
  const coach01 = coaches.find((c) => c.coachNo === 'C001')
  const slotsR = coach01 ? await apiGet(page, `/api/member/coaches/${coach01.id}/slots`) : { body: { data: [] } }
  const availSlots = slotsR.body?.data || []
  const myClassBk = (await apiGet(page, '/api/member/class-bookings?scope=upcoming&pageSize=100')).body?.data?.items || []
  const myCoachBk = (await apiGet(page, '/api/member/coach-bookings?scope=upcoming&pageSize=100')).body?.data?.items || []
  const busy = [...myClassBk, ...myCoachBk]
  const slot = availSlots.find((s) => !busy.some((b) => new Date(b.startTime).getTime() < new Date(s.endTime).getTime() && new Date(b.endTime).getTime() > new Date(s.startTime).getTime()))
  check('接口探测到教练 coach01 的可约时段（且不与 M1001 现有预约冲突）', Boolean(coach01 && slot), JSON.stringify({ coach: coach01?.name, slots: availSlots.length }).slice(0, 120))
  if (coach01 && slot) {
    const startD = new Date(slot.startTime)
    const endD = new Date(slot.endTime)
    const dateTxt = dateStr(startD.getTime())
    const timeTxt = `${pad2(startD.getHours())}:${pad2(startD.getMinutes())} - ${pad2(endD.getHours())}:${pad2(endD.getMinutes())}`
    P.slot = { coachId: coach01.id, startTime: slot.startTime, dateTxt, timeTxt }
    await goto(page, '/member/coaches', { settle: 1300 })
    txt = await pageText(page)
    check('私教预约页：教练列表与“选择/预约”入口', /教练列表/.test(txt) && coach01.name === P.demo.coach && txt.includes(coach01.name) && /选择/.test(txt), txt.slice(0, 240))
    await shot(page, 'e2e-27-member-coaches.png')
    const coachRow = tableRow(page, coach01.name)
    await coachRow.waitFor({ state: 'visible', timeout: 6000 })
    await rowButton(coachRow, '选择').click()
    await page.waitForTimeout(1300)
    const slotRow = page.locator('.el-table:visible .el-table__row').filter({ hasText: dateTxt }).filter({ hasText: timeTxt }).filter({ hasText: '预约' }).first()
    await slotRow.waitFor({ state: 'visible', timeout: 7000 })
    check('选择教练后展示其可约时段（目标时段行可见）', clean(await slotRow.innerText()).includes(timeTxt), clean(await slotRow.innerText()).slice(0, 200))
    await rowButton(slotRow, '预约').click()
    const pdlg = await visibleDialog(page, '预约私教')
    const pdTxt = clean(await pdlg.innerText())
    check('私教预约弹窗展示教练/课时费/预约时间与训练目标/备注输入', pdTxt.includes(coach01.name) && /课时费/.test(pdTxt) && /预约时间/.test(pdTxt) && /训练目标/.test(pdTxt), pdTxt.slice(0, 260))
    await pdlg.getByPlaceholder('例如：增肌塑形、体态矫正').fill('E2E 验收 · 体态评估')
    await pdlg.getByPlaceholder('训练偏好或注意事项（选填）').fill(`E2E 自动化私教预约 ${RUN}`)
    await page.waitForTimeout(300)
    await shot(page, 'e2e-28-member-private-booking-dialog.png')
    await pdlg.getByRole('button', { name: '提交预约', exact: true }).click()
    const pToast = await toastText(page, /私教预约成功/, 9000)
    check('私教预约成功（toast “私教预约成功”）', /私教预约成功/.test(pToast), `toast=${pToast}`)
    await page.waitForTimeout(1400)
    const pbR = await apiGet(page, '/api/member/coach-bookings?scope=upcoming&pageSize=100')
    const pb = (pbR.body?.data?.items || []).find((b) => b.startTime === slot.startTime)
    check('接口核对：新增 CONFIRMED 私教预约（教练/时段与所选一致）', pb?.status === 'CONFIRMED' && pb?.coachId === coach01.id && pb?.startTime === slot.startTime, JSON.stringify({ status: pb?.status, start: pb?.startTime, coach: pb?.coachName }).slice(0, 160))

    await goto(page, '/member/bookings', { settle: 1100 })
    await page.locator('.el-tabs__item').filter({ hasText: '私教预约' }).first().click()
    await page.waitForTimeout(1300)
    const pRow = page.locator('.el-table:visible .el-table__row').filter({ hasText: timeTxt }).first()
    await pRow.waitFor({ state: 'visible', timeout: 7000 })
    const pRowTxt = clean(await pRow.innerText())
    check('我的预约-私教预约出现刚预约的时段（已预约）', /已预约/.test(pRowTxt) && /私教/.test(pRowTxt) && pRowTxt.includes(timeTxt), pRowTxt.slice(0, 240))
    await shot(page, 'e2e-29-member-bookings.png')
    await rowButton(pRow, '取消预约').click()
    const pcBox = await confirmBox(page, '确定取消')
    check('取消私教预约确认框提示取消后名额释放', /取消/.test(pcBox) && /释放/.test(pcBox), pcBox.slice(0, 200))
    const pcToast = await toastText(page, /预约已取消/, 9000)
    check('取消私教预约成功（toast “预约已取消”）', /预约已取消/.test(pcToast), `toast=${pcToast}`)
    await page.waitForTimeout(1300)
    check('取消后私教“即将开始”列表不再显示该预约', (await page.locator('.el-table:visible .el-table__row').filter({ hasText: timeTxt }).count()) === 0, `rows=${await page.locator('.el-table:visible .el-table__row').filter({ hasText: timeTxt }).count()}`)
    const pbAfter = await apiGet(page, '/api/member/coach-bookings?scope=upcoming&pageSize=100')
    check('接口核对：取消后 upcoming 不再包含该私教预约', !(pbAfter.body?.data?.items || []).some((b) => b.startTime === slot.startTime), 'still present')
    const slotsAfter = await apiGet(page, `/api/member/coaches/${coach01.id}/slots`)
    check('接口核对：取消后时段恢复可约（slot 重新出现在可约列表）', (slotsAfter.body?.data || []).some((s) => s.id === slot.id), 'slot not restored')
  }

  // ── 健身打卡 ──
  setGroup('20. 会员 M1001 · 健身打卡（场地/时长/强度/器械/备注）')
  await goto(page, '/member/checkins', { settle: 1400 })
  txt = await pageText(page)
  check('健身打卡页：统计、填写表单（场地/强度/时长/器械/备注）与历史列表', /填写打卡/.test(txt) && /打卡场地/.test(txt) && /运动强度/.test(txt) && /打卡时长/.test(txt) && /使用器械/.test(txt) && /打卡历史/.test(txt), txt.slice(0, 260))
  const venuesR = await apiGet(page, '/api/member/venues')
  const venues = venuesR.body?.data || []
  let pickedVenue = null
  let pickedEquipment = []
  for (const v of venues) {
    const eqR = await apiGet(page, `/api/member/equipment?venueId=${v.id}`)
    const eqs = eqR.body?.data || []
    if (eqs.length >= 2) {
      pickedVenue = v
      pickedEquipment = eqs.slice(0, 2)
      break
    }
    if (!pickedVenue && eqs.length >= 1) {
      pickedVenue = v
      pickedEquipment = eqs.slice(0, 1)
    }
  }
  check('接口探测到可用场地及正常器械（用于打卡）', Boolean(pickedVenue && pickedEquipment.length >= 1), JSON.stringify({ venues: venues.length }).slice(0, 80))
  if (pickedVenue) {
    await pickSelect(page, page.locator('.page'), '打卡场地', pickedVenue.name)
    await page.waitForTimeout(1100)
    const equipItem = formItem(page.locator('.page'), '使用器械')
    await equipItem.locator('.el-select__wrapper').first().click()
    await page.waitForTimeout(600)
    const edd = page.locator('.el-select-dropdown:visible').last()
    await edd.waitFor({ state: 'visible', timeout: 5000 })
    for (const eq of pickedEquipment) {
      await edd.locator('.el-select-dropdown__item').filter({ hasText: eq.name }).first().click()
      await page.waitForTimeout(350)
    }
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
    await page.locator('.el-radio-button').filter({ hasText: '高强度' }).first().click()
    await page.waitForTimeout(250)
    await page.locator('.el-form-item').filter({ hasText: '打卡时长' }).getByRole('button', { name: '90 分钟', exact: true }).click()
    await page.waitForTimeout(300)
    const note = `E2E验收打卡 ${RUN} · 力量训练`
    await page.getByPlaceholder('训练内容或感受（选填）').fill(note)
    await page.waitForTimeout(400)
    const durationVal = await page.locator('.el-form-item').filter({ hasText: '打卡时长' }).locator('input').first().inputValue()
    const equipTxt = clean(await equipItem.innerText())
    check('打卡表单已填写：场地 / 90 分钟 / 高强度 / 器械 / 备注', durationVal === '90' && /高强度/.test(await page.locator('.el-form-item').filter({ hasText: '运动强度' }).innerText()) && pickedEquipment.every((eq) => equipTxt.includes(eq.name)), `duration=${durationVal} equip=${equipTxt.slice(0, 80)}`)
    await shot(page, 'e2e-30-member-checkins.png')
    await page.getByRole('button', { name: '提交打卡', exact: true }).click()
    const ckToast = await toastText(page, /打卡成功，已记录本次训练/, 9000)
    check('健身打卡提交成功（toast “打卡成功，已记录本次训练”）', /打卡成功，已记录本次训练/.test(ckToast), `toast=${ckToast}`)
    await page.waitForTimeout(1500)
    const ckR = await apiGet(page, '/api/member/checkins?page=1&pageSize=10')
    const ck = (ckR.body?.data?.items || []).find((i) => i.note === note)
    const expCal = 90 * 9
    check('接口核对：新打卡含场地/90 分钟/高强度/器械/热量 810', Boolean(ck) && ck.venueId === pickedVenue.id && ck.durationMinutes === 90 && ck.intensity === 'HIGH' && ck.calories === expCal && (ck.equipment || []).length === pickedEquipment.length, JSON.stringify({ venue: ck?.venueName, d: ck?.durationMinutes, i: ck?.intensity, cal: ck?.calories, eq: (ck?.equipment || []).map((e) => e.name) }).slice(0, 240))
    const dashAfterCk = await apiGet(page, '/api/member/dashboard')
    check('接口核对：打卡后累计打卡次数 +1', dashAfterCk.body?.data?.stats?.totalCheckins === P.member.totalCheckinsBefore + 1, `${dashAfterCk.body?.data?.stats?.totalCheckins} vs ${P.member.totalCheckinsBefore}+1`)
    const histCard = page.locator('.el-card:visible').filter({ hasText: '打卡历史' }).first()
    const firstHist = histCard.locator('.el-table__row').first()
    await firstHist.waitFor({ state: 'visible', timeout: 7000 })
    const histTxt = clean(await firstHist.innerText())
    check('页面打卡历史首行显示新记录（场地/90 分钟/高强度/器械/备注）', histTxt.includes(pickedVenue.name) && /90 分钟/.test(histTxt) && /高强度/.test(histTxt) && pickedEquipment.every((eq) => histTxt.includes(eq.name)) && histTxt.includes(note), histTxt.slice(0, 300))
  }

  // ── 个人资料 ──
  setGroup('21. 会员 M1001 · 个人资料保存（改后恢复）')
  await goto(page, '/member/profile', { settle: 1300 })
  const notesInput = page.getByPlaceholder('选填：训练目标、身体情况或其它需要说明的信息')
  await notesInput.waitFor({ state: 'visible', timeout: 7000 })
  txt = await pageText(page)
  check('个人资料页：档案摘要 + 可编辑表单（姓名/手机号/邮箱/备注等）', /个人资料/.test(txt) && /会员号/.test(txt) && /姓名/.test(txt) && /手机号/.test(txt) && /邮箱/.test(txt) && /保存修改/.test(txt), txt.slice(0, 240))
  await shot(page, 'e2e-31-member-profile.png')
  const origNote = await notesInput.inputValue()
  const newNote = origNote ? `${origNote} E2E-${RUN}` : `E2E-${RUN}`
  await notesInput.fill(newNote)
  await page.waitForTimeout(350)
  await page.getByRole('button', { name: '保存修改', exact: true }).click()
  const saveToast = await toastText(page, /个人资料已保存/, 8000)
  check('个人资料保存成功（toast “个人资料已保存”）', /个人资料已保存/.test(saveToast), `toast=${saveToast}`)
  await page.waitForTimeout(1000)
  const prof1 = await apiGet(page, '/api/member/profile')
  check('接口核对：备注已持久化为新内容', prof1.body?.data?.notes === newNote, `notes=${String(prof1.body?.data?.notes).slice(0, 80)}`)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle', { timeout: 9000 }).catch(() => {})
  await page.waitForTimeout(1300)
  check('刷新后个人备注仍为新内容（持久化）', (await page.getByPlaceholder('选填：训练目标、身体情况或其它需要说明的信息').inputValue()) === newNote)
  await page.getByPlaceholder('选填：训练目标、身体情况或其它需要说明的信息').fill(origNote)
  await page.waitForTimeout(350)
  await page.getByRole('button', { name: '保存修改', exact: true }).click()
  const restoreToast = await toastText(page, /个人资料已保存/, 8000)
  await page.waitForTimeout(1000)
  const prof2 = await apiGet(page, '/api/member/profile')
  check('恢复原始备注并保存成功（M1001 演示资料已还原）', /个人资料已保存/.test(restoreToast) && prof2.body?.data?.notes === origNote, `toast=${restoreToast} notes=${String(prof2.body?.data?.notes).slice(0, 60)}`)

  await phaseFeedback(browser, page)

  setGroup('22. 会员退出 / 未登录守卫')
  await logout(page)
  check('会员退出登录后回到 /login', new URL(page.url()).pathname === '/login', page.url())
  await goto(page, '/member/home', { settle: 800 })
  check('退出后访问 /member/home 被重定向到 /login', new URL(page.url()).pathname === '/login', page.url())
  await ctx.close()
}

async function phaseFeedback(browser, member) {
  setGroup('21a. 会员提交意见 → 管理员查看并回复 → 会员收到回复')
  const content = `周末加一节瑜伽课（${RUN}）`
  const reply = `已记录周末瑜伽课的建议，感谢反馈。（${RUN}）`
  await member.getByRole('menuitem', { name: '意见反馈', exact: true }).click()
  await member.waitForURL('**/member/feedback')
  const form = member.locator('.feedback-form')
  await form.waitFor({ state: 'visible' })
  await assertNoOverflow(member, '意见反馈')
  await form.getByText('课程安排', { exact: true }).click()
  await form.locator('textarea').fill(content)
  await form.getByRole('button', { name: '提交反馈' }).click()
  const record = member.locator('.feedback-item').filter({ hasText: content })
  await record.waitFor({ state: 'visible', timeout: 7000 })
  const pending = await record.innerText()
  check('会员历史记录出现新反馈、分类和待回复状态', pending.includes('课程安排') && pending.includes('待回复'), pending)

  const ctx = await browser.newContext({ viewport: DESKTOP, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' })
  try {
    const admin = await ctx.newPage()
    watchPage(admin, 'feedback-admin')
    await login(admin, '管理员', 'admin')
    await goto(admin, '/admin/feedback')
    const toolbar = admin.locator('.feedback-page .toolbar')
    await toolbar.locator('.el-input input').first().fill(RUN)
    const [found] = await Promise.all([
      admin.waitForResponse(res => {
        const url = new URL(res.url())
        return url.pathname === '/api/admin/feedback' && url.searchParams.get('keyword') === RUN
      }, { timeout: 7000 }),
      toolbar.getByRole('button', { name: '查询', exact: true }).click(),
    ])
    const result = await found.json()
    const row = tableRow(admin, RUN)
    await row.waitFor({ state: 'visible', timeout: 7000 })
    check('管理员按反馈内容检索到唯一待回复记录', result.data?.total === 1 && (await row.innerText()).includes('待回复'))
    await rowButton(row, '查看详情').click()
    const dialog = await visibleDialog(admin, '反馈详情')
    const details = await dialog.innerText()
    check('反馈详情显示提交会员、分类及完整内容', details.includes(P.demo.member) && details.includes('课程安排') && details.includes(content), details)
    await shot(admin, 'e2e-40-admin-feedback.png')
    await dialog.locator('textarea').fill(reply)
    await dialog.getByRole('button', { name: '发送回复' }).click()
    const replied = row.getByText('已回复', { exact: true })
    await replied.waitFor({ state: 'visible', timeout: 7000 })
    check('管理员回复后列表不再显示待回复', !(await row.innerText()).includes('待回复'))
  } finally {
    await ctx.close()
  }

  await goto(member, '/member/feedback')
  const text = await record.innerText({ timeout: 7000 })
  check('会员重新打开历史记录可见该条反馈的管理员回复', text.includes('已回复') && text.includes(reply), text)
  await shot(member, 'e2e-41-member-feedback.png')
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 23-26 · 教练 coach01 主流程
// ═══════════════════════════════════════════════════════════════════════════
async function findFreeCoachSlot(page) {
  const [slotsR, bkR] = await Promise.all([
    apiGet(page, '/api/coach/slots?scope=all'),
    apiGet(page, '/api/coach/bookings?type=ALL&scope=all&pageSize=100'),
  ])
  const slots = slotsR.body?.data || []
  const bookings = (bkR.body?.data?.items || []).filter((b) => b.status === 'CONFIRMED' && new Date(b.endTime).getTime() > Date.now())
  const busy = [...slots, ...bookings]
  const now = new Date()
  for (let off = 1; off <= 9; off++) {
    for (let hm = 6 * 60; hm <= 21 * 60; hm += 30) {
      const s = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off, Math.floor(hm / 60), hm % 60, 0, 0)
      const e = new Date(s.getTime() + 60 * 60000)
      if (s.getTime() < Date.now() + 60 * 60000) continue
      if (busy.some((b) => new Date(b.startTime).getTime() < e.getTime() && new Date(b.endTime).getTime() > s.getTime())) continue
      return { startMs: s.getTime(), endMs: e.getTime(), startText: fmtPicker(s.getTime()), endText: fmtPicker(e.getTime()) }
    }
  }
  return null
}

async function phaseCoach01(browser) {
  setGroup('23. 教练 coach01 · 登录 / 工作台')
  const ctx = await browser.newContext({ viewport: DESKTOP, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' })
  const page = await ctx.newPage()
  watchPage(page, 'coach')
  await login(page, '教练', 'coach01')
  check('教练 coach01/123456 登录后跳转 /coach/dashboard', new URL(page.url()).pathname === '/coach/dashboard', page.url())
  await page.locator('.work-header h1').waitFor({ state: 'visible', timeout: 8000 })
  await page.waitForTimeout(1000)
  const identity = await page.locator('.work-header .user-menu').getAttribute('aria-label')
  check('教练端有 5 项菜单，顶栏标识 coach01 的姓名和教练身份', (await page.locator('.role-menu .el-menu-item:visible').count()) === 5 && identity === `${P.demo.coach}，教练`, identity)
  await assertDesignBasics(page, '教练端布局')
  let txt = await pageText(page)
  check('教练工作台展示排期、学员活跃榜、预约和训练记录', /教练工作台/.test(txt) && /未来 7 天排期/.test(txt) && /学员活跃榜/.test(txt) && /今日预约/.test(txt) && /近期预约/.test(txt) && /最近训练记录/.test(txt), txt.slice(0, 260))
  const coachDash = await apiGet(page, '/api/coach/dashboard')
  const weekly = coachDash.body?.data?.weeklySessions ?? []
  const sessions = await page.locator('.el-card').filter({ hasText: '未来 7 天排期' }).locator('.el-progress:visible').allInnerTexts()
  check('未来 7 天排期的每日课程数与接口一致', sessions.length === 7 && weekly.length === 7 && sessions.every((value, i) => clean(value) === weekly[i].count + ' 节'), JSON.stringify(sessions))
  const cds = coachDash.body?.data?.stats || {}
  check('教练工作台接口：totalStudents/monthSessions 等数据非空', coachDash.status === 200 && cds.totalStudents > 0 && cds.monthSessions > 0, JSON.stringify(cds).slice(0, 200))
  await shot(page, 'e2e-32-coach-dashboard.png')
  await assertNoOverflow(page, '教练工作台')

  setGroup('24. 教练 coach01 · 预约排期（类型/时间筛选 + 详情）')
  await goto(page, '/coach/bookings', { settle: 1200 })
  txt = await pageText(page)
  check('预约排期：Tabs（全部/私教/团课）+ 时间范围 + 预约列表', /预约排期/.test(txt) && /全部/.test(txt) && /私教/.test(txt) && /团课/.test(txt) && /(即将开始|历史)/.test(txt) && /查看/.test(txt), txt.slice(0, 260))
  await page.locator('.el-tabs__item').filter({ hasText: '私教' }).first().click()
  await page.waitForTimeout(1100)
  let rowsTxt = await page.locator('.el-table:visible .el-table__row').allInnerTexts()
  check('预约排期切换“私教”Tab：列表非空且为私教', rowsTxt.length >= 1 && rowsTxt.every((t) => /私教/.test(t)), `rows=${rowsTxt.length}`)
  await shot(page, 'e2e-33-coach-bookings.png')
  await page.locator('.el-tabs__item').filter({ hasText: '团课' }).first().click()
  await page.waitForTimeout(1100)
  rowsTxt = await page.locator('.el-table:visible .el-table__row').allInnerTexts()
  check('预约排期切换“团课”Tab：列表非空且为团课', rowsTxt.length >= 1 && rowsTxt.some((t) => /团课/.test(t)), `rows=${rowsTxt.length}`)
  await page.locator('.el-tabs__item').filter({ hasText: '全部' }).first().click()
  await page.waitForTimeout(1100)
  const firstRow = page.locator('.el-table:visible .el-table__row').first()
  await firstRow.waitFor({ state: 'visible', timeout: 6000 })
  await rowButton(firstRow, '查看').click()
  const dlg = await visibleDialog(page, '预约详情')
  const dTxt = clean(await dlg.innerText())
  check('预约详情弹窗展示预约编号/类型/学员/项目/时间', /预约编号/.test(dTxt) && /预约类型/.test(dTxt) && /学员/.test(dTxt) && /项目/.test(dTxt) && /开始时间/.test(dTxt), dTxt.slice(0, 260))
  await dlg.getByRole('button', { name: '关闭', exact: true }).click()
  await page.waitForTimeout(500)

  setGroup('25. 教练 coach01 · 学员详情 → 新增训练记录 → 删除')
  await goto(page, '/coach/students', { settle: 1200 })
  txt = await pageText(page)
  check('我的学员：学员列表与查询入口加载', /我的学员/.test(txt) && /查询/.test(txt) && (await page.locator('.el-table:visible .el-table__row').count()) >= 1, txt.slice(0, 220))
  await searchKeyword(page, '搜索姓名 / 会员号 / 手机号', P.demo.member)
  const stuRow = tableRow(page, P.demo.member)
  await stuRow.waitFor({ state: 'visible', timeout: 7000 })
  await rowButton(stuRow, '查看详情').click()
  const drawer = page.locator('.el-drawer:visible').last()
  await drawer.waitFor({ state: 'visible', timeout: 7000 })
  await page.waitForTimeout(1200)
  const drTxt = clean(await drawer.innerText())
  check('学员详情抽屉：会员信息/统计/预约/打卡/训练记录与“新增训练记录”', drTxt.includes(`学员详情 · ${P.demo.member}`) && drTxt.includes('M1001') && /训练记录/.test(drTxt) && /新增训练记录/.test(drTxt) && /(预约|打卡)/.test(drTxt), drTxt.slice(0, 280))
  await shot(page, 'e2e-34-coach-student-detail.png')
  await drawer.getByRole('button', { name: '新增训练记录', exact: true }).click()
  const rdlg = await visibleDialog(page, '新增训练记录')
  const rTxt = clean(await rdlg.innerText())
  check('新增训练记录弹窗：学员预选 M1001，含日期/时长/内容/强度/备注', rTxt.includes(P.demo.member) && /训练日期/.test(rTxt) && /训练时长/.test(rTxt) && /训练内容/.test(rTxt) && /训练强度/.test(rTxt), rTxt.slice(0, 260))
  const recContent = `E2E训练记录${SUF} · 核心稳定与呼吸`
  const recNote = `E2E 自动化验收 ${RUN}`
  await rdlg.getByPlaceholder('例如：下肢力量基础：深蹲与硬拉').fill(recContent)
  await rdlg.getByPlaceholder('选填：动作完成情况、课后建议等').fill(recNote)
  await page.waitForTimeout(300)
  await rdlg.getByRole('button', { name: '保存记录', exact: true }).click()
  const recToast = await toastText(page, /训练记录已添加/, 9000)
  check('新增训练记录成功（toast “训练记录已添加”）', /训练记录已添加/.test(recToast), `toast=${recToast}`)
  await page.waitForTimeout(1600)
  const drTxt2 = clean(await drawer.innerText())
  check('学员详情刷新后出现新增训练记录（内容/备注/60 分钟/适中）', drTxt2.includes(recContent) && drTxt2.includes(recNote) && /60 分钟/.test(drTxt2) && /适中/.test(drTxt2), drTxt2.slice(-260))
  await drawer.locator('.el-drawer__body').evaluate((el) => { el.scrollTop = el.scrollHeight }).catch(() => {})
  await page.waitForTimeout(450)
  await shot(page, 'e2e-35-coach-training-record.png')
  const recRow = drawer.locator('.el-table__row').filter({ hasText: recContent }).first()
  await recRow.waitFor({ state: 'visible', timeout: 7000 })
  await rowButton(recRow, '删除').click()
  const rb = await confirmBox(page, '确定删除')
  check('删除训练记录确认框提示不可恢复', /训练记录/.test(rb) && /不可恢复/.test(rb), rb.slice(0, 180))
  const recDelToast = await toastText(page, /训练记录已删除/, 9000)
  await page.waitForTimeout(1500)
  check('训练记录删除成功并从学员详情消失', /训练记录已删除/.test(recDelToast) && !clean(await drawer.innerText()).includes(recContent), `toast=${recDelToast}`)
  await drawer.locator('.el-drawer__close-btn').click().catch(async () => {
    await page.keyboard.press('Escape')
  })
  await page.waitForTimeout(800)

  setGroup('26. 教练 coach01 · 训练记录页 + 可约时段新增/删除')
  await goto(page, '/coach/records', { settle: 1200 })
  txt = await pageText(page)
  check('训练记录页：列表加载 + 新增入口，已删除的 E2E 记录不残留', /训练记录/.test(txt) && /新增训练记录/.test(txt) && /查询/.test(txt) && (await page.locator('.el-table:visible .el-table__row').count()) >= 1 && !txt.includes(recContent), txt.slice(0, 220))

  await goto(page, '/coach/schedule', { settle: 1200 })
  txt = await pageText(page)
  check('可约时间：时段列表（含已预约/可预约）与“新增可约时段”入口', /可约时间/.test(txt) && /新增可约时段/.test(txt) && /(已预约|可预约)/.test(txt), txt.slice(0, 240))
  const bookedRow = page.locator('.el-table:visible .el-table__row').filter({ hasText: '已预约' }).first()
  await bookedRow.waitFor({ state: 'visible', timeout: 6000 }).catch(() => {})
  check('已预约时段不提供删除按钮（不可删除）', (await bookedRow.count()) >= 1 && (await bookedRow.locator('button').filter({ hasText: '删除' }).count()) === 0, `bookedRows=${await bookedRow.count()}`)
  const win = await findFreeCoachSlot(page)
  check('接口探测到 coach01 可用于新增的空闲 60 分钟时段', Boolean(win), '未找到空闲时段')
  if (win) {
    NOTES.push(`教练新增可约时段窗口：${win.startText}–${win.endText}`)
    const note = `E2E验收时段${SUF}`
    await page.getByRole('button', { name: '新增可约时段', exact: true }).first().click()
    const dlg2 = await visibleDialog(page, '新增可约时段')
    await setDateTime(page, dlg2, '开始时间', win.startText)
    await setDateTime(page, dlg2, '结束时间', win.endText)
    await dlg2.getByPlaceholder('选填，如：瑜伽私教 · 体态评估').fill(note)
    await page.waitForTimeout(300)
    await dlg2.getByRole('button', { name: '保存', exact: true }).click()
    const slotToast = await toastText(page, /可约时段已添加/, 9000)
    check('新增可约时段成功（toast “可约时段已添加”）', /可约时段已添加/.test(slotToast), `toast=${slotToast}`)
    await page.waitForTimeout(1400)
    const newSlotRow = page.locator('.el-table:visible .el-table__row').filter({ hasText: note }).first()
    await newSlotRow.waitFor({ state: 'visible', timeout: 7000 })
    const nsTxt = clean(await newSlotRow.innerText())
    check('新增时段出现在列表（时间/可预约/备注）', nsTxt.includes(note) && nsTxt.includes(win.startText.slice(11)) && /可预约/.test(nsTxt), nsTxt.slice(0, 220))
    await shot(page, 'e2e-36-coach-schedule.png')
    await rowButton(newSlotRow, '删除').click()
    const sBox = await confirmBox(page, '确定删除')
    check('删除可约时段确认框提示学员将无法预约', /可约时段/.test(sBox) && /无法预约/.test(sBox), sBox.slice(0, 180))
    const sdToast = await toastText(page, /可约时段已删除/, 9000)
    await page.waitForTimeout(1300)
    check('可约时段删除成功并从列表消失', /可约时段已删除/.test(sdToast) && (await page.locator('.el-table:visible .el-table__row').filter({ hasText: note }).count()) === 0, `toast=${sdToast}`)
  }

  await goto(page, '/admin/dashboard', { settle: 900 })
  check('教练访问 /admin/dashboard 被守卫重定向回 /coach/dashboard', new URL(page.url()).pathname === '/coach/dashboard', page.url())
  await logout(page)
  check('教练退出登录后回到 /login', new URL(page.url()).pathname === '/login', page.url())
  await goto(page, '/coach/dashboard', { settle: 800 })
  check('退出后访问 /coach/dashboard 被重定向到 /login', new URL(page.url()).pathname === '/login', page.url())
  check('未登录守卫按 role=coach 打开教练登录', await page.locator('.login-card[data-role="COACH"] .login-title').isVisible())
  await ctx.close()
}

// ═══════════════════════════════════════════════════════════════════════════
// 阶段 27 · 移动端 390×844
// ═══════════════════════════════════════════════════════════════════════════
async function phaseMobile(browser) {
  setGroup('27. 移动端 390×844 · 登录页 / 会员首页 / 课程页（无横向溢出）')
  const ctx = await browser.newContext({ viewport: MOBILE, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  watchPage(page, 'mobile')
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle', { timeout: 9000 }).catch(() => {})
  await page.locator('.login-card').waitFor({ state: 'visible', timeout: 8000 })
  await page.waitForTimeout(700)
  const over = await noHScroll(page)
  const loginFit = await page.evaluate(() => {
    const c = document.querySelector('.login-card')?.getBoundingClientRect()
    return c ? { w: Math.round(c.width), left: Math.round(c.left), right: Math.round(c.right) } : null
  })
  check('移动端登录页：390 宽下无横向溢出、登录表单自适应', over <= 1 && Boolean(loginFit) && loginFit.w <= 390 && loginFit.left >= 0 && loginFit.right <= 391, `overflow=${over} ${JSON.stringify(loginFit)}`)
  check('移动端登录页：会员表单、主题图和两种员工入口可见',
    await page.locator('.login-card[data-role="MEMBER"] .login-title').isVisible() &&
    await page.locator('.auth-visual').isVisible() &&
    await page.locator('button[data-login-role="ADMIN"]').isVisible() &&
    await page.locator('button[data-login-role="COACH"]').isVisible() &&
    await page.locator('.login-form input:visible').count() === 2 &&
    await page.locator('.login-button').isVisible())
  await shot(page, 'e2e-37-mobile-login.png')
  await selectLoginRole(page, '管理员')
  check('移动端切到管理员后可返回会员入口', await page.locator('button[data-login-role="MEMBER"]').isVisible())
  await selectLoginRole(page, '会员')
  check('移动端返回会员后可以注册', await page.locator('.login-register a').isVisible())

  await login(page, '会员', 'M1001')
  check('移动端会员登录后进入 /member/home', new URL(page.url()).pathname === '/member/home', page.url())
  await page.locator('.work-header h1').waitFor({ state: 'visible', timeout: 8000 })
  await page.waitForTimeout(1600)
  const mob = await page.evaluate(() => {
    const rect = (sel) => {
      const r = document.querySelector(sel)?.getBoundingClientRect()
      return r ? { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right) } : null
    }
    return { aside: rect('.role-aside'), main: rect('.role-main'), page: rect('.role-main .page'), menu: rect('.role-menu') }
  })
  check('移动端布局：主区占满宽度，菜单默认关闭', mob.main?.w >= 380 && mob.main.left <= 1 && !mob.aside?.w, JSON.stringify(mob))
  await page.getByRole('button', { name: '切换导航菜单' }).click()
  await page.locator('.role-aside .el-menu-item').last().waitFor({ state: 'visible' })
  check('移动端导航抽屉可见 9 项会员菜单', await page.locator('.role-menu .el-menu-item:visible').count() === 9)
  await page.getByRole('button', { name: '收起菜单' }).click()
  await page.locator('.role-aside').waitFor({ state: 'hidden' })
  let s = await layoutStats(page)
  check('移动端会员首页：无横向溢出（根/主区/页面 scrollWidth-clientWidth<=1）', s.overflow <= 1 && s.mainOverflow <= 1 && s.pageOverflow <= 1, JSON.stringify(s))
  const mHome = await pageText(page)
  const identity = await page.locator('.work-header .user-menu').getAttribute('aria-label')
  check('移动端会员首页显示用户入口、会员卡、近期预约和推荐课程', identity === `${P.demo.member}，会员` && /我的会员卡/.test(mHome) && /近期预约/.test(mHome) && /推荐课程/.test(mHome), mHome.slice(0, 260))
  await shot(page, 'e2e-38-mobile-member-home.png')

  await goto(page, '/member/classes', { settle: 1400 })
  await page.waitForTimeout(500)
  s = await layoutStats(page)
  check('移动端课程预约页：无横向溢出（根/主区/页面<=1）', s.overflow <= 1 && s.mainOverflow <= 1 && s.pageOverflow <= 1, JSON.stringify(s))
  const mCls = await pageText(page)
  check('移动端课程预约页内容完整（课程预约/余位/查看详情/立即预约）', /课程预约/.test(mCls) && /(余位 \d+ 个|已满)/.test(mCls) && /查看详情/.test(mCls) && /立即预约/.test(mCls), mCls.slice(0, 260))
  const session = page.locator('.session-grid .session').filter({ hasText: '立即预约' }).first()
  check('移动端默认使用课程卡片，预约按钮位于屏幕内', await session.getByRole('button', { name: '立即预约' }).evaluate(el => {
    const rect = el.getBoundingClientRect()
    return rect.left >= 0 && rect.right <= innerWidth
  }))
  await shot(page, 'e2e-39-mobile-member-classes.png')
  await session.getByRole('button', { name: '查看详情' }).click()
  const details = page.locator('.el-dialog:visible')
  await details.waitFor()
  check('手机课程详情与所选卡片一致', (await details.innerText()).includes(await session.locator('.el-card__header .el-text').innerText()))
  await details.getByRole('button', { name: '关闭', exact: true }).click()
  await details.waitFor({ state: 'hidden' })
  await page.locator('.el-segmented__item').filter({ hasText: '表格' }).click()
  await page.locator('.el-table__row').first().waitFor()
  check('移动端可切到表格并在表内横向滚动', await page.locator('.el-table__body-wrapper .el-scrollbar__wrap').first().evaluate(el => el.scrollWidth > el.clientWidth))
  await ctx.close()
}

// ═══════════════════════════════════════════════════════════════════════════
// 主流程
// ═══════════════════════════════════════════════════════════════════════════
async function runPhase(label, fn) {
  try {
    await fn()
  } catch (err) {
    check(`阶段“${label}”执行未中断`, false, String(err?.stack || err).slice(0, 1100))
  }
}

function finish(started, forcedFail) {
  setGroup('末尾 · 控制台 / 网络异常与交付校验')
  check('浏览器 console error 为空（4xx 资源错误单独归类）', consoleErrors.length === 0, consoleErrors.slice(0, 8).join(' | '))
  check('页面未捕获 JS 异常 pageerror 为空', pageErrors.length === 0, pageErrors.slice(0, 8).join(' | '))
  check('无 5xx 服务端错误响应', serverErrors.length === 0, serverErrors.slice(0, 8).join(' | '))
  check('无非预期 4xx 请求（预期冲突/校验失败已单独计数）', unexpected4xx.length === 0, unexpected4xx.slice(0, 10).join(' | '))
  check('预期 4xx（排课冲突 409）已实际发生并由前端中文提示（≥1 次）', expected4xxSeen.length >= 1, `expected4xx=${expected4xxSeen.length} detail=${expected4xxSeen.slice(0, 4).join(' | ')}`)
  check('截图已产出（27–42 张，覆盖登录/管理员/会员/教练/移动端）', SHOTS_LIST.length >= 27 && SHOTS_LIST.length <= 42, `shots=${SHOTS_LIST.length}`)
  const mobileShots = SHOTS_LIST.filter((s) => s.includes('-mobile-'))
  check('移动端 390×844 截图 ≥3 张（登录/会员首页/课程页）', mobileShots.length >= 3, JSON.stringify(mobileShots))
  const dup = SHOTS_LIST.filter((s, i) => SHOTS_LIST.indexOf(s) !== i)
  check('截图文件名无重复', dup.length === 0, JSON.stringify(dup))

  const pass = RESULTS.filter((x) => x.status === 'PASS').length
  const fail = RESULTS.filter((x) => x.status === 'FAIL').length
  const total = RESULTS.length
  const elapsed = ((Date.now() - started) / 1000).toFixed(1)
  const exitCode = forcedFail || fail ? 1 : 0

  console.log('\n══════════════════════════════════════════════════════════════════════')
  console.log(` 汇总：共 ${total} 项 → PASS ${pass} / FAIL ${fail}    用时 ${elapsed}s    运行标识 ${RUN}`)
  if (fail) {
    console.log(' 失败项：')
    for (const x of RESULTS.filter((i) => i.status === 'FAIL')) console.log(`  ✗ [${x.group}] ${x.name}\n      ${String(x.detail).slice(0, 600)}`)
  }
  console.log(` 截图：${SHOTS_LIST.length} 张 → docs/screenshots/e2e/`)
  console.log(` 预期 4xx：${expected4xxSeen.length} 条；console error=${consoleErrors.length}，pageerror=${pageErrors.length}，5xx=${serverErrors.length}，非预期4xx=${unexpected4xx.length}`)
  if (NOTES.length) {
    console.log(' 备注：')
    for (const n of NOTES) console.log(`  · ${n}`)
  }
  console.log(` 结论：${exitCode ? '存在 FAIL，不可交付' : '全部浏览器 E2E 断言通过'}`)
  console.log('══════════════════════════════════════════════════════════════════════')

  try {
    writeFileSync(
      REPORT_PATH,
      JSON.stringify(
        {
          run: RUN,
          base: BASE,
          api: API,
          startedAt: new Date(started).toISOString(),
          finishedAt: new Date().toISOString(),
          elapsedSeconds: Number(elapsed),
          viewports: { desktop: DESKTOP, mobile: MOBILE },
          summary: { total, pass, fail },
          screenshots: SHOTS_LIST,
          screenshotsCount: SHOTS_LIST.length,
          expected4xx: expected4xxSeen,
          consoleErrors,
          pageErrors,
          serverErrors,
          unexpected4xx,
          notes: NOTES,
          results: RESULTS,
        },
        null,
        2,
      ),
      'utf8',
    )
    console.log(` 报告已写入：${REPORT_PATH}`)
  } catch (e) {
    console.error(`[WARN] 写 E2E 报告失败：${e?.message || e}`)
  }
  process.exitCode = exitCode
}

async function main() {
  mkdirSync(SHOTS, { recursive: true })
  console.log('══════════════════════════════════════════════════════════════════════')
  console.log(' 健身房管理系统 · 前端浏览器 E2E 验收（独立 QA · Playwright + Chrome headless）')
  console.log(` 前端: ${BASE}    后端: ${API}    运行标识: ${RUN}    截图目录: docs/screenshots/e2e/`)
  console.log('══════════════════════════════════════════════════════════════════════')
  const started = Date.now()

  let webOk = false
  let apiOk = false
  try {
    webOk = (await fetch(BASE + '/', { signal: AbortSignal.timeout(5000) })).status === 200
  } catch {
    webOk = false
  }
  try {
    apiOk = (await fetch(API + '/api/health', { signal: AbortSignal.timeout(5000) })).status === 200
  } catch {
    apiOk = false
  }
  if (!webOk || !apiOk) {
    console.error(`\n[FATAL] 前置服务不可用：前端=${webOk ? 'UP' : 'DOWN'} 后端=${apiOk ? 'UP' : 'DOWN'}`)
    check('前置服务可达（5173 前端 / 8081 后端）', false, `frontend=${webOk} backend=${apiOk}`)
    finish(started, true)
    return
  }
  NOTES.push(`运行标识 ${RUN}；所有写操作使用本标识/独立资源，不重置数据库。`)

  let browser
  try {
    browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--disable-dev-shm-usage', '--hide-scrollbars'] })
    let admin
    await runPhase('登录页', async () => {
      admin = await phaseLogin(browser)
    })
    if (!admin?.page) throw new Error('管理员登录失败，无法继续管理端 E2E')
    P.adminPage = admin.page
    P.adminCtx = admin.ctx
    P.demo = await readDemoNames(admin.page)

    await runPhase('管理员页面巡检与报表', () => phaseAdminSweep(admin.page))
    await runPhase('管理员会员管理', () => phaseAdminMembers(admin.page))
    await runPhase('管理员教练管理', () => phaseAdminCoaches(admin.page))
    await runPhase('管理员缴费管理', () => phaseAdminPayments(admin.page))
    await runPhase('管理员会员卡', () => phaseAdminCards(admin.page))
    await runPhase('管理员健身项目', () => phaseAdminClasses(admin.page))
    await runPhase('管理员场地/器械管理', () => phaseAdminVenuesEquipment(admin.page))
    await runPhase('管理员收支管理', () => phaseAdminFinance(admin.page))
    await runPhase('管理员预约与打卡记录', () => phaseAdminBookingsCheckins(admin.page))
    await runPhase('管理员退出与路由守卫', () => phaseAdminLogoutAndGuards(browser, admin.page))
    await runPhase('会员 M1001 主流程', () => phaseMemberM1001(browser))
    await runPhase('教练 coach01 主流程', () => phaseCoach01(browser))
    await runPhase('移动端响应式', () => phaseMobile(browser))
  } catch (err) {
    check(`E2E 主流程未中断（${String(err?.message || err).slice(0, 200)}）`, false, String(err?.stack || err).slice(0, 1200))
  } finally {
    if (browser) await browser.close().catch(() => {})
  }
  finish(started)
}

main().catch((e) => {
  console.error('[FATAL] E2E 脚本未捕获异常：', e)
  process.exitCode = 1
})
