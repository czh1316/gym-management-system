import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { readEvents } from '../frontend/src/api/sse.js'

// 默认使用本机演示账号和模拟流。--live 会调用硅基流动并产生费用。
const live = process.argv.includes('--live')
const baseURL = process.env.GYM_WEB_BASE || 'http://127.0.0.1:5173'
const stream = 'event:delta\r\ndata:{"text":"训练\\n计划"}\r\n\r\nevent:done\ndata: {"ok":true}\n\n'
const bytes = new TextEncoder().encode(stream)
const events = []
await readEvents(new ReadableStream({ start(controller) {
  for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
  controller.close()
} }), (event, data) => events.push([event, data]))
assert.deepEqual(events, [['delta', { text: '训练\n计划' }]])
await assert.rejects(readEvents(new Response('event:error\ndata:{"message":"额度不足"}\n\n').body, () => {}), /额度不足/)
await assert.rejects(readEvents(new Response('event:delta\ndata:{"text":"部分"}\n\n').body, () => {}), /连接已中断/)
console.log('PASS SSE 分片、中文、多行、错误事件与流中断')

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
const errors = []
const options = { baseURL, viewport: { width: 1440, height: 930 } }
const create = async (role, account) => {
  const page = await browser.newPage(options)
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(12000)
  const result = await page.request.post('/api/auth/login', { data: { role, account, password: '123456' } })
  assert.equal(result.status(), 200, role + ' 演示账号登录失败')
  return page
}
async function layout(page, name) {
  await page.waitForTimeout(300)
  assert.equal(await page.locator('.role-main').evaluate(el => el.scrollWidth <= el.clientWidth + 1), true, name)
  if (process.env.GYM_SHOTS) await page.screenshot({ path: 'output/playwright/' + name + '.png' })
}
async function conversation(page, admin) {
  const bodies = []
  const path = '**/ai/chat'
  page.on('request', request => {
    if (request.url().endsWith('/ai/chat')) bodies.push(request.postDataJSON())
  })
  if (!live) await page.route(path, route => route.fulfill({ contentType: 'text/event-stream', body: stream }))
  const input = page.getByRole('textbox', { name: '输入问题' })
  if (admin) {
    await page.locator('.welcome button').first().click()
    assert.match(await input.inputValue(), /上期/)
    await input.fill('用两句话对比本期与上期的收入，并给出一条建议。')
    await input.press('Enter')
  } else {
    const generate = page.getByText('生成一周训练计划', { exact: true })
    const height = page.getByLabel('身高（cm）')
    const weight = page.getByLabel('体重（kg）')
    const profile = (await (await page.request.get('/api/member/profile')).json()).data
    await page.locator('.context .el-form .el-input__inner:not([disabled])').first().waitFor()
    assert.equal(await height.inputValue(), String(profile.heightCm ?? ''))
    assert.equal(await weight.inputValue(), String(profile.weightKg ?? ''))
    assert.equal(await page.locator('.context').getByText(/硅基流动/).count(), 0)
    await height.clear()
    await generate.click()
    await page.locator('.context .el-form-item__error').first().waitFor()
    assert.equal(bodies.length, 0)
    await page.getByText('重新读取个人资料').click()
    await page.locator('.context .el-form .el-input__inner:not([disabled])').first().waitFor()
    await height.fill('170')
    await weight.fill('65')
    if (!live) {
      await page.locator('.context .el-select').first().click()
      await page.getByRole('option', { name: '增肌增力' }).click()
    }
    await generate.click()
  }
  const finish = async () => {
    const last = page.locator('article').last()
    await last.locator('.answer-title button,.error').first().waitFor({ timeout: 110000 })
    assert.equal(await last.locator('.error').count(), 0, (await last.innerText()).slice(-100))
    const answer = await last.locator('.answer').innerText()
    assert.ok(answer.length > 2)
    if (live) console.log('已收到回答，长度', answer.length, '字符，开头', answer.slice(0, 70))
    return answer
  }
  const answer = await finish()
  if (admin) assert.equal(bodies[0].days, 7)
  else assert.equal(bodies[0].training.heightCm, 170)
  if (!live) {
    await page.reload()
    await page.locator('article .answer').waitFor()
    assert.equal(await page.locator('article .answer').innerText(), answer)
    if (admin) {
      await page.locator('.summary').waitFor()
      await page.getByText('近 30 天', { exact: true }).first().click()
      await page.locator('.welcome').waitFor()
      await page.locator('.summary').waitFor()
      await page.getByText('近 7 天', { exact: true }).first().click()
      await page.locator('article .answer').waitFor()
      await page.locator('.summary').waitFor()
    } else {
      await page.locator('.context .el-form .el-input__inner:not([disabled])').first().waitFor()
      assert.match(await page.locator('.context .el-select').first().innerText(), /增肌增力/)
      await page.getByLabel('身高（cm）').fill('170')
      await page.getByLabel('体重（kg）').fill('65')
    }
  }
  await input.fill(admin ? '只用一句话概括这个建议。' : '如果只有20分钟，第一天怎么调整？用两句话回答。')
  await page.getByRole('button', { name: '发送', exact: true }).click()
  await finish()
  const plain = text => text.replace(/[\s*#-]/g, '')
  assert.equal(plain(bodies[1].history[0].answer), plain(answer).slice(0, 4000))
  await layout(page, admin ? 'admin-response' : 'member-response')
  if (!live) await page.unroute(path)
  await page.route(path, async route => {
    await new Promise(resolve => setTimeout(resolve, 700))
    await route.fulfill({ contentType: 'text/event-stream', body: stream }).catch(() => {})
  })
  await input.fill('停止测试')
  await input.press('Enter')
  await page.getByText('停止生成', { exact: true }).click()
  await page.getByText('已停止生成', { exact: false }).waitFor()
  await page.getByText('新对话', { exact: true }).click()
  assert.equal(await page.locator('article').count(), 0)
  await page.getByRole('button', { name: '本地记录' }).click()
  await layout(page, admin ? 'admin-history' : 'member-history')
  await page.locator('.history-item').click()
  await page.locator('article .error').waitFor()
  assert.equal(await page.locator('article').count(), 3)
  await page.getByRole('button', { name: '本地记录' }).click()
  await page.getByRole('button', { name: '删除对话' }).click()
  await page.getByRole('button', { name: '删除', exact: true }).click()
  await page.getByText('暂无本地对话').waitFor()
  await page.reload()
  await page.locator('.welcome').waitFor()
  assert.equal(await page.locator('article').count(), 0)
}
try {
  const guest = await browser.newPage(options)
  assert.equal((await guest.request.get('/api/admin/ai/report')).status(), 401)
  const coach = await create('COACH', 'coach01')
  const member = await create('MEMBER', 'M1001')
  const admin = await create('ADMIN', 'admin')
  const post = async (page, role, data = {}) => (await page.request.post('/api/' + role + '/ai/chat', { data })).status()
  assert.equal(await post(coach, 'member'), 403)
  assert.equal(await post(coach, 'admin'), 403)
  assert.equal(await post(admin, 'member'), 403)
  assert.equal(await post(member, 'admin'), 403)
  assert.equal((await member.request.get('/api/admin/ai/report')).status(), 403)
  assert.equal(await post(member, 'member', { question: 'test', training: { heightCm: 25 } }), 400)
  assert.equal(await post(admin, 'admin', { days: 30, question: ' ' }), 400)
  assert.equal(await post(admin, 'admin', { days: 5, question: 'test' }), 400)
  assert.equal(await post(admin, 'admin', { days: 7, question: 'test', history: [null] }), 400)
  for (const days of [7, 30, 90]) {
    const report = (await (await admin.request.get('/api/admin/ai/report?days=' + days)).json()).data
    const overview = (await (await admin.request.get('/api/admin/analytics?days=' + days)).json()).data.overview
    for (const key of ['income', 'expense', 'profit', 'newMembers', 'uniqueAttendees', 'classBookings', 'coachBookings']) {
      assert.equal(report.current[key], overview[key])
    }
    assert.equal(report.weekdayCheckins.reduce((sum, day) => sum + day.count, 0), overview.totalCheckins)
    assert.equal(Date.parse(report.current.start) - Date.parse(report.previous.start), days * 86400000)
    assert.doesNotMatch(JSON.stringify(report), /memberNo|coachName|phone|account|email|password/)
  }
  console.log('PASS 鉴权、参数校验与三个周期的报表核对')
  await admin.goto('/admin/analytics')
  await admin.locator('[data-chart="popularEquipment"]').waitFor()
  assert.equal(await admin.locator('canvas[data-chart]').count(), 4)
  await layout(admin, 'insight-charts')
  await admin.getByText('近 90 天', { exact: true }).first().click()
  await admin.locator('[data-chart="attendanceTrend"][aria-label*="90 天"]').waitFor()
  await admin.setViewportSize({ width: 375, height: 800 })
  await layout(admin, 'insights-mobile')
  await admin.setViewportSize(options.viewport)
  await admin.getByText('近 7 天', { exact: true }).first().click()
  await admin.locator('[data-chart="attendanceTrend"][aria-label*="7 天"]').waitFor()
  await admin.getByText('AI 分析本期').click()
  await admin.locator('.summary').waitFor()
  await layout(admin, 'admin-assistant')
  await conversation(admin, true)
  await admin.setViewportSize({ width: 390, height: 844 })
  await layout(admin, 'admin-mobile')
  const snapshot = (await (await admin.request.get('/api/admin/ai/report?days=7')).json()).data
  const cards = admin.waitForResponse(r => r.url().includes('/member-cards?') && r.url().includes('status=EXPIRING'))
  await admin.locator('.summary a[href*="cards"]').click()
  assert.equal((await (await cards).json()).data.total, snapshot.expiringCards)
  await admin.goBack()
  const payments = admin.waitForResponse(r => r.url().includes('/payments?') && r.url().includes('status=PENDING'))
  await admin.locator('.summary a[href*="payments"]').click()
  assert.equal((await (await payments).json()).data.total, snapshot.pendingPayments)
  console.log('PASS 运营图表、经营决策入口、周期切换、对话恢复与删除、追问、停止与移动端')
  await member.goto('/member/home')
  await member.locator('.page-actions').getByText('AI 健身计划').click()
  await member.locator('.welcome').waitFor()
  await layout(member, 'member-assistant')
  await conversation(member, false)
  await member.setViewportSize({ width: 390, height: 844 })
  await layout(member, 'member-mobile')
  assert.deepEqual(errors, [])
  console.log('PASS 会员资料自动带入、训练计划、对话恢复与删除、追问、停止与移动端')
} finally {
  await browser.close()
}
