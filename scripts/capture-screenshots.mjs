#!/usr/bin/env node
/**
 * 官方主视觉截图（只读）：在干净演示数据下遍历三端页面并截图。
 * 运行前：后端 8081、前端 5173 已启动；DB 为 scripts/init-db.ps1 初始化后的干净种子。
 * 用法：node scripts/capture-screenshots.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const OUT = path.join(ROOT, 'docs', 'screenshots')
const FRONT = process.env.GYM_WEB_BASE || 'http://localhost:5173'
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const DESKTOP_VIEWPORT = Object.freeze({ width: 1440, height: 960 })

fs.mkdirSync(OUT, { recursive: true })

const DEMO = {
  ADMIN: { account: 'admin', password: '123456' },
  COACH: { account: 'coach01', password: '123456' },
  MEMBER: { account: 'M1001', password: '123456' },
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true })
const issues = []
const shots = []

async function newSession(role, viewport = DESKTOP_VIEWPORT) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  })
  if (role) {
    const demo = DEMO[role]
    const res = await context.request.post(`${FRONT}/api/auth/login`, {
      data: { role, account: demo.account, password: demo.password },
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok() || body.code !== 0) {
      throw new Error(`登录 ${role} 失败: HTTP ${res.status()} ${JSON.stringify(body)}`)
    }
  }
  const page = await context.newPage()
  page.on('console', (msg) => {
    if (msg.type() === 'error') issues.push({ role, type: 'console', text: msg.text() })
  })
  page.on('pageerror', (err) => issues.push({ role, type: 'pageerror', text: err.message }))
  return { context, page }
}

async function openPage(page, route, role) {
  await page.goto(`${FRONT}${route}`, { waitUntil: 'domcontentloaded' })
  const selector = route === '/login' ? '.login-card[data-role="MEMBER"] .login-title' : '.work-header h1, .register-card'
  await page.waitForSelector(selector, { timeout: 15000 })
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.evaluate(() => document.fonts?.ready).catch(() => {})
  await page.waitForTimeout(900)
  const overflow = await page.evaluate(() => ({
    width: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }))
  if (overflow.scrollWidth > overflow.width + 2) {
    issues.push({ role, type: 'overflow', route, detail: overflow })
  }
  return overflow
}

async function shot(page, filename, { fullPage = false } = {}) {
  const target = path.join(OUT, filename)
  await page.screenshot({ path: target, fullPage })
  const stat = fs.statSync(target)
  shots.push({ filename, bytes: stat.size, fullPage })
  console.log(`  captured ${filename} (${Math.round(stat.size / 1024)} KB)`)
}

async function captureRole(role, pages) {
  console.log(`\n== ${role} ==`)
  const { context, page } = await newSession(role)
  for (const item of pages) {
    await openPage(page, item.route, role)
    await shot(page, item.file, { fullPage: Boolean(item.fullPage) })
  }
  await context.close()
}

try {
  console.log('== 登录页 ==')
  const desktop = await newSession(null)
  await openPage(desktop.page, '/login', 'VISITOR')
  await shot(desktop.page, 'login.png')
  for (const role of ['COACH', 'ADMIN']) {
    await desktop.page.locator(`button[data-login-role="${role}"]`).click()
    await desktop.page.locator(`.login-card[data-role="${role}"] .login-title`).waitFor()
    await desktop.page.waitForLoadState('networkidle')
    await shot(desktop.page, `login-${role.toLowerCase()}.png`)
  }
  await desktop.context.close()

  const mobileLogin = await newSession(null, { width: 390, height: 844 })
  await openPage(mobileLogin.page, '/login', 'VISITOR')
  await shot(mobileLogin.page, 'mobile-login.png')
  await mobileLogin.context.close()

  await captureRole('ADMIN', [
    { route: '/admin/dashboard', file: 'admin-dashboard.png' },
    { route: '/admin/assistant', file: 'admin-assistant.png' },
    { route: '/admin/analytics', file: 'admin-analytics.png' },
    { route: '/admin/members', file: 'admin-members.png' },
    { route: '/admin/coaches', file: 'admin-coaches.png' },
    { route: '/admin/cards', file: 'admin-cards.png' },
    { route: '/admin/payments', file: 'admin-payments.png' },
    { route: '/admin/finance', file: 'admin-finance.png' },
    { route: '/admin/classes', file: 'admin-classes.png' },
    { route: '/admin/bookings', file: 'admin-bookings.png' },
    { route: '/admin/venues', file: 'admin-venues.png' },
    { route: '/admin/equipment', file: 'admin-equipment.png' },
    { route: '/admin/checkins', file: 'admin-checkins.png' },
    { route: '/admin/feedback', file: 'admin-feedback.png' },
  ])

  await captureRole('MEMBER', [
    { route: '/member/home', file: 'member-home.png' },
    { route: '/member/assistant', file: 'member-assistant.png' },
    { route: '/member/cards', file: 'member-cards.png' },
    { route: '/member/classes', file: 'member-classes.png' },
    { route: '/member/coaches', file: 'member-coaches.png' },
    { route: '/member/bookings', file: 'member-bookings.png' },
    { route: '/member/checkins', file: 'member-checkins.png' },
    { route: '/member/profile', file: 'member-profile.png' },
    { route: '/member/feedback', file: 'member-feedback.png' },
  ])

  await captureRole('COACH', [
    { route: '/coach/dashboard', file: 'coach-dashboard.png' },
    { route: '/coach/bookings', file: 'coach-bookings.png' },
    { route: '/coach/students', file: 'coach-students.png' },
    { route: '/coach/records', file: 'coach-records.png' },
    { route: '/coach/schedule', file: 'coach-schedule.png' },
  ])

  console.log('\n== 移动端 ==')
  const mobile = await newSession('MEMBER', { width: 390, height: 844 })
  await openPage(mobile.page, '/member/home', 'MEMBER')
  await shot(mobile.page, 'mobile-member-home.png')
  await openPage(mobile.page, '/member/classes', 'MEMBER')
  await shot(mobile.page, 'mobile-member-classes.png')
  await mobile.context.close()

  fs.writeFileSync(
    path.join(OUT, 'capture-report.json'),
    JSON.stringify({ capturedAt: new Date().toISOString(), shots, issues }, null, 2),
    'utf8',
  )

  console.log(`\n完成：${shots.length} 张截图 -> ${OUT}`)
  if (issues.length) {
    console.log(`发现 ${issues.length} 条前端问题：`)
    console.log(JSON.stringify(issues, null, 2))
    process.exitCode = 1
  } else {
    console.log('未发现 console error / pageerror / 页面级横向溢出。')
  }
} finally {
  await browser.close()
}
