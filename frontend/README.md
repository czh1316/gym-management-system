# 健身房管理系统 · 前端

在原源码 `frontend/` 基础上完善的前端：Vite + Vue 3 + Vue Router + Element Plus + ECharts，包含管理员、会员、教练三端共 24 个业务页面及会员注册、登录页。

界面保持原源码的朴素后台风格：白底内容区、深蓝灰侧栏 `#304156`、菜单选中 `#ffd04b`、Element Plus 默认蓝色主按钮、基础 `el-table` / `el-form` / `el-dialog` / `el-card`；不使用图片、品牌插画、图标库、渐变或大卡片。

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
├── components/            # PageHeader / StatCard / StatusBadge / EChart / EmptyState
├── layouts/AppLayout.vue  # 220px 侧栏 + 白底主区；≤768px 顶部换行导航
├── router/index.js        # 路由与角色守卫
├── stores/auth.js         # 登录态
├── styles/index.css       # 基础布局类，保持 Element Plus 默认外观
├── utils/                 # 枚举、日期、金额与格式化
└── views/
    ├── Login.vue / Register.vue / NotFound.vue
    ├── admin/             # 运营总览、数据洞察、会员、教练、会员卡、缴费、收支、健身项目、预约、场地、器械、打卡
    ├── member/            # 首页、会员卡、课程预约、私教预约、我的预约、健身打卡、个人资料
    └── coach/             # 工作台、预约排期、我的学员、训练记录、可约时间
```

## 注册与登录

- 会员在登录页点击“立即注册”，自行填写账号、姓名、性别、手机号和密码，注册成功后自动登录。
- 管理员、教练账号由后台创建；种子数据中的初始账号可查看 `gym_management_system.sql`。
