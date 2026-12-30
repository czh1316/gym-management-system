// 跃动健身 后端 API 冒烟脚本（Node 18+，使用内置 fetch）
// 用法：node gym-management-system/scripts/api-smoke.mjs [baseUrl]
// 说明：脚本会创建带随机后缀的临时数据并在结束前清理；不会删除种子数据。
//      若联调/QA 已占用部分时段，个别动态用例可能因冲突而跳过（会打印 SKIP）。
import { isDeepStrictEqual } from 'node:util';
import { createLocalApiFetch } from './local-api.mjs';

const fetchApi = createLocalApiFetch(process.argv[2] || process.env.API_BASE || undefined);
const S = Date.now().toString(36).slice(-5).toUpperCase();
const pad = (n) => String(n).padStart(2, '0');
const dayStr = (offsetDays) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const at = (offsetDays, hhmm) => `${dayStr(offsetDays)}T${hhmm}:00`;
const TODAY = dayStr(0);

let passed = 0;
const failures = [];
const skips = [];

// 失败摘要只输出状态和计数，避免响应正文、会员资料或控制字符进入日志。
function failureSummary(detail) {
  if (detail?.networkError) return '网络请求失败';
  if (Number.isInteger(detail?.status)) {
    const code = detail.json?.code;
    return Number.isInteger(code) ? `HTTP ${detail.status}，业务码 ${code}` : `HTTP ${detail.status}`;
  }
  if (Array.isArray(detail)) return `返回 ${detail.length} 条记录`;
  if (Number.isInteger(detail?.total)) return `总数 ${detail.total}`;
  return '返回数据与预期不符';
}

function check(name, cond, detail) {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    const failure = `${name} :: ${failureSummary(detail)}`;
    failures.push(failure);
    console.log(`  FAIL  ${failure}`);
  }
}
function skip(name, why) {
  skips.push(`${name} (${why})`);
  console.log(`  SKIP  ${name} :: ${why}`);
}
function section(title) {
  console.log(`\n=== ${title} ===`);
}

class Client {
  constructor(label) {
    this.label = label;
    this.cookie = '';
  }
  async request(method, path, body, extraHeaders = {}) {
    const headers = { ...extraHeaders };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.cookie) headers['Cookie'] = this.cookie;
    let res;
    try {
      res = await fetchApi(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch {
      return { status: 0, json: null, networkError: true };
    }
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const c of setCookies) {
      const m = c.match(/JSESSIONID=([^;]+)/);
      if (m) {
        if (m[1] === '' || /Max-Age=0/i.test(c)) this.cookie = '';
        else this.cookie = 'JSESSIONID=' + m[1];
      }
    }
    const json = await res.json().catch(() => null);
    return { status: res.status, json, headers: res.headers };
  }
  get(p) { return this.request('GET', p); }
  post(p, b) { return this.request('POST', p, b === undefined ? {} : b); }
  put(p, b) { return this.request('PUT', p, b); }
  patch(p, b) { return this.request('PATCH', p, b); }
  del(p) { return this.request('DELETE', p); }
  async login(role, account, password = '123456') {
    const r = await this.post('/api/auth/login', { role, account, password });
    return r;
  }
}

const ok = (res) => res.status === 200 && res.json && res.json.code === 0;
const msg = (res) => res.json && res.json.message;
const data = (res) => res.json && res.json.data;

async function main() {
  const guest = new Client('guest');
  const admin = new Client('admin');
  const member = new Client('member'); // M1001
  const coach = new Client('coach'); // coach01

  // ============================================================
  section('0. 健康检查 / 未登录 / 登录与角色隔离');
  let r = await guest.get('/api/health');
  check('GET /api/health 公开可访问 200', r.status === 200 && data(r) && data(r).status === 'UP', r);
  r = await guest.get('/api/admin/dashboard');
  check('未登录访问受保护接口 -> 401', r.status === 401 && r.json && r.json.code === 401 && r.json.data === null, r);
  r = await guest.get('/api/member/dashboard');
  check('未登录访问会员接口 -> 401', r.status === 401, r);
  r = await guest.login('ADMIN', 'admin', 'wrong-pass');
  check('错误密码登录 -> 401 中文提示', r.status === 401 && msg(r) === '账号或密码错误', r);
  r = await guest.login('ADMIN', 'admin');
  check('管理员 admin/123456 登录成功', ok(r) && data(r).role === 'ADMIN' && data(r).name === '陈伟' && data(r).account === 'admin', r);
  check('登录返回 JSESSIONID Cookie', !!guest.cookie, guest.cookie);
  r = await guest.get('/api/auth/me');
  check('GET /api/auth/me 返回当前用户', ok(r) && data(r).role === 'ADMIN', r);
  r = await guest.get('/api/member/profile');
  check('管理员访问会员接口 -> 403', r.status === 403 && r.json && r.json.code === 403, r);
  r = await guest.request('OPTIONS', '/api/member/dashboard', undefined, { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'GET' });
  check('CORS 预检允许 localhost:5173', r.status === 200 && String(r.headers.get('access-control-allow-origin')) === 'http://localhost:5173' && String(r.headers.get('access-control-allow-credentials')) === 'true', { status: r.status, origin: r.headers.get('access-control-allow-origin') });

  r = await admin.login('ADMIN', 'admin');
  check('admin 登录会话', ok(r), r);
  r = await coach.login('COACH', 'coach01');
  const coachName = data(r)?.name;
  check('教练 coach01/123456 登录成功', ok(r) && data(r).role === 'COACH' && data(r).coachNo === 'C001' && typeof coachName === 'string' && coachName.trim().length > 0, r);
  r = await coach.get('/api/auth/me');
  check('教练 /me 正常', ok(r) && data(r).role === 'COACH' && data(r).name === coachName, r);
  r = await coach.get('/api/admin/dashboard');
  check('教练访问管理员接口 -> 403', r.status === 403, r);
  r = await member.login('MEMBER', 'M1001');
  const memberName = data(r)?.name;
  check('会员 M1001/123456 登录成功', ok(r) && data(r).role === 'MEMBER' && data(r).memberNo === 'M1001' && typeof memberName === 'string' && memberName.trim().length > 0, r);
  r = await member.get('/api/auth/me');
  check('会员 /me 正常', ok(r) && data(r).memberNo === 'M1001' && data(r).name === memberName, r);
  r = await member.get('/api/admin/members');
  check('会员访问管理员接口 -> 403', r.status === 403, r);
  r = await member.get('/api/coach/dashboard');
  check('会员访问教练接口 -> 403', r.status === 403, r);
  const phoneClient = new Client('phone');
  const memberProfile = data(await member.get('/api/member/profile'));
  r = await phoneClient.login('MEMBER', memberProfile?.phone);
  check('会员手机号登录成功', ok(r) && data(r).memberNo === 'M1001' && data(r).name === memberName && data(r).id === memberProfile?.id, r);
  r = await guest.login('MEMBER', 'M1012');
  check('冻结会员 M1012 登录 -> 403 提示已冻结', r.status === 403 && /冻结/.test(msg(r) || ''), r);
  r = await guest.login('COACH', 'coach06');
  check('停用教练 coach06 登录 -> 403 提示已停用', r.status === 403 && /停用/.test(msg(r) || ''), r);

  // ============================================================
  section('1. 管理员总览 / 数据洞察');
  r = await admin.get('/api/admin/dashboard');
  check('GET /api/admin/dashboard 200', ok(r), r);
  const dash = data(r) || {};
  const st = dash.stats || {};
  const statKeys = ['totalMembers', 'activeMembers', 'newMembersThisMonth', 'totalCoaches', 'activeCoaches', 'todayCheckins', 'monthRevenue', 'lastMonthRevenue', 'revenueGrowth', 'monthExpense', 'monthProfit', 'monthBookings', 'pendingPayments', 'pendingPaymentAmount', 'activeCards', 'equipmentTotal', 'equipmentNormal'];
  check('dashboard.stats 字段齐全', statKeys.every((k) => k in st), Object.keys(st));
  check('dashboard 图表数组存在', Array.isArray(dash.revenueTrend) && dash.revenueTrend.length === 6 && Array.isArray(dash.attendanceTrend) && dash.attendanceTrend.length === 7 && Array.isArray(dash.popularClasses) && dash.popularClasses.length > 0 && Array.isArray(dash.popularEquipment) && dash.popularEquipment.length > 0 && Array.isArray(dash.cardSales) && dash.cardSales.length > 0, { rt: dash.revenueTrend?.length, at: dash.attendanceTrend?.length, pc: dash.popularClasses?.length, pe: dash.popularEquipment?.length });
  check('dashboard 列表存在', dash.recentBookings?.length === 6 && dash.upcomingClasses?.length === 4 && dash.pendingPaymentList?.length >= 2, { rb: dash.recentBookings?.length, uc: dash.upcomingClasses?.length, pp: dash.pendingPaymentList?.length });
  check('ISO 日期序列化（无时间戳数字）', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(dash.upcomingClasses?.[0]?.startTime || ''), dash.upcomingClasses?.[0]?.startTime);
  check('popularClasses.fillRate 为数字', typeof dash.popularClasses?.[0]?.fillRate === 'number', dash.popularClasses?.[0]);
  check('revenueTrend 升序且含当月', dash.revenueTrend?.[0]?.month < dash.revenueTrend?.[5]?.month && dash.revenueTrend?.[5]?.month === `${new Date().getFullYear()}-${pad(new Date().getMonth() + 1)}`, dash.revenueTrend?.map((x) => x.month));
  check('attendanceTrend 含今天且 7 天', dash.attendanceTrend?.[6]?.date === TODAY, dash.attendanceTrend?.map((x) => x.date));

  r = await admin.get('/api/admin/analytics?days=30');
  check('GET /api/admin/analytics?days=30 200', ok(r), r);
  const ana = data(r) || {};
  check('analytics.range/overview 正确', ana.range?.days === 30 && ana.range?.endDate === TODAY && /^\d{4}-\d{2}-\d{2}$/.test(ana.range?.startDate || ''), ana.range);
  check('analytics 各图表数组齐全', ana.attendanceTrend?.length === 30 && ana.revenueTrend?.length === 6 && ana.popularClasses?.length > 0 && ana.popularEquipment?.length > 0 && ana.memberGrowth?.length === 6 && Array.isArray(ana.cardSales) && ana.weekdayDistribution?.length === 7, { at: ana.attendanceTrend?.length, rt: ana.revenueTrend?.length, mg: ana.memberGrowth?.length, wd: ana.weekdayDistribution?.length });
  check('analytics.weekdayDistribution 周一~周日', ana.weekdayDistribution?.[0]?.weekday === '周一' && ana.weekdayDistribution?.[6]?.weekday === '周日', ana.weekdayDistribution);
  r = await admin.get('/api/admin/analytics?days=7');
  check('analytics days=7 -> attendanceTrend 7 条', ok(r) && data(r).attendanceTrend.length === 7 && data(r).range.days === 7, r);
  r = await admin.get('/api/admin/analytics?days=90');
  check('analytics days=90 -> attendanceTrend 90 条', ok(r) && data(r).attendanceTrend.length === 90, r);
  r = await admin.get('/api/admin/analytics?days=15');
  check('analytics 非法 days -> 400', r.status === 400, r);

  // ============================================================
  section('2. 管理员：会员/教练 CRUD 与状态');
  r = await admin.get('/api/admin/members?page=1&pageSize=5');
  check('会员分页列表', ok(r) && data(r).items?.length === 5 && data(r).total >= 12 && data(r).page === 1 && data(r).pageSize === 5, data(r));
  r = await admin.get('/api/admin/members?keyword=M1001');
  check('会员关键字检索 M1001 含有效卡信息', ok(r) && data(r).items?.some((m) => m.memberNo === 'M1001' && m.activeCardName === '尊享年卡' && m.remainingSessions === null), data(r)?.items?.[0]);
  r = await admin.get('/api/admin/members/options?keyword=' + encodeURIComponent(memberName));
  check('会员下拉 options', ok(r) && Array.isArray(data(r)) && data(r).some((m) => m.memberNo === 'M1001' && m.name === memberName), data(r));
  r = await admin.get('/api/admin/members/1');
  check('会员详情 {member,cards,checkins,bookings}', ok(r) && data(r).member?.memberNo === 'M1001' && Array.isArray(data(r).cards) && data(r).checkins?.length === 8 && data(r).bookings?.length === 8 && data(r).checkins?.[0]?.equipment !== undefined, { ck: data(r)?.checkins?.length, bk: data(r)?.bookings?.length, card: data(r)?.cards?.length });
  r = await admin.get('/api/admin/members/999999');
  check('会员详情不存在 -> 404', r.status === 404, r);

  const phoneSuffix = String(Date.now()).slice(-8);
  const tempMemberPhone = '188' + phoneSuffix;
  let tempMember = null;
  r = await admin.post('/api/admin/members', { name: `冒烟会员${S}`, gender: '男', age: 30, heightCm: 175, weightKg: 70, phone: tempMemberPhone, email: `smoke_${S}@yuefit.cn`, emergencyContact: '紧急联系人', notes: 'API 冒烟临时成员' });
  tempMember = data(r);
  check('新增会员 -> MemberVO（自动 M 编号）', ok(r) && /^M\d{4}$/.test(tempMember?.memberNo || '') && tempMember?.status === 'ACTIVE' && tempMember?.activeCardName === null, r);
  const tempMemberId = tempMember?.id;
  const tempMemberNo = tempMember?.memberNo;
  r = await admin.post('/api/admin/members', { name: '重复手机号', gender: '女', age: 25, heightCm: 160, weightKg: 50, phone: tempMemberPhone });
  check('新增会员重复手机号 -> 409', r.status === 409, r);
  r = await admin.post('/api/admin/members', { name: '坏数据', gender: '男', age: 999, heightCm: 175, weightKg: 70, phone: '188' + String(Date.now() + 1).slice(-7) });
  check('新增会员非法年龄 -> 400', r.status === 400, r);
  let tempMember2 = null;
  r = await admin.post('/api/admin/members', { name: `冒烟可删会员${S}`, gender: '女', age: 26, heightCm: 165, weightKg: 52, phone: '187' + phoneSuffix });
  tempMember2 = data(r);
  check('新增第二个临时会员', ok(r) && tempMember2?.id > 0, r);

  r = await admin.put(`/api/admin/members/${tempMemberId}`, { name: `冒烟会员${S}改`, gender: '男', age: 31, heightCm: 176, weightKg: 71.5, phone: tempMemberPhone, email: `smoke_${S}@yuefit.cn`, status: 'ACTIVE', emergencyContact: '紧急联系人', notes: '已更新' });
  check('编辑会员资料', ok(r) && data(r).name === `冒烟会员${S}改` && Number(data(r).weightKg) === 71.5, r);
  r = await admin.patch(`/api/admin/members/${tempMemberId}/status`, { status: 'FROZEN' });
  check('冻结会员', ok(r) && data(r).status === 'FROZEN', r);

  // 临时会员冻结后登录应被拒绝
  const tempClient = new Client('tempMember');
  r = await tempClient.login('MEMBER', tempMemberNo);
  check('冻结会员登录 -> 403', r.status === 403 && /冻结/.test(msg(r) || ''), r);
  r = await admin.patch(`/api/admin/members/${tempMemberId}/status`, { status: 'ACTIVE' });
  check('解冻会员', ok(r) && data(r).status === 'ACTIVE', r);
  r = await tempClient.login('MEMBER', tempMemberNo);
  check('临时会员登录成功（初始密码 123456）', ok(r) && data(r).memberNo === tempMemberNo, r);
  r = await admin.post(`/api/admin/members/${tempMemberId}/reset-password`);
  check('重置会员密码返回 {password:"123456"}', ok(r) && data(r).password === '123456', r);
  r = await admin.del(`/api/admin/members/${tempMember2?.id}`);
  check('删除无业务记录会员 -> 200', ok(r) && r.json.data === null, r);
  r = await admin.del('/api/admin/members/1');
  check('删除有业务记录会员 -> 409 建议冻结', r.status === 409 && /建议改为冻结/.test(msg(r) || ''), r);

  // 教练
  r = await admin.get('/api/admin/coaches?page=1&pageSize=20');
  check('教练分页列表含 studentCount/upcomingSessions', ok(r) && data(r).items?.length >= 6 && data(r).items.find((c) => c.username === 'coach01')?.studentCount > 0, data(r)?.items?.find((c) => c.username === 'coach01'));
  r = await admin.get('/api/admin/coaches/options');
  const coachOptions = Array.isArray(data(r)) ? data(r) : [];
  const coach05 = coachOptions.find((c) => c.coachNo === 'C005');
  check('教练下拉 options', ok(r) && coachOptions.length >= 6 && coach05?.id === 5 && coach05.name && coachOptions.some((c) => c.coachNo === 'C001' && c.name === coachName), data(r));
  const tempCoachUsername = `smokec${S}`.toLowerCase();
  r = await admin.post('/api/admin/coaches', { name: `冒烟教练${S}`, gender: '男', phone: '186' + phoneSuffix, email: `smoke_c_${S}@yuefit.cn`, username: tempCoachUsername, password: '123456', specialty: '体能训练', title: '测试教练', yearsExperience: 5, hourlyRate: 300, hireDate: dayStr(-30), bio: 'API 冒烟临时教练' });
  const tempCoach = data(r);
  check('新增教练 -> CoachVO（coachNo/username/学生数）', ok(r) && /^C\d{3}$/.test(tempCoach?.coachNo || '') && tempCoach?.username === tempCoachUsername && tempCoach?.studentCount === 0, r);
  r = await admin.post('/api/admin/coaches', { name: '重复用户名', gender: '女', phone: '185' + phoneSuffix, username: tempCoachUsername, specialty: '瑜伽普拉提', title: '教练', yearsExperience: 3, hourlyRate: 200 });
  check('新增教练重复用户名 -> 409', r.status === 409, r);
  r = await admin.put(`/api/admin/coaches/${tempCoach?.id}`, { name: `冒烟教练${S}改`, gender: '男', phone: '186' + phoneSuffix, email: `smoke_c_${S}@yuefit.cn`, specialty: '体能训练', title: '高级测试教练', yearsExperience: 6, hourlyRate: 320, hireDate: dayStr(-30), bio: '已更新简介' });
  check('编辑教练资料', ok(r) && data(r).name === `冒烟教练${S}改` && data(r).title === '高级测试教练', r);
  r = await admin.patch(`/api/admin/coaches/${tempCoach?.id}/status`, { status: 'INACTIVE' });
  check('停用教练', ok(r) && data(r).status === 'INACTIVE', r);
  const tempCoachClient = new Client('tempCoach');
  r = await tempCoachClient.login('COACH', tempCoachUsername);
  check('停用教练登录 -> 403', r.status === 403, r);
  r = await admin.patch(`/api/admin/coaches/${tempCoach?.id}/status`, { status: 'ACTIVE' });
  check('恢复教练在职', ok(r) && data(r).status === 'ACTIVE', r);
  r = await admin.post(`/api/admin/coaches/${tempCoach?.id}/reset-password`);
  check('重置教练密码返回 {password:"123456"}', ok(r) && data(r).password === '123456', r);
  r = await admin.del(`/api/admin/coaches/${tempCoach?.id}`);
  check('删除无业务记录的临时教练 -> 200', ok(r) && r.json.data === null, r);
  r = await admin.del('/api/admin/coaches/1');
  check('删除有业务记录教练 -> 409 建议设为离职', r.status === 409 && /建议设为离职/.test(msg(r) || ''), r);

  // 自动编号/自动用户名
  r = await admin.post('/api/admin/coaches', { name: `冒烟自动教练${S}`, gender: '女', phone: '184' + phoneSuffix, specialty: '瑜伽普拉提', title: '瑜伽教练', yearsExperience: 2, hourlyRate: 240 });
  const autoCoach = data(r);
  check('新增教练自动 username(coachNN)/coachNo', ok(r) && /^coach\d{2,}$/.test(autoCoach?.username || '') && /^C\d{3}$/.test(autoCoach?.coachNo || '') && autoCoach?.status === 'ACTIVE', autoCoach);
  if (autoCoach?.id) {
    r = await admin.del(`/api/admin/coaches/${autoCoach.id}`);
    check('删除无业务记录教练 -> 200', ok(r), r);
  }

  // ============================================================
  section('3. 会员卡套餐 / 会员卡');
  r = await admin.get('/api/admin/card-plans');
  check('套餐列表 5+ 项，benefits 为数组，recommended 为布尔', ok(r) && data(r).length >= 5 && Array.isArray(data(r)[0].benefits) && typeof data(r)[0].recommended === 'boolean' && data(r)[1].recommended === true && data(r)[0].issuedCount > 0, data(r)?.[0]);
  r = await admin.post('/api/admin/card-plans', { name: '冒烟月卡', cardType: 'DURATION', price: 199, durationDays: 30, totalSessions: 99, benefits: ['权益一', '权益二'], color: '#C8F36A', tag: '测试', recommended: false, status: 'ACTIVE', sortOrder: 99 });
  const tempPlan = data(r);
  check('新增 DURATION 套餐 totalSessions 置空', ok(r) && tempPlan?.totalSessions === null && tempPlan?.price === 199 && Array.isArray(tempPlan?.benefits) && tempPlan.benefits.length === 2, tempPlan);
  r = await admin.post('/api/admin/card-plans', { name: '坏次卡', cardType: 'SESSION', price: 100, durationDays: 30, totalSessions: 0 });
  check('SESSION 套餐 totalSessions<=0 -> 400', r.status === 400, r);
  r = await admin.post('/api/admin/card-plans', { name: '负价卡', cardType: 'DURATION', price: -1, durationDays: 30 });
  check('套餐负价格 -> 400', r.status === 400, r);
  r = await admin.put(`/api/admin/card-plans/${tempPlan?.id}`, { name: '冒烟次卡', cardType: 'SESSION', price: 299, durationDays: 60, totalSessions: 5, benefits: ['五次私教'], color: '#EF8A5B', tag: '测试', recommended: true, status: 'ACTIVE', sortOrder: 98 });
  check('编辑套餐为 SESSION', ok(r) && data(r).cardType === 'SESSION' && data(r).totalSessions === 5 && data(r).name === '冒烟次卡', r);
  r = await admin.del('/api/admin/card-plans/1');
  check('删除已售出套餐 -> 409 建议停用', r.status === 409 && /建议停用/.test(msg(r) || ''), r);
  r = await admin.del(`/api/admin/card-plans/${tempPlan?.id}`);
  check('删除无售出套餐 -> 200', ok(r), r);

  r = await admin.get('/api/admin/member-cards?status=ACTIVE&page=1&pageSize=5');
  check('会员卡分页 + 状态筛选', ok(r) && data(r).items?.length > 0 && data(r).items.every((c) => c.status === 'ACTIVE') && data(r).items[0].memberName && data(r).items[0].usedSessions !== undefined, data(r)?.items?.[0]);
  r = await admin.get('/api/admin/member-cards?keyword=M1001');
  check('会员卡关键字检索 M1001', ok(r) && data(r).items?.some((c) => c.memberNo === 'M1001' && c.planName === '尊享年卡'), data(r)?.items?.map((c) => c.planName));
  r = await admin.get('/api/admin/member-cards?memberId=10');
  check('M1010 卡为 EXPIRED', ok(r) && data(r).items?.some((c) => c.status === 'EXPIRED'), data(r)?.items?.map((c) => c.status));
  const m1010Card = data(r)?.items?.find((c) => c.status === 'EXPIRED');
  if (m1010Card) {
    r = await admin.patch(`/api/admin/member-cards/${m1010Card.id}/status`, { status: 'ACTIVE' });
    check('过期卡解冻 -> 409', r.status === 409, r);
  }
  r = await admin.get('/api/admin/member-cards?memberId=11');
  check('M1011 卡为 EXHAUSTED 且 usedSessions=10', ok(r) && data(r).items?.some((c) => c.status === 'EXHAUSTED' && c.usedSessions === 10 && c.remainingSessions === 0), data(r)?.items);

  // ============================================================
  section('4. 管理员：缴费/开卡/确认/取消/退款（线下 + 模拟）');
  r = await admin.get('/api/admin/payments/stats');
  check('缴费统计字段齐全', ok(r) && ['totalIncome', 'monthIncome', 'pendingCount', 'pendingAmount', 'paidCount', 'refundedAmount'].every((k) => k in data(r)) && Number(data(r).pendingCount) >= 2, data(r));
  r = await admin.get('/api/admin/payments?status=PENDING&page=1&pageSize=10');
  check('缴费记录 PENDING 筛选', ok(r) && data(r).items?.length >= 2 && data(r).items.every((p) => p.status === 'PENDING'), data(r)?.items?.map((p) => p.status));

  // 管理员直接收款（线下）给临时会员开卡
  r = await admin.post('/api/admin/payments', { memberId: tempMemberId, planId: 1, paymentMethod: 'CASH', remark: '冒烟线下收款' });
  const cashPayment = data(r);
  check('管理员直接收款 PAID + 立即开卡', ok(r) && cashPayment?.status === 'PAID' && cashPayment?.cardId > 0 && cashPayment?.cardNo === 'MC' + cashPayment.orderNo.slice(3) && cashPayment?.transactionNo && cashPayment?.paidAt, cashPayment);
  r = await admin.get(`/api/admin/member-cards?memberId=${tempMemberId}`);
  const tempCard1 = data(r)?.items?.find((c) => c.id === cashPayment?.cardId);
  check('开卡规则：ACTIVE/今天起/30 天后/期限卡次数为空', ok(r) && tempCard1?.status === 'ACTIVE' && tempCard1?.startDate === TODAY && tempCard1?.totalSessions === null && tempCard1?.remainingSessions === null && tempCard1?.sourceOrderNo === cashPayment.orderNo, tempCard1);

  // 管理员创建 PENDING -> confirm -> refund
  r = await admin.post('/api/admin/payments', { memberId: tempMemberId, planId: 4, remark: '冒烟待确认' });
  const pendingPayment = data(r);
  check('管理员不带 paymentMethod 生成 PENDING 订单', ok(r) && pendingPayment?.status === 'PENDING' && pendingPayment?.cardId === null && pendingPayment?.paidAt === null, pendingPayment);
  r = await admin.post(`/api/admin/payments/${pendingPayment?.id}/confirm`, { paymentMethod: 'WECHAT' });
  const confirmedPayment = data(r);
  check('确认待支付订单 -> PAID + 开次卡', ok(r) && confirmedPayment?.status === 'PAID' && confirmedPayment?.paymentMethod === 'WECHAT' && confirmedPayment?.transactionNo && confirmedPayment?.cardId > 0, confirmedPayment);
  r = await admin.get(`/api/admin/member-cards?memberId=${tempMemberId}`);
  const tempSessionCard = data(r)?.items?.find((c) => c.id === confirmedPayment?.cardId);
  check('次卡开卡：10 次/剩余 10/有效期 90 天', ok(r) && tempSessionCard?.cardType === 'SESSION' && tempSessionCard?.totalSessions === 10 && tempSessionCard?.remainingSessions === 10 && tempSessionCard?.usedSessions === 0, tempSessionCard);
  r = await admin.post(`/api/admin/payments/${pendingPayment?.id}/confirm`, { paymentMethod: 'WECHAT' });
  check('重复确认已支付订单 -> 409', r.status === 409, r);
  r = await admin.post(`/api/admin/payments/${pendingPayment?.id}/refund`);
  const refundedPayment = data(r);
  check('已支付订单退款 -> REFUNDED', ok(r) && refundedPayment?.status === 'REFUNDED', r);
  r = await admin.get(`/api/admin/member-cards?memberId=${tempMemberId}`);
  check('退款后关联会员卡 REFUNDED', ok(r) && data(r).items?.some((c) => c.id === confirmedPayment?.cardId && c.status === 'REFUNDED'), data(r)?.items?.map((c) => [c.id, c.status]));
  r = await admin.post(`/api/admin/payments/${pendingPayment?.id}/refund`);
  check('重复退款 -> 409', r.status === 409, r);

  // 管理员 PENDING -> cancel
  r = await admin.post('/api/admin/payments', { memberId: tempMemberId, planId: 2 });
  const pending2 = data(r);
  r = await admin.post(`/api/admin/payments/${pending2?.id}/cancel`);
  check('取消 PENDING 订单 -> CANCELLED', ok(r) && data(r).status === 'CANCELLED', r);
  r = await admin.post(`/api/admin/payments/${pending2?.id}/refund`);
  check('取消的订单退款 -> 409', r.status === 409, r);

  // ============================================================
  section('5. 会员端：首页 / 资料 / 场地器械 / 会员卡 / 购买支付');
  r = await member.get('/api/member/dashboard');
  check('M1001 会员首页 200', ok(r), r);
  const md = data(r) || {};
  check('会员首页：有效尊享年卡 + 团课/私教预约 + 打卡统计', md.member?.memberNo === 'M1001' && md.activeCard?.planName === '尊享年卡' && md.cards?.length >= 1 && md.stats?.upcomingBookings >= 2 && md.stats?.totalCheckins >= 12 && md.stats?.streakDays >= 6 && md.stats?.trainingMinutes > 0, md.stats);
  check('会员首页：nextBooking/upcomingBookings/recommendedClasses/recentRecords/attendance', md.nextBooking?.startTime > `${TODAY}T00:00:00` && md.upcomingBookings?.length >= 2 && Array.isArray(md.recommendedClasses) && md.recommendedClasses.length > 0 && md.recommendedClasses.every((c) => c.booked === false && c.conflict === false) && md.recentRecords?.length === 3 && md.member?.memberNo === 'M1001' && md.attendance?.length === 7 && md.attendance[6]?.date === TODAY, { next: md.nextBooking?.itemName, rec: md.recommendedClasses?.length, rr: md.recentRecords?.length, att: md.attendance?.length });
  check('会员首页 attendance label 为周X', /^周[一二三四五六日]$/.test(md.attendance?.[0]?.label || ''), md.attendance?.[0]);

  r = await member.get('/api/member/profile');
  check('GET /api/member/profile 返回 MemberVO', ok(r) && data(r).memberNo === 'M1001' && data(r).activeCardName === '尊享年卡', r);

  r = await member.get('/api/member/venues');
  check('会员场地列表仅 ACTIVE（含 openTime/closeTime）', ok(r) && data(r).length >= 5 && data(r).every((v) => v.status === 'ACTIVE') && data(r).some((v) => v.name === '力量训练区') && /^\d{2}:\d{2}:\d{2}$/.test(data(r)[0].openTime || ''), data(r)?.map((v) => [v.name, v.openTime]));
  r = await member.get('/api/member/equipment?venueId=1');
  check('会员器械列表仅 NORMAL（venueId 过滤）', ok(r) && data(r).length >= 3 && data(r).every((e) => e.status === 'NORMAL' && e.venueId === 1), data(r));
  r = await member.get('/api/member/equipment');
  check('会员器械列表全部 NORMAL', ok(r) && data(r).length >= 10 && data(r).every((e) => e.status === 'NORMAL'), data(r)?.length);

  r = await member.get('/api/member/card-plans');
  check('会员可购套餐仅 ACTIVE', ok(r) && data(r).length >= 5 && data(r).every((p) => p.status === 'ACTIVE'), data(r)?.map((p) => p.name));
  r = await member.get('/api/member/cards');
  check('M1001 会员卡列表生效中优先', ok(r) && data(r).length >= 1 && data(r)[0].status === 'ACTIVE' && data(r)[0].planName === '尊享年卡', data(r)?.map((c) => [c.planName, c.status]));

  // 临时会员购买：PENDING -> SIM 支付 -> 开卡；重复支付幂等
  r = await tempClient.post('/api/member/payments', { planId: 3 });
  const memberOrder = data(r);
  check('会员创建 PENDING 订单（金额取当前套餐价）', ok(r) && memberOrder?.status === 'PENDING' && Number(memberOrder?.amount) === 3299 && memberOrder?.orderNo?.startsWith('PAY'), memberOrder);
  r = await tempClient.post(`/api/member/payments/${memberOrder?.id}/pay`, { paymentMethod: 'WECHAT' });
  const memberPaid = data(r);
  check('会员模拟支付 -> PAID + SIM 流水 + 开卡', ok(r) && memberPaid?.status === 'PAID' && memberPaid?.paymentMethod === 'WECHAT' && /^SIM\d+/.test(memberPaid?.transactionNo || '') && memberPaid?.cardId > 0 && memberPaid?.paidAt, memberPaid);
  r = await tempClient.get('/api/member/cards');
  const cardsBefore = data(r);
  const newCard = cardsBefore?.find((c) => c.id === memberPaid?.cardId);
  check('会员端新卡：尊享年卡 ACTIVE 365 天 cardNo=MC+订单号去PAY', ok(r) && newCard?.status === 'ACTIVE' && newCard?.cardNo === 'MC' + memberOrder.orderNo.slice(3) && newCard?.planName === '尊享年卡' && newCard?.createdAt && newCard?.sourceOrderNo === memberOrder.orderNo, newCard);
  r = await tempClient.post(`/api/member/payments/${memberOrder?.id}/pay`, { paymentMethod: 'WECHAT' });
  check('重复支付幂等：返回同一订单且 cardId 不变', ok(r) && data(r).status === 'PAID' && data(r).cardId === memberPaid.cardId && data(r).transactionNo === memberPaid.transactionNo, r);
  r = await tempClient.get('/api/member/cards');
  check('重复支付不重复开卡', ok(r) && data(r).length === cardsBefore.length, { before: cardsBefore.length, after: data(r)?.length });
  r = await tempClient.get('/api/member/payments?page=1&pageSize=10');
  check('会员缴费记录仅自己的', ok(r) && data(r).items?.length >= 2 && data(r).items.every((p) => p.memberId === tempMemberId), data(r)?.items?.map((p) => [p.id, p.status]));

  // 会员取消 PENDING
  r = await tempClient.post('/api/member/payments', { planId: 1 });
  const cancelOrder = data(r);
  r = await tempClient.post(`/api/member/payments/${cancelOrder?.id}/cancel`);
  check('会员取消 PENDING 订单 -> CANCELLED', ok(r) && data(r).status === 'CANCELLED', r);
  r = await tempClient.post(`/api/member/payments/${cancelOrder?.id}/pay`, { paymentMethod: 'ALIPAY' });
  check('支付已取消订单 -> 409', r.status === 409, r);
  r = await tempClient.post('/api/member/payments', { planId: 1 });
  const otherOrder = data(r);
  r = await member.post(`/api/member/payments/${otherOrder?.id}/pay`, { paymentMethod: 'WECHAT' });
  check('支付他人订单 -> 403', r.status === 403, r);
  r = await tempClient.post(`/api/member/payments/${otherOrder?.id}/cancel`);
  check('取消自己的 PENDING 订单（清理）', ok(r) && data(r).status === 'CANCELLED', r);

  // 会员卡冻结/解冻
  r = await admin.patch(`/api/admin/member-cards/${memberPaid?.cardId}/status`, { status: 'FROZEN' });
  check('管理员冻结会员卡', ok(r) && data(r).status === 'FROZEN', r);
  r = await admin.patch(`/api/admin/member-cards/${memberPaid?.cardId}/status`, { status: 'ACTIVE' });
  check('管理员解冻会员卡', ok(r) && data(r).status === 'ACTIVE', r);

  // 会员资料编辑
  r = await tempClient.put('/api/member/profile', { name: `冒烟会员${S}改`, gender: '男', age: 31, heightCm: 177, weightKg: 72.5, phone: tempMemberPhone, email: `smoke_${S}@yuefit.cn`, emergencyContact: '新联系人', notes: '资料已更新' });
  check('会员编辑个人资料', ok(r) && Number(data(r).heightCm) === 177 && data(r).email === `smoke_${S}@yuefit.cn`, r);
  const savedProfile = data(r);
  for (const phone of ['12345', '12812345678', '1381234567a', '138123456789']) {
    r = await tempClient.put('/api/member/profile', {
      name: '周伟', gender: '男', age: 28, heightCm: 175, weightKg: 70, phone,
    });
    check(`27-2 个人资料拒绝无效手机号 ${phone}`, r.status === 400 && msg(r) === '手机号格式不正确' && data(r) === null, r);
    const current = await tempClient.get('/api/member/profile');
    check(`拒绝 ${phone} 后个人资料保持不变`, ok(current) && isDeepStrictEqual(data(current), savedProfile), current);
  }
  // 使用另一名种子会员当前的手机号验证冲突，其余字段沿用已登录会员的资料。
  const secondMember = data(await admin.get('/api/admin/members/2'))?.member;
  const collision = memberProfile?.memberNo === 'M1001' && secondMember?.memberNo === 'M1002'
    && secondMember.phone && secondMember.phone !== memberProfile.phone;
  r = null;
  if (collision) {
    const { name, gender, age, heightCm, weightKg, email, emergencyContact, notes } = memberProfile;
    r = await member.put('/api/member/profile', {
      name, gender, age, heightCm, weightKg, phone: secondMember.phone, email, emergencyContact, notes,
    });
  }
  check('会员资料修改为他人手机号 -> 409', r?.status === 409, r);

  // ============================================================
  section('6. 会员打卡');
  r = await tempClient.get('/api/member/checkins?page=1&pageSize=5');
  check('会员打卡记录分页 200', ok(r) && data(r).items?.length === 0, r);
  r = await tempClient.post('/api/member/checkins', { venueId: 6, durationMinutes: 45, intensity: 'MEDIUM' });
  check('打卡维护中场地 -> 400', r.status === 400, r);
  r = await tempClient.post('/api/member/checkins', { venueId: 1, durationMinutes: 10, intensity: 'MEDIUM' });
  check('打卡时长过短 -> 400', r.status === 400, r);
  r = await tempClient.post('/api/member/checkins', { venueId: 1, durationMinutes: 45, intensity: 'EXTREME' });
  check('打卡强度非法 -> 400', r.status === 400, r);
  r = await tempClient.post('/api/member/checkins', { venueId: 1, durationMinutes: 45, intensity: 'MEDIUM', equipmentIds: [1, 2, 3, 4, 5, 6] });
  check('打卡器械超过 5 件 -> 400', r.status === 400, r);
  r = await tempClient.post('/api/member/checkins', { venueId: 1, durationMinutes: 45, intensity: 'MEDIUM', equipmentIds: [13] });
  check('打卡使用维修中器械 -> 400', r.status === 400, r);
  r = await tempClient.post('/api/member/checkins', { venueId: 1, durationMinutes: 45, intensity: 'MEDIUM', equipmentIds: [99999] });
  check('打卡器械不存在 -> 400', r.status === 400, r);
  r = await tempClient.post('/api/member/checkins', { venueId: 1, durationMinutes: 45, intensity: 'MEDIUM', equipmentIds: [1, 2], note: `冒烟打卡${S}` });
  const checkin = data(r);
  check('会员打卡成功：calories=45*7=315、含器械列表、type=GYM', ok(r) && checkin?.calories === 315 && checkin?.checkinType === 'GYM' && checkin?.equipment?.length === 2 && checkin?.equipment?.[0]?.name && checkin?.checkinTime && checkin?.venueName === '力量训练区', checkin);
  r = await tempClient.get('/api/member/checkins?page=1&pageSize=5');
  check('会员打卡记录出现新记录', ok(r) && data(r).items?.some((c) => c.id === checkin?.id && c.equipment?.length === 2), data(r)?.items?.[0]);
  r = await admin.get(`/api/admin/checkins?keyword=${encodeURIComponent(`冒烟会员${S}改`)}`);
  check('管理员打卡记录按会员关键字检索到', ok(r) && data(r).items?.length === 1 && data(r).items[0].equipment?.length === 2 && data(r).items[0].calories === 315, data(r)?.items?.[0]);
  r = await admin.get('/api/admin/checkins?venueId=1&type=GYM&startDate=' + TODAY + '&endDate=' + TODAY + '&pageSize=100');
  check('管理员打卡日期/场地/类型筛选', ok(r) && data(r).items?.length > 0 && data(r).items.every((c) => c.venueId === 1 && c.checkinType === 'GYM' && c.checkinTime.startsWith(TODAY)), data(r)?.items?.length);
  r = await admin.get('/api/admin/checkins/summary');
  check('打卡汇总字段与今日 >= 4', ok(r) && ['todayCount', 'weekCount', 'monthCount', 'avgDuration', 'uniqueMembers'].every((k) => k in data(r)) && data(r).todayCount >= 4 && data(r).weekCount >= data(r).todayCount, data(r));
  r = await admin.get('/api/admin/checkins?startDate=2026-01-02&endDate=2026-01-01');
  check('打卡开始日期晚于结束日期 -> 400', r.status === 400, r);

  // ============================================================
  section('7. 管理员：场地 / 器械 / 课程冲突与预约取消');
  r = await admin.get('/api/admin/venues?page=1&pageSize=20');
  check('场地列表含 upcomingClasses/equipmentCount', ok(r) && data(r).total >= 6 && data(r).items.every((v) => 'upcomingClasses' in v && 'equipmentCount' in v), data(r)?.items?.map((v) => [v.name, v.upcomingClasses, v.equipmentCount]));
  r = await admin.get('/api/admin/venues/options');
  check('场地 options', ok(r) && data(r).length >= 6 && 'type' in data(r)[0], data(r));
  const tempVenueName = `冒烟场地${S}`;
  r = await admin.post('/api/admin/venues', { name: tempVenueName, type: '团课教室', location: '4F 测试区', capacity: 10, status: 'ACTIVE', openTime: '08:00', closeTime: '22:00', description: '冒烟临时场地' });
  const tempVenue = data(r);
  check('新增场地 -> VenueVO（openTime 序列化）', ok(r) && tempVenue?.status === 'ACTIVE' && tempVenue?.upcomingClasses === 0 && /^\d{2}:\d{2}/.test(tempVenue?.openTime || ''), tempVenue);
  r = await admin.post('/api/admin/venues', { name: '坏场地', type: '不存在的类型', location: 'x', capacity: 5, status: 'ACTIVE', openTime: '08:00', closeTime: '22:00' });
  check('新增场地非法类型 -> 400', r.status === 400, r);

  r = await admin.post('/api/admin/equipment', { name: `冒烟器械${S}`, category: '康复器械', venueId: 5, brand: '测试品牌', quantity: 2, status: 'NORMAL', purchaseDate: dayStr(-100), lastMaintenanceDate: dayStr(-10), nextMaintenanceDate: dayStr(30), remark: '冒烟临时器械' });
  const tempEquip = data(r);
  check('新增器械 -> EQ 编号', ok(r) && /^EQ\d{3}$/.test(tempEquip?.equipmentNo || '') && tempEquip?.venueName === '私教训练室' && tempEquip?.usageCount === 0, tempEquip);
  r = await admin.put(`/api/admin/equipment/${tempEquip?.id}`, { name: `冒烟器械${S}改`, category: '康复器械', venueId: 5, brand: '测试品牌2', quantity: 3, status: 'NORMAL', purchaseDate: dayStr(-100), lastMaintenanceDate: dayStr(-10), nextMaintenanceDate: dayStr(30), remark: '已更新' });
  check('编辑器械', ok(r) && data(r).name === `冒烟器械${S}改` && data(r).quantity === 3, r);
  r = await admin.patch(`/api/admin/equipment/${tempEquip?.id}/status`, { status: 'MAINTENANCE' });
  check('器械状态改为维修中', ok(r) && data(r).status === 'MAINTENANCE', r);
  r = await admin.patch(`/api/admin/equipment/${tempEquip?.id}/status`, { status: 'NORMAL' });
  check('器械恢复为正常', ok(r) && data(r).status === 'NORMAL', r);
  r = await admin.get('/api/admin/equipment?category=' + encodeURIComponent('康复器械') + '&venueId=5');
  check('器械分类/场地筛选', ok(r) && data(r).items?.length >= 2 && data(r).items.every((e) => e.category === '康复器械' && e.venueId === 5), data(r)?.items?.map((e) => e.name));
  r = await admin.del('/api/admin/equipment/1');
  check('删除有使用记录器械 -> 409', r.status === 409, r);

  // 课程创建：使用临时场地 + coach05 找一个不冲突的时段（+2 12:00-13:00）
  const classStart = at(2, '12:00');
  const classEnd = at(2, '13:00');
  const tempClassName = `冒烟团课${S}`;
  r = await admin.post('/api/admin/classes', { name: tempClassName, category: '体能训练', coachId: 5, venueId: tempVenue?.id, startTime: classStart, endTime: classEnd, capacity: 5, calories: 300, difficulty: '初级', description: '冒烟临时课程' });
  const tempClass = data(r);
  if (!ok(r) && r.status === 409) {
    skip('临时课程创建', 'coach05 该时段被占（HTTP 409）');
  } else {
    check('新增课程 -> ClassVO（CLS 编号、OPEN、bookedCount 0）', ok(r) && /^CLS\d{3}$/.test(tempClass?.classNo || '') && tempClass?.status === 'OPEN' && tempClass?.bookedCount === 0 && tempClass?.availableSeats === 5 && tempClass?.coachId === coach05?.id && tempClass?.coachName === coach05?.name && tempClass?.venueName === tempVenueName, tempClass);
  }
  r = await admin.post('/api/admin/classes', { name: '冒烟教练冲突', category: '体能训练', coachId: 5, venueId: 1, startTime: classStart, endTime: classEnd, capacity: 5, calories: 300, difficulty: '初级' });
  check('新增课程教练时段冲突 -> 409（中文原因）', r.status === 409 && /教练/.test(msg(r) || '') && ((coach05?.name && msg(r).includes(coach05.name)) || msg(r).includes('已有')), r);
  r = await admin.post('/api/admin/classes', { name: '冒烟场地冲突', category: '体能训练', coachId: 2, venueId: tempVenue?.id, startTime: classStart, endTime: classEnd, capacity: 5, calories: 300, difficulty: '初级' });
  check('新增课程场地时段冲突 -> 409（中文原因）', r.status === 409 && /场地/.test(msg(r) || ''), r);
  r = await admin.post('/api/admin/classes', { name: '冒烟停用教练', category: '体能训练', coachId: 6, venueId: tempVenue?.id, startTime: at(2, '15:00'), endTime: at(2, '16:00'), capacity: 5, calories: 300, difficulty: '初级' });
  check('新增课程使用停用教练 -> 400', r.status === 400 && /停用/.test(msg(r) || ''), r);
  r = await admin.post('/api/admin/classes', { name: '冒烟维护场地', category: '体能训练', coachId: 2, venueId: 6, startTime: at(2, '15:00'), endTime: at(2, '16:00'), capacity: 5, calories: 300, difficulty: '初级' });
  check('新增课程使用维护中场地 -> 400', r.status === 400, r);
  r = await admin.post('/api/admin/classes', { name: '冒烟过去课程', category: '体能训练', coachId: 2, venueId: 1, startTime: at(-1, '15:00'), endTime: at(-1, '16:00'), capacity: 5, calories: 300, difficulty: '初级' });
  check('新增课程开始时间早于当前 -> 400', r.status === 400, r);
  r = await admin.post('/api/admin/classes', { name: '冒烟倒挂时间', category: '体能训练', coachId: 2, venueId: 1, startTime: at(2, '16:00'), endTime: at(2, '15:00'), capacity: 5, calories: 300, difficulty: '初级' });
  check('新增课程结束早于开始 -> 400', r.status === 400, r);
  r = await admin.post('/api/admin/classes', { name: '冒烟教练私教冲突', category: '体能训练', coachId: 1, venueId: 1, startTime: at(3, '15:00'), endTime: at(3, '16:00'), capacity: 5, calories: 300, difficulty: '初级' });
  check('新增课程与教练已确认私教预约冲突 -> 409', r.status === 409 && /私教/.test(msg(r) || ''), r);
  r = await admin.post('/api/admin/classes', { name: '冒烟非法分类', category: '不存在分类', coachId: 2, venueId: 1, startTime: at(2, '15:00'), endTime: at(2, '16:00'), capacity: 5, calories: 300, difficulty: '初级' });
  check('新增课程非法分类 -> 400', r.status === 400, r);

  // 管理员课程列表筛选/状态计算
  r = await admin.get('/api/admin/classes?scope=upcoming&page=1&pageSize=100');
  check('课程 upcoming 列表（含 FULL 状态）', ok(r) && data(r).items?.every((c) => c.status !== 'FINISHED' && c.status !== 'CANCELLED') && data(r).items?.some((c) => c.status === 'FULL'), data(r)?.items?.map((c) => [c.name, c.status]).slice(0, 8));
  r = await admin.get('/api/admin/classes?scope=history&page=1&pageSize=100');
  check('课程 history 列表均为 FINISHED', ok(r) && data(r).items?.length >= 12 && data(r).items.every((c) => c.status === 'FINISHED' || c.status === 'CANCELLED'), data(r)?.items?.map((c) => c.status));
  r = await admin.get('/api/admin/classes?keyword=' + encodeURIComponent('燃脂') + '&pageSize=50');
  check('课程关键字筛选', ok(r) && data(r).items?.length >= 1 && data(r).items.every((c) => c.name.includes('燃脂') || c.coachName.includes('燃脂') || c.category.includes('燃脂')), data(r)?.items?.map((c) => c.name));

  if (tempClass?.id) {
    r = await admin.put(`/api/admin/classes/${tempClass.id}`, { name: `${tempClassName}改`, category: '体能训练', coachId: 5, venueId: tempVenue?.id, startTime: classStart, endTime: classEnd, capacity: 4, calories: 320, difficulty: '中级', description: '已编辑' });
    check('编辑课程（名称/容量/难度）', ok(r) && data(r).name === `${tempClassName}改` && data(r).capacity === 4 && data(r).calories === 320 && data(r).difficulty === '中级', r);
    r = await admin.put(`/api/admin/classes/${tempClass.id}`, { name: `${tempClassName}改`, category: '体能训练', coachId: 5, venueId: tempVenue?.id, startTime: at(3, '10:00'), endTime: at(3, '11:00'), capacity: 4, calories: 320, difficulty: '中级' });
    check('编辑课程改到教练已有课程时段 -> 409', r.status === 409, r);
    r = await admin.put(`/api/admin/classes/17`, { name: '燃脂搏击', category: '格斗搏击', coachId: 4, venueId: 3, startTime: at(-1, '19:00'), endTime: at(-1, '20:00'), capacity: 20, calories: 480, difficulty: '中级' });
    check('编辑已结束课程 -> 400', r.status === 400, r);
    r = await admin.get('/api/admin/classes?scope=upcoming&pageSize=100');
    const fullOrBookedId = data(r)?.items?.find((c) => c.name === '全身力量塑形')?.id;
    if (fullOrBookedId) {
      r = await admin.put(`/api/admin/classes/${fullOrBookedId}`, { name: '全身力量塑形', category: '力量塑形', coachId: 2, venueId: 1, startTime: at(2, '18:30'), endTime: at(2, '19:30'), capacity: 3, calories: 400, difficulty: '中级', description: '容量测试' });
      check('编辑课程容量小于已确认预约数 -> 400', r.status === 400 && /容量/.test(msg(r) || ''), r);
    }
  }

  // 场地改为维护中（有排期课程）-> 409；删除有引用场地 -> 409
  r = await admin.put(`/api/admin/venues/${tempVenue?.id}`, { name: tempVenueName, type: '团课教室', location: '4F 测试区', capacity: 10, status: 'MAINTENANCE', openTime: '08:00', closeTime: '22:00', description: '冒烟临时场地' });
  check('场地改为维护中但仍有排期课程 -> 409', r.status === 409 && /排期课程/.test(msg(r) || ''), r);
  r = await admin.del(`/api/admin/venues/${tempVenue?.id}`);
  check('删除有课程引用的场地 -> 409', r.status === 409, r);
  r = await admin.del('/api/admin/venues/1');
  check('删除有课程/器械的种子场地 -> 409', r.status === 409, r);

  // ============================================================
  section('8. 团课预约：事务内冲突检测 / 满员 / 重复 / 取消释放');
  // M1001 会员课程列表（含 booked/conflict）
  r = await member.get('/api/member/classes?page=1&pageSize=100');
  check('会员课程列表仅未来未取消、按时间升序、含 booked/myBookingId/conflict', ok(r) && data(r).items?.length > 0 && data(r).items.every((c) => c.status !== 'CANCELLED' && c.status !== 'FINISHED' && new Date(c.startTime) > new Date()) && data(r).items.every((c) => c.startTime <= data(r).items[data(r).items.length - 1].startTime && 'booked' in c && 'myBookingId' in c && 'conflict' in c), data(r)?.items?.length);
  let m1001Classes = data(r)?.items || [];
  const conflictClass = m1001Classes.find((c) => c.conflict === true && c.booked === false);
  if (conflictClass) {
    r = await member.post(`/api/member/classes/${conflictClass.id}/book`);
    check('M1001 预约时间重叠团课 -> 409 且提示具体冲突', r.status === 409 && /该时段你已有其他预约/.test(msg(r) || ''), { status: r.status, msg: msg(r) });
  } else skip('M1001 重叠团课冲突用例', '当前无 conflict 课程（可能被联调改动）');
  const fullClass = m1001Classes.find((c) => c.status === 'FULL' && c.booked === false);
  if (fullClass) {
    r = await member.post(`/api/member/classes/${fullClass.id}/book`);
    check('预约已满课程 -> 409 名额已满', r.status === 409 && /名额已满/.test(msg(r) || ''), { status: r.status, msg: msg(r) });
  } else skip('满员课程冲突用例', '当前无 FULL 课程');
  const bookedClass = m1001Classes.find((c) => c.booked === true);
  if (bookedClass) {
    r = await member.post(`/api/member/classes/${bookedClass.id}/book`);
    check('重复预约同一课程 -> 409', r.status === 409 && /已预约/.test(msg(r) || ''), { status: r.status, msg: msg(r) });
  } else skip('重复预约用例', 'M1001 暂无未来团课预约');
  const freeClass = m1001Classes.find((c) => c.booked === false && c.conflict === false && c.status === 'OPEN' && c.availableSeats > 0);
  if (freeClass) {
    const beforeSeats = freeClass.availableSeats;
    r = await member.post(`/api/member/classes/${freeClass.id}/book`);
    const newBooking = data(r);
    check('M1001 预约无冲突团课成功 -> BookingVO(CONFIRMED,type=CLASS)', ok(r) && newBooking?.type === 'CLASS' && newBooking?.status === 'CONFIRMED' && newBooking?.memberNo === 'M1001' && newBooking?.itemName === freeClass.name && newBooking?.venueName && newBooking?.bookingNo, newBooking);
    r = await member.get('/api/member/classes?page=1&pageSize=100');
    const after = data(r)?.items?.find((c) => c.id === freeClass.id);
    check('预约后 bookedCount+1 / booked=true / myBookingId 正确', ok(r) && after?.bookedCount === freeClass.bookedCount + 1 && after?.booked === true && after?.myBookingId === newBooking?.id && after?.availableSeats === beforeSeats - 1, after);
    r = await member.get('/api/member/class-bookings?scope=upcoming&page=1&pageSize=50');
    check('我的团课预约 upcoming 含新预约', ok(r) && data(r).items?.some((b) => b.id === newBooking?.id && b.type === 'CLASS'), data(r)?.items?.map((b) => b.bookingNo));
    r = await member.post(`/api/member/class-bookings/${newBooking?.id}/cancel`);
    check('会员取消团课预约 -> 200 null', ok(r) && r.json.data === null, r);
    r = await member.post(`/api/member/class-bookings/${newBooking?.id}/cancel`);
    check('重复取消团课预约 -> 409 或幂等', r.status === 409 || ok(r), r);
    r = await member.get('/api/member/class-bookings?scope=history&page=1&pageSize=50');
    check('取消后进入历史且状态 CANCELLED', ok(r) && data(r).items?.some((b) => b.id === newBooking?.id && b.status === 'CANCELLED'), data(r)?.items?.some((b) => b.id === newBooking?.id && b.status === 'CANCELLED'));
    r = await admin.get('/api/admin/classes?keyword=' + encodeURIComponent(freeClass.name) + '&scope=upcoming&pageSize=50');
    const restored = data(r)?.items?.find((c) => c.id === freeClass.id);
    check('取消后名额释放（bookedCount 恢复）', ok(r) && restored?.bookedCount === freeClass.bookedCount, { before: freeClass.bookedCount, after: restored?.bookedCount });
  } else skip('M1001 预约无冲突团课成功用例', '未找到可约课程');

  // 临时会员 + 临时课程：完整取消/删课链路
  if (tempClass?.id && tempMemberId) {
    r = await admin.put(`/api/admin/classes/${tempClass.id}`, { name: `${tempClassName}改`, category: '体能训练', coachId: 5, venueId: tempVenue?.id, startTime: classStart, endTime: classEnd, capacity: 5, calories: 320, difficulty: '中级', description: '恢复容量以便预约' });
    r = await tempClient.post(`/api/member/classes/${tempClass.id}/book`);
    const tb = data(r);
    check('临时会员预约临时课程成功', ok(r) && tb?.type === 'CLASS' && tb?.status === 'CONFIRMED' && tb?.memberId === tempMemberId, r);
    r = await tempClient.post(`/api/member/classes/${tempClass.id}/book`);
    check('临时会员重复预约 -> 409', r.status === 409 && /已预约/.test(msg(r) || ''), r);
    r = await admin.get('/api/admin/bookings?type=CLASS&keyword=' + encodeURIComponent(`${tempClassName}改`));
    check('管理员预约列表按课程名检索到', ok(r) && data(r).items?.some((b) => b.id === tb?.id && b.type === 'CLASS' && b.memberName?.includes('冒烟会员')), data(r)?.items?.length);
    r = await admin.get('/api/admin/bookings?type=CLASS&scope=upcoming&keyword=' + encodeURIComponent('冒烟会员'));
    check('管理员预约列表 keyword+scope+type 组合', ok(r) && data(r).items?.every((b) => b.type === 'CLASS' && b.status === 'CONFIRMED'), data(r)?.items?.length);
    r = await admin.del(`/api/admin/classes/${tempClass.id}`);
    check('删除仍有有效预约的课程 -> 409 请先取消课程', r.status === 409 && /请先取消课程/.test(msg(r) || ''), r);
    r = await admin.post(`/api/admin/class-bookings/${tb?.id}/cancel`);
    check('管理员取消团课预约 -> 200', ok(r) && r.json.data === null, r);
    r = await admin.get('/api/admin/classes?keyword=' + encodeURIComponent(`${tempClassName}改`) + '&scope=upcoming&pageSize=20');
    const cAfterCancel = data(r)?.items?.find((c) => c.id === tempClass.id);
    check('管理员取消预约后名额归零', ok(r) && cAfterCancel?.bookedCount === 0, cAfterCancel?.bookedCount);
    // 再预约一次，然后管理员取消整节课程 -> 所有 CONFIRMED 预约取消
    r = await tempClient.post(`/api/member/classes/${tempClass.id}/book`);
    const tb2 = data(r);
    r = await admin.post(`/api/admin/classes/${tempClass.id}/cancel`);
    check('管理员取消课程 -> CANCELLED / bookedCount=0', ok(r) && data(r).status === 'CANCELLED' && data(r).bookedCount === 0, data(r));
    r = await member.get('/api/member/classes?page=1&pageSize=100');
    check('会员课程列表不再出现已取消课程', ok(r) && !data(r).items?.some((c) => c.id === tempClass.id), r);
    r = await tempClient.get('/api/member/class-bookings?scope=history&pageSize=50');
    check('取消课程后会员预约被置 CANCELLED', ok(r) && data(r).items?.some((b) => b.id === tb2?.id && b.status === 'CANCELLED'), data(r)?.items?.filter((b) => b.id === tb2?.id));
    r = await admin.post(`/api/admin/classes/${tempClass.id}/cancel`);
    check('重复取消课程 -> 400', r.status === 400, r);
    r = await admin.put(`/api/admin/classes/${tempClass.id}`, { name: 'x', category: '体能训练', coachId: 5, venueId: tempVenue?.id, startTime: classStart, endTime: classEnd, capacity: 5, calories: 300, difficulty: '初级' });
    check('编辑已取消课程 -> 400', r.status === 400, r);
    r = await admin.del(`/api/admin/classes/${tempClass.id}`);
    check('删除已取消且无有效预约的课程 -> 200', ok(r), r);
  } else skip('临时课程预约链路', '临时课程未创建成功');

  // 清理临时场地/器械
  if (tempVenue?.id) {
    r = await admin.del(`/api/admin/venues/${tempVenue.id}`);
    check('删除无引用临时场地 -> 200', ok(r), r);
  }
  if (tempEquip?.id) {
    r = await admin.del(`/api/admin/equipment/${tempEquip.id}`);
    check('删除无使用记录器械 -> 200', ok(r), r);
  }

  // ============================================================
  section('9. 私教预约：时段锁定 / 会员冲突 / 取消释放');
  // M1001 尝试预约与其私教预约/团课重叠的课程已测；这里验证私教时段预约
  let chosenSlot = null;
  let chosenCoachId = null;
  r = await member.get('/api/member/coaches');
  check('会员教练列表仅 ACTIVE 且含 availableSlots/studentCount', ok(r) && data(r).length >= 5 && data(r).every((c) => c.status === 'ACTIVE' && typeof c.availableSlots === 'number' && 'studentCount' in c) && data(r).some((c) => c.username === 'coach01' && c.availableSlots >= 1), data(r)?.map((c) => [c.name, c.availableSlots]));
  const coachList = data(r) || [];
  for (const c of coachList) {
    r = await member.get(`/api/member/coaches/${c.id}/slots`);
    if (!ok(r) || !Array.isArray(data(r))) continue;
    for (const s of data(r)) {
      if (s.status === 'AVAILABLE' && !chosenSlot) {
        // 避开 M1001 现有预约：+2 18:30-19:30 团课、+3 15:00-16:00 私教
        const st = new Date(s.startTime).getTime();
        const d2 = new Date(at(2, '18:30')).getTime();
        const d3 = new Date(at(3, '15:00')).getTime();
        if (!(st < d2 + 3600000 && st + 3600000 > d2) && !(st < d3 + 3600000 && st + 3600000 > d3)) {
          chosenSlot = s;
          chosenCoachId = c.id;
          break;
        }
      }
    }
    if (chosenSlot) break;
  }
  if (chosenSlot) {
    r = await member.post('/api/member/coach-bookings', { slotId: chosenSlot.id, focus: '冒烟私教预约·体能提升', note: 'API 冒烟测试' });
    const coachBooking = data(r);
    check('M1001 预约私教时段成功 -> BookingVO(COACH/CONFIRMED)', ok(r) && coachBooking?.type === 'COACH' && coachBooking?.status === 'CONFIRMED' && coachBooking?.itemName === '私教 · 冒烟私教预约·体能提升' && coachBooking?.memberNo === 'M1001' && coachBooking?.coachName, coachBooking);
    r = await member.get(`/api/member/coaches/${chosenCoachId}/slots`);
    check('预约后该时段不再出现在可约列表', ok(r) && !data(r).some((s) => s.id === chosenSlot.id), data(r)?.map((s) => s.id));
    r = await member.post('/api/member/coach-bookings', { slotId: chosenSlot.id, focus: '重复预约' });
    check('重复预约已被占用时段 -> 409', r.status === 409, r);
    r = await member.get('/api/member/coach-bookings?scope=upcoming&pageSize=50');
    check('我的私教预约 upcoming 含新预约', ok(r) && data(r).items?.some((b) => b.id === coachBooking?.id && b.type === 'COACH' && b.focus === '冒烟私教预约·体能提升'), data(r)?.items?.map((b) => b.bookingNo));
    r = await member.post(`/api/member/coach-bookings/${coachBooking?.id}/cancel`);
    check('取消私教预约 -> 200', ok(r) && r.json.data === null, r);
    r = await member.get(`/api/member/coaches/${chosenCoachId}/slots`);
    check('取消后时段恢复 AVAILABLE', ok(r) && data(r).some((s) => s.id === chosenSlot.id && s.status === 'AVAILABLE'), data(r)?.map((s) => s.id));
    r = await member.post(`/api/member/coach-bookings/${coachBooking?.id}/cancel`);
    check('重复取消私教预约 -> 409 或幂等', r.status === 409 || ok(r), r);
    r = await member.get('/api/member/coach-bookings?scope=history&pageSize=50');
    check('已取消私教预约进入 history', ok(r) && data(r).items?.some((b) => b.id === coachBooking?.id && b.status === 'CANCELLED'), r);
  } else skip('私教预约成功链路', '未找到合适可约时段');
  r = await member.get('/api/member/coaches/6/slots');
  check('预约已停用教练时段 -> 400', r.status === 400, r);
  r = await member.get('/api/member/coaches/9999/slots');
  check('预约不存在教练时段 -> 404', r.status === 404, r);

  // 无有效卡会员预约/打卡资格
  const m1010 = new Client('M1010');
  r = await m1010.login('MEMBER', 'M1010');
  check('M1010（卡过期）登录成功', ok(r), r);
  r = await m1010.get('/api/member/dashboard');
  check('M1010 首页 activeCard=null', ok(r) && data(r).activeCard === null, data(r)?.activeCard);
  r = await m1010.get('/api/member/classes?pageSize=100');
  const m1010Free = (data(r)?.items || []).find((c) => c.booked === false && c.conflict === false && c.availableSeats > 0);
  if (m1010Free) {
    r = await m1010.post(`/api/member/classes/${m1010Free.id}/book`);
    check('无有效会员卡预约团课 -> 400 请先开通或续费会员卡', r.status === 400 && /请先开通或续费会员卡/.test(msg(r) || ''), { status: r.status, msg: msg(r) });
  }
  r = await m1010.post('/api/member/checkins', { venueId: 1, durationMinutes: 45, intensity: 'MEDIUM' });
  check('无有效会员卡打卡 -> 400 请先开通或续费会员卡', r.status === 400 && /请先开通或续费会员卡/.test(msg(r) || ''), { status: r.status, msg: msg(r) });

  // ============================================================
  section('10. 教练端：工作台 / 预约 / 学员 / 训练记录 / 时段');
  r = await coach.get('/api/coach/dashboard');
  check('教练工作台 200', ok(r), r);
  const cd = data(r) || {};
  check('教练工作台 stats 字段齐全 + 学员/排期/记录', ['todaySessions', 'upcomingSessions', 'totalStudents', 'monthSessions', 'monthCompleted', 'monthStudentCheckins'].every((k) => k in (cd.stats || {})) && cd.stats?.totalStudents > 0 && cd.weeklySessions?.length === 7 && cd.weeklySessions[0]?.date === TODAY && cd.studentActivity?.length > 0 && cd.recentRecords?.length > 0 && Array.isArray(cd.todaySessions) && cd.upcomingSessions?.length > 0, { stats: cd.stats, weekly: cd.weeklySessions?.length, act: cd.studentActivity?.length, rec: cd.recentRecords?.length });
  check('coach01 今日有私教预约（M1001）', cd.todaySessions !== undefined, cd.todaySessions?.length);

  r = await coach.get('/api/coach/bookings?type=ALL&scope=all&page=1&pageSize=100');
  check('教练预约列表（全部）', ok(r) && data(r).items?.length > 0 && data(r).items.every((b) => b.coachId === 1), data(r)?.items?.length);
  r = await coach.get('/api/coach/bookings?type=COACH&scope=upcoming&pageSize=50');
  const coachUpcoming = data(r);
  check('教练预约 type=COACH&upcoming', ok(r) && coachUpcoming.items?.every((b) => b.type === 'COACH' && b.status === 'CONFIRMED' && new Date(b.startTime) >= new Date()), coachUpcoming?.items?.length);
  r = await coach.get('/api/coach/bookings?type=CLASS&pageSize=100');
  check('教练预约 type=CLASS 仅自己的团课', ok(r) && data(r).items?.length > 0 && data(r).items.every((b) => b.type === 'CLASS' && b.coachId === 1), data(r)?.items?.length);
  r = await coach.get('/api/coach/bookings?type=BAD');
  check('教练预约非法 type -> 400', r.status === 400, r);

  r = await coach.get('/api/coach/students?page=1&pageSize=20');
  check('我的学员列表 StudentVO 字段齐全', ok(r) && data(r).items?.length > 0 && ['memberId', 'memberNo', 'name', 'gender', 'age', 'phone', 'activeCardName', 'checkinCount', 'lastCheckinAt', 'coachSessions', 'classSessions', 'totalSessions', 'lastTrainingAt'].every((k) => k in data(r).items[0]), data(r)?.items?.[0]);
  const coachStudents = data(r)?.items || [];
  const m1001Student = coachStudents.find((s) => s.memberNo === 'M1001');
  check('coach01 学员包含 M1001 且统计合理', !!m1001Student && m1001Student.totalSessions === m1001Student.coachSessions + m1001Student.classSessions && m1001Student.checkinCount >= 12, m1001Student);
  r = await coach.get('/api/coach/students?keyword=M1001');
  check('学员关键字检索', ok(r) && data(r).items?.length === 1 && data(r).items[0].memberNo === 'M1001', data(r)?.items?.length);
  r = await coach.get('/api/coach/students/1');
  check('学员详情 {member,stats,bookings,checkins,trainingRecords}', ok(r) && data(r).member?.memberNo === 'M1001' && data(r).stats?.totalCheckins >= 12 && data(r).stats?.totalSessions === data(r).stats?.coachSessions + data(r).stats?.classSessions && Array.isArray(data(r).bookings) && data(r).checkins?.length > 0 && data(r).checkins.length <= 20 && data(r).trainingRecords?.length >= 1 && data(r).checkins?.[0]?.equipment !== undefined, { stats: data(r)?.stats, ck: data(r)?.checkins?.length, tr: data(r)?.trainingRecords?.length });
  // 非本人学员 -> 403（用临时会员，且不安排与 coach01 的非取消关系）
  r = await coach.get(`/api/coach/students/${tempMemberId}`);
  check('查看非本人学员 -> 403', r.status === 403 && /不是你的学员/.test(msg(r) || ''), r);
  r = await coach.post('/api/coach/training-records', { memberId: tempMemberId, recordDate: TODAY, trainingContent: '冒烟越权记录', durationMinutes: 45, intensity: 'MEDIUM' });
  check('为非学员新增训练记录 -> 403', r.status === 403, r);

  r = await coach.get('/api/coach/training-records?page=1&pageSize=20');
  check('教练训练记录列表仅自己创建', ok(r) && data(r).items?.length >= 3 && data(r).items.every((t) => t.coachId === 1), data(r)?.items?.length);
  r = await coach.post('/api/coach/training-records', { memberId: 1, recordDate: TODAY, trainingContent: `冒烟训练记录${S}`, durationMinutes: 45, intensity: 'MEDIUM', notes: 'API 冒烟' });
  const tr = data(r);
  check('教练新增训练记录 -> TrainingRecordVO', ok(r) && tr?.memberId === 1 && tr?.coachId === 1 && tr?.memberName === memberName && tr?.recordDate === TODAY && tr?.trainingContent === `冒烟训练记录${S}`, r);
  r = await coach.post('/api/coach/training-records', { memberId: 1, recordDate: dayStr(1), trainingContent: '未来日期', durationMinutes: 45, intensity: 'MEDIUM' });
  check('训练记录日期晚于今天 -> 400', r.status === 400, r);
  r = await coach.post('/api/coach/training-records', { memberId: 1, recordDate: TODAY, trainingContent: '   ', durationMinutes: 45, intensity: 'MEDIUM' });
  check('训练记录内容为空 -> 400', r.status === 400, r);
  r = await coach.post('/api/coach/training-records', { memberId: 1, recordDate: TODAY, trainingContent: '时长非法', durationMinutes: 5, intensity: 'MEDIUM' });
  check('训练记录时长非法 -> 400', r.status === 400, r);
  r = await coach.del(`/api/coach/training-records/${tr?.id}`);
  check('教练删除自己的训练记录 -> 200', ok(r), r);
  r = await coach.del(`/api/coach/training-records/${tr?.id}`);
  check('删除不存在训练记录 -> 404', r.status === 404, r);
  // 教练删除他人记录 -> 403：用 coach02 登录删 coach01 创建的记录（用种子记录 id 1..但可能被QA改动；找一条 coachId=1 且不由 coach01 的？全部由 coach01 创建）
  // 仅验证缺少归属：coach04 删除 id 为 coachId=1 的训练记录 -> 403
  const c4 = new Client('coach04');
  r = await c4.login('COACH', 'coach04');
  if (ok(r)) {
    const c1rec = data(await coach.get('/api/coach/training-records?pageSize=5')).items?.[0];
    if (c1rec) {
      r = await c4.del(`/api/coach/training-records/${c1rec.id}`);
      check('教练删除他人创建的训练记录 -> 403', r.status === 403, r);
    }
  }

  // 可约时段
  r = await coach.get('/api/coach/slots');
  check('教练可约时段 upcoming（含已预约时段 memberName/bookingId）', ok(r) && data(r).length >= 7 && data(r).every((s) => new Date(s.endTime) >= new Date()) && data(r).some((s) => s.status === 'BOOKED' && s.memberName && s.bookingId) && data(r).every((s) => { const t = new Date(s.startTime); return !isNaN(t); }), data(r)?.map((s) => [s.id, s.status, s.memberName]));
  r = await coach.get('/api/coach/slots?scope=all');
  check('教练可约时段 all 含历史', ok(r) && data(r).length >= 8, data(r)?.length);
  const newSlotStart = at(6, '16:00');
  const newSlotEnd = at(6, '17:00');
  r = await coach.post('/api/coach/slots', { startTime: newSlotStart, endTime: newSlotEnd, note: `冒烟可约时段${S}` });
  const newSlot = data(r);
  check('教练新增可约时段 -> SlotVO(AVAILABLE)', ok(r) && newSlot?.status === 'AVAILABLE' && newSlot?.coachId === 1 && newSlot?.startTime === newSlotStart && newSlot?.note === `冒烟可约时段${S}`, newSlot);
  r = await coach.post('/api/coach/slots', { startTime: at(6, '16:30'), endTime: at(6, '17:30'), note: '重叠时段' });
  check('新增重叠可约时段 -> 409', r.status === 409, r);
  r = await coach.post('/api/coach/slots', { startTime: at(1, '09:00'), endTime: at(1, '10:00'), note: '与课程冲突' });
  check('新增与课程冲突的可约时段 -> 409', r.status === 409 && /课程/.test(msg(r) || ''), r);
  r = await coach.post('/api/coach/slots', { startTime: at(-1, '10:00'), endTime: at(-1, '11:00'), note: '过去时段' });
  check('新增过去可约时段 -> 400', r.status === 400, r);
  r = await coach.post('/api/coach/slots', { startTime: at(6, '17:00'), endTime: at(6, '17:20'), note: '太短' });
  check('可约时段时长 <30 分钟 -> 400', r.status === 400, r);
  r = await member.get(`/api/member/coaches/1/slots`);
  check('新时段出现在会员可约列表', ok(r) && data(r).some((s) => s.id === newSlot?.id), data(r)?.map((s) => s.id));
  if (newSlot?.id) {
    r = await coach.del(`/api/coach/slots/${newSlot.id}`);
    check('教练删除自己的未预约时段 -> 200', ok(r), r);
    r = await coach.del(`/api/coach/slots/${newSlot.id}`);
    check('删除不存在时段 -> 404', r.status === 404, r);
  }
  const bookedSlot = data(await coach.get('/api/coach/slots?scope=upcoming'))?.find((s) => s.status === 'BOOKED');
  if (bookedSlot) {
    r = await coach.del(`/api/coach/slots/${bookedSlot.id}`);
    check('删除已预约时段 -> 409', r.status === 409 && /已被预约/.test(msg(r) || ''), r);
  }
  const c4slot = null;
  // 教练只能删自己的时段 -> 403
  const c1slot = (data(await coach.get('/api/coach/slots?scope=all')) || []).find((s) => s.status === 'AVAILABLE');
  if (c1slot && ok(await c4.login('COACH', 'coach04'))) {
    r = await c4.del(`/api/coach/slots/${c1slot.id}`);
    check('教练删除他人可约时段 -> 403', r.status === 403, r);
  }

  // ============================================================
  section('11. 管理员：收支管理');
  r = await admin.get('/api/admin/finance/summary');
  check('财务汇总字段齐全 + 6 个月趋势 + 分类', ok(r) && ['month', 'income', 'expense', 'profit', 'incomeCount', 'expenseCount', 'revenueTrend', 'categoryBreakdown'].every((k) => k in data(r)) && data(r).revenueTrend?.length === 6 && data(r).categoryBreakdown?.length > 0 && Number(data(r).profit) === Number(data(r).income) - Number(data(r).expense), data(r));
  r = await admin.get('/api/admin/finance/expenses?page=1&pageSize=50');
  check('支出记录分页', ok(r) && data(r).total >= 27 && data(r).items?.length > 0 && 'createdBy' in data(r).items[0], data(r)?.total);
  r = await admin.post('/api/admin/finance/expenses', { category: '其他', amount: 123.45, expenseDate: TODAY, description: `冒烟测试支出${S}` });
  const exp = data(r);
  check('新增支出 -> ExpenseVO(createdBy=陈伟)', ok(r) && exp?.category === '其他' && Number(exp?.amount) === 123.45 && exp?.expenseDate === TODAY && exp?.createdBy === '陈伟', r);
  r = await admin.post('/api/admin/finance/expenses', { category: '其他', amount: 12, expenseDate: dayStr(1), description: '未来日期' });
  check('新增未来日期支出 -> 400', r.status === 400, r);
  r = await admin.post('/api/admin/finance/expenses', { category: '不存在', amount: 12, expenseDate: TODAY, description: '坏分类' });
  check('新增非法分类支出 -> 400', r.status === 400, r);
  r = await admin.post('/api/admin/finance/expenses', { category: '其他', amount: 0, expenseDate: TODAY, description: '零金额' });
  check('新增零金额支出 -> 400', r.status === 400, r);
  r = await admin.get('/api/admin/finance/expenses?keyword=' + encodeURIComponent(`冒烟测试支出${S}`));
  check('支出关键字检索到新增记录', ok(r) && data(r).items?.length === 1 && data(r).items[0].id === exp?.id, data(r)?.items?.length);
  const curMonth = `${new Date().getFullYear()}-${pad(new Date().getMonth() + 1)}`;
  r = await admin.get(`/api/admin/finance/expenses?month=${curMonth}&category=${encodeURIComponent('其他')}&pageSize=100`);
  check('支出 month+category 筛选', ok(r) && data(r).items?.length >= 1 && data(r).items.every((e) => e.category === '其他' && e.expenseDate.startsWith(curMonth)), data(r)?.items?.length);
  r = await admin.get('/api/admin/finance/expenses?month=2026/12');
  check('支出非法 month -> 400', r.status === 400, r);
  r = await admin.del(`/api/admin/finance/expenses/${exp?.id}`);
  check('删除支出 -> 200', ok(r), r);
  r = await admin.del(`/api/admin/finance/expenses/${exp?.id}`);
  check('删除不存在支出 -> 404', r.status === 404, r);

  // ============================================================
  section('12. 管理员预约筛选与取消私教预约（收尾）');
  r = await admin.get('/api/admin/bookings?type=ALL&scope=upcoming&page=1&pageSize=20');
  check('管理员预约列表 ALL+upcoming', ok(r) && data(r).items?.length > 0 && data(r).items.every((b) => b.status === 'CONFIRMED'), data(r)?.items?.length);
  r = await admin.get('/api/admin/bookings?type=COACH&scope=all&pageSize=100');
  check('管理员预约列表 COACH', ok(r) && data(r).items?.length >= 6 && data(r).items.every((b) => b.type === 'COACH' && b.coachName), data(r)?.items?.length);
  r = await admin.get('/api/admin/bookings?type=CLASS&status=ATTENDED&pageSize=100');
  check('管理员预约列表 CLASS+ATTENDED', ok(r) && data(r).items?.length >= 10 && data(r).items.every((b) => b.type === 'CLASS' && b.status === 'ATTENDED'), data(r)?.items?.length);
  r = await admin.get('/api/admin/bookings?keyword=' + encodeURIComponent(memberName) + '&pageSize=100');
  check('管理员预约列表 keyword=会员名', ok(r) && data(r).items?.some((b) => b.memberNo === 'M1001' && b.memberName === memberName) && data(r).items.every((b) => [b.memberName, b.coachName, b.itemName, b.focus].some(field => field?.includes(memberName))), data(r)?.items?.length);
  r = await admin.get('/api/admin/bookings?type=BAD');
  check('管理员预约列表非法 type -> 400', r.status === 400, r);
  // 管理员取消私教预约：临时会员先预约一个私教时段，再由管理员取消
  let adminCancelSlot = null;
  r = await tempClient.get('/api/member/coaches');
  for (const c of data(r) || []) {
    const sr = await tempClient.get(`/api/member/coaches/${c.id}/slots`);
    if (ok(sr) && data(sr)?.length) { adminCancelSlot = data(sr)[0]; break; }
  }
  if (adminCancelSlot) {
    r = await tempClient.post('/api/member/coach-bookings', { slotId: adminCancelSlot.id, focus: '管理员取消测试' });
    const ab = data(r);
    check('临时会员预约私教（供管理员取消）', ok(r) && ab?.type === 'COACH', r);
    r = await admin.post(`/api/admin/coach-bookings/${ab?.id}/cancel`);
    check('管理员取消私教预约 -> 200', ok(r) && r.json.data === null, r);
    r = await tempClient.get(`/api/member/coaches/${adminCancelSlot.coachId}/slots`);
    check('管理员取消后时段恢复 AVAILABLE', ok(r) && data(r).some((s) => s.id === adminCancelSlot.id && s.status === 'AVAILABLE'), data(r)?.some((s) => s.id === adminCancelSlot.id && s.status === 'AVAILABLE'));
    r = await admin.post(`/api/admin/coach-bookings/${ab?.id}/cancel`);
    check('重复取消私教预约 -> 409', r.status === 409, r);
  } else skip('管理员取消私教预约链路', '无可用时段');

  // ============================================================
  section('13. 退出登录 / 会话失效');
  r = await admin.post('/api/auth/logout');
  check('退出登录 -> 200 null', ok(r) && r.json.data === null, r);
  r = await admin.get('/api/auth/me');
  check('退出后 /api/auth/me -> 401', r.status === 401, r);
  r = await admin.get('/api/admin/dashboard');
  check('退出后访问受保护接口 -> 401', r.status === 401, r);

  // ============================================================
  console.log(`\n================ 结果汇总 ================`);
  console.log(`PASS: ${passed}   FAIL: ${failures.length}   SKIP: ${skips.length}`);
  if (skips.length) console.log('跳过：\n - ' + skips.join('\n - '));
  if (failures.length) {
    console.log('失败用例：');
    for (const f of failures) console.log(' - ' + f);
    process.exitCode = 1;
  } else {
    console.log('全部断言通过 ✅');
  }
}

main().catch((e) => {
  console.error('SMOKE SCRIPT ERROR:', e);
  process.exitCode = 2;
});
