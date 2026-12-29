// 并发冲突验证脚本（Node 18+）：
// 1) 同一会员并发两次预约同一团课 -> 只成功 1 次
// 2) 同一会员并发两次抢占同一私教时段 -> 只成功 1 次
// 3) 两位会员并发抢最后 1 个团课名额 -> 只成功 1 次
// 用法：node gym-management-system/scripts/concurrency-check.mjs [baseUrl]
import { localApiOrigin } from './local-api.mjs';

const BASE = localApiOrigin(process.argv[2] || process.env.API_BASE || undefined);
const S = Date.now().toString(36).slice(-5).toUpperCase();
const pad = (n) => String(n).padStart(2, '0');
const dayStr = (off) => { const d = new Date(); d.setDate(d.getDate() + off); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const at = (off, hm) => `${dayStr(off)}T${hm}:00`;
let pass = 0;
const fails = [];
const check = (name, cond, detail) => {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fails.push(`${name} :: ${JSON.stringify(detail).slice(0, 400)}`); console.log(`  FAIL  ${name} :: ${JSON.stringify(detail).slice(0, 400)}`); }
};
class Client {
  constructor() { this.cookie = ''; }
  async request(method, path, body) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.cookie) headers['Cookie'] = this.cookie;
    const res = await fetch(BASE + path, { method, headers, redirect: 'error', body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of (res.headers.getSetCookie ? res.headers.getSetCookie() : [])) {
      const m = c.match(/JSESSIONID=([^;]+)/);
      if (m) this.cookie = 'JSESSIONID=' + m[1];
    }
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch (e) { /* ignore */ }
    return { status: res.status, json, data: json && json.data, message: json && json.message };
  }
  get(p) { return this.request('GET', p); }
  post(p, b) { return this.request('POST', p, b === undefined ? {} : b); }
  put(p, b) { return this.request('PUT', p, b); }
  del(p) { return this.request('DELETE', p); }
  async login(role, account) { return this.post('/api/auth/login', { role, account, password: '123456' }); }
}
const ok = (r) => r.status === 200 && r.json && r.json.code === 0;

async function main() {
  const admin = new Client();
  if (!ok(await admin.login('ADMIN', 'admin'))) throw new Error('admin 登录失败');

  const phoneBase = String(Date.now()).slice(-6);
  const createdIds = [];
  const createdMembers = [];
  // 创建 2 位临时会员并各开一张月卡（保证有预约资格）
  for (let i = 0; i < 2; i++) {
    const r = await admin.post('/api/admin/members', { name: `并发测试会员${i + 1}-${S}`, gender: '男', age: 28, heightCm: 175, weightKg: 70, phone: '177' + phoneBase + i });
    if (!ok(r)) throw new Error('创建临时会员失败: ' + r.message);
    createdIds.push(r.data.id);
    createdMembers.push(r.data);
    const p = await admin.post('/api/admin/payments', { memberId: r.data.id, planId: 1, paymentMethod: 'CASH', remark: `并发测试-${S}` });
    if (!ok(p)) throw new Error('开卡失败: ' + p.message);
  }
  const m1 = new Client(); const m2 = new Client();
  for (const [client, idx] of [[m1, 0], [m2, 1]]) {
    const r = await client.login('MEMBER', createdMembers[idx].memberNo);
    if (!ok(r)) {
      const r2 = await client.login('MEMBER', '177' + phoneBase + idx);
      if (!ok(r2)) throw new Error('临时会员登录失败: ' + r2.message);
    }
  }

  console.log('\n=== 1. 同一会员并发预约同一团课（行锁 + 去重） ===');
  const list = await m1.get('/api/member/classes?page=1&pageSize=100');
  const free = (list.data.items || []).find((c) => c.booked === false && c.conflict === false && c.status === 'OPEN' && c.availableSeats >= 2);
  if (!free) { console.log('  SKIP  无可预约团课'); } else {
    const before = free.bookedCount;
    const [a, b] = await Promise.all([m1.post(`/api/member/classes/${free.id}/book`), m1.post(`/api/member/classes/${free.id}/book`)]);
    const codes = [a.status, b.status].sort((left, right) => left - right);
    check('并发两次预约同一课程：仅 1 个 200、1 个 409', codes[0] === 200 && codes[1] === 409, { a: a.status, b: b.status, ma: a.message, mb: b.message });
    const afterList = await m1.get('/api/member/classes?page=1&pageSize=100');
    const after = (afterList.data.items || []).find((c) => c.id === free.id);
    check('课程 bookedCount 只 +1', after.bookedCount === before + 1, { before, after: after.bookedCount });
    const mine = await m1.get('/api/member/class-bookings?scope=upcoming&pageSize=100');
    const same = (mine.data.items || []).filter((x) => x.itemName === free.name && x.status === 'CONFIRMED');
    check('该会员仅生成 1 条有效预约', same.length === 1, { count: same.length });
    if (same[0]) {
      const c = await m1.post(`/api/member/class-bookings/${same[0].id}/cancel`);
      check('清理：取消并发测试团课预约', ok(c), c.message);
    }
  }

  console.log('\n=== 2. 同一会员并发抢占同一私教时段（slot 行锁） ===');
  let slot = null;
  const coaches = await m1.get('/api/member/coaches');
  for (const c of coaches.data || []) {
    const sr = await m1.get(`/api/member/coaches/${c.id}/slots`);
    if (ok(sr) && sr.data.length) { slot = sr.data[0]; break; }
  }
  if (!slot) { console.log('  SKIP  无可用私教时段'); } else {
    const [a, b] = await Promise.all([m1.post('/api/member/coach-bookings', { slotId: slot.id, focus: '并发私教测试' }), m1.post('/api/member/coach-bookings', { slotId: slot.id, focus: '并发私教测试' })]);
    const codes = [a.status, b.status].sort((left, right) => left - right);
    check('并发抢占同一时段：仅 1 个 200、1 个 409', codes[0] === 200 && codes[1] === 409, { a: a.status, b: b.status, ma: a.message, mb: b.message });
    const mine = await m1.get('/api/member/coach-bookings?scope=upcoming&pageSize=100');
    const same = (mine.data.items || []).filter((x) => x.status === 'CONFIRMED' && x.startTime === slot.startTime);
    check('仅生成 1 条有效私教预约', same.length === 1, { count: same.length });
    const slotsAfter = await m1.get(`/api/member/coaches/${slot.coachId}/slots`);
    check('该时段变为 BOOKED（不再出现在可约列表）', !slotsAfter.data.some((s) => s.id === slot.id), slotsAfter.data.map((s) => s.id));
    if (same[0]) {
      const c = await m1.post(`/api/member/coach-bookings/${same[0].id}/cancel`);
      check('清理：取消并发测试私教预约', ok(c), c.message);
      const slotsBack = await m1.get(`/api/member/coaches/${slot.coachId}/slots`);
      check('清理后时段恢复 AVAILABLE', slotsBack.data.some((s) => s.id === slot.id && s.status === 'AVAILABLE'), slotsBack.data.map((s) => s.id));
    }
  }

  console.log('\n=== 3. 两位会员并发抢最后 1 个团课名额（课程行锁） ===');
  // 临时课程：coach05 + 4 天后 12:00-13:00，临时场地容量 1
  const v = await admin.post('/api/admin/venues', { name: `并发测试场地${S}`, type: '团课教室', location: '5F', capacity: 2, status: 'ACTIVE', openTime: '08:00', closeTime: '22:00' });
  let clazz = null;
  if (ok(v)) {
    clazz = await admin.post('/api/admin/classes', { name: `并发抢位课${S}`, category: '体能训练', coachId: 5, venueId: v.data.id, startTime: at(4, '12:00'), endTime: at(4, '13:00'), capacity: 1, calories: 200, difficulty: '初级', description: '并发测试' });
    if (!ok(clazz)) { console.log('  SKIP  临时课程创建失败（时段可能被占）:', clazz.message); clazz = null; }
  }
  if (clazz) {
    const [a, b] = await Promise.all([m1.post(`/api/member/classes/${clazz.data.id}/book`), m2.post(`/api/member/classes/${clazz.data.id}/book`)]);
    const codes = [a.status, b.status].sort((left, right) => left - right);
    check('两位会员并发抢 1 个名额：仅 1 个 200、1 个 409', codes[0] === 200 && codes[1] === 409, { a: a.status, b: b.status, ma: a.message, mb: b.message });
    const loserMsg = a.status === 409 ? a.message : b.message;
    check('失败方提示名额已满', /名额已满/.test(loserMsg || ''), loserMsg);
    const all = await admin.get('/api/admin/classes?keyword=' + encodeURIComponent(`并发抢位课${S}`) + '&scope=upcoming&pageSize=10');
    const after = all.data.items[0];
    check('bookedCount=1 且 availableSeats=0（FULL）', after.bookedCount === 1 && after.availableSeats === 0 && after.status === 'FULL', { bookedCount: after.bookedCount, availableSeats: after.availableSeats, status: after.status });
    const bk = await admin.get('/api/admin/bookings?type=CLASS&keyword=' + encodeURIComponent(`并发抢位课${S}`) + '&pageSize=20');
    check('仅 1 条有效 CONFIRMED 预约记录', bk.data.items.filter((x) => x.status === 'CONFIRMED').length === 1, { items: bk.data.items.map((x) => [x.memberName, x.status]) });
    // 清理：取消课程（会将 CONFIRMED 预约置 CANCELLED）→ 删除课程 → 删除场地
    const c = await admin.post(`/api/admin/classes/${clazz.data.id}/cancel`);
    check('清理：取消并发测试课程', ok(c), c.message);
    const d = await admin.del(`/api/admin/classes/${clazz.data.id}`);
    check('清理：删除并发测试课程', ok(d), d.message);
  }
  if (ok(v)) {
    const dv = await admin.del(`/api/admin/venues/${v.data.id}`);
    check('清理：删除并发测试场地', ok(dv), dv.message);
  }

  console.log('\n================ 并发结果 ================');
  console.log(`PASS: ${pass}   FAIL: ${fails.length}`);
  if (fails.length) { for (const f of fails) console.log(' - ' + f); process.exitCode = 1; }
  console.log('（临时会员 ' + createdIds.join(',') + ' 及其会员卡/订单保留为测试数据，可由 SQL 重置清理）');
}
main().catch((e) => { console.error(e); process.exitCode = 2; });
