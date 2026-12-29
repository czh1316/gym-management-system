# 健身房管理系统 · 前端

前端使用 Vite、Vue 3、Vue Router、Element Plus 和 Element Plus Icons。管理员、会员和教练共用浅色布局，包含 26 个业务页面及注册、登录页。

页面名称统一显示在顶栏。侧栏支持折叠，窄屏下切换为抽屉。使用 `Ctrl + K` 或 `⌘ + K` 搜索功能，按方向键选择后回车跳转。报表使用 Element Plus 表格和进度条，手机上可在表格内横向滑动。

## 启动

```powershell
npm install
npm run dev      # http://localhost:5173，/api 代理到 http://localhost:3300
npm run build    # 产物输出到 dist/
npm run preview  # 预览构建产物，默认 4173
```

- 后端地址可用环境变量 `VITE_API_TARGET` 覆盖，默认 `http://localhost:3300`。
- 完整启动与功能说明见上级目录 [README.md](../README.md)。

## 目录

```
src/
├── api/http.js            # Axios 实例：统一解包 {code,message,data}、401 处理、错误提示
├── components/            # StatCard / StatusBadge / AssistantAnswer / EmptyState
├── layouts/AppLayout.vue  # 白色侧栏与顶栏，≤900px 使用抽屉导航
├── router/index.js        # 路由与角色守卫
├── stores/auth.js         # 登录态
├── styles/index.css       # Element Plus 浅色主题与公共布局
├── utils/                 # 枚举、日期、金额与格式化
└── views/
    ├── Login.vue / Register.vue / Assistant.vue / NotFound.vue
    ├── admin/             # 运营总览、数据洞察、AI 经营决策、会员、教练、会员卡、缴费、收支、健身项目、预约、场地、器械、打卡
    ├── member/            # 首页、AI 健身计划、会员卡、课程预约、私教预约、我的预约、健身打卡、个人资料
    └── coach/             # 工作台、预约排期、我的学员、训练记录、可约时间
```

## 注册与登录

- 会员在登录页点击“立即注册”，自行填写账号、姓名、性别、手机号和密码，注册成功后自动登录。
- 管理员、教练账号由后台创建；种子数据中的初始账号可查看 `gym_management_system.sql`。
