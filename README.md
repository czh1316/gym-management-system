# 健身房管理系统

前后端分离的健身房俱乐部管理系统，支持管理员、教练、会员三种角色。

## 功能概览

- **管理员端**：运营总览、数据洞察、会员与教练管理、会员卡与套餐、缴费与退款、收支管理、健身项目、预约、场地、器械、打卡记录。
- **教练端**：工作台、预约排期、我的学员、训练记录、可约时间。
- **会员端**：自助注册与登录、首页、会员卡（模拟支付）、课程预约、私教预约、我的预约、健身打卡、个人资料。

## 技术栈

| 模块 | 技术 |
| --- | --- |
| 前端 | Vue 3、Vite 8、Vue Router 5、Element Plus 2、ECharts 6、Axios、dayjs |
| 后端 | Java 17、Spring Boot 4.2.0、MyBatis 4.1.0、MySQL 8、HttpSession、PBKDF2 |
| 数据库 | MySQL 8.0，16 张表 |

## 目录结构

```text
.
├── frontend/                    # Vue 3 前端
├── gym-management-system/       # Spring Boot 后端（Maven）
├── gym_management_system.sql    # 建库、建表、演示数据
├── scripts/                     # 数据库初始化、启动/停止及验收脚本
└── README.md
```

## 快速开始

环境要求：JDK 17+、Maven 3.9+、Node.js 20+、MySQL 8.0+。

1. 在 `gym-management-system/src/main/resources/application.yml` 配置 MySQL 连接（默认 `root` / `123456`，数据库 `gym_management_system`）。
2. 初始化数据库（会重建 `gym_management_system`，仅用于本地/演示）：

   ```powershell
   ./scripts/init-db.ps1
   ```

   也可以手动导入：`mysql -u root -p --default-character-set=utf8mb4 < gym_management_system.sql`。
3. 启动前后端（PowerShell）：

   ```powershell
   ./scripts/start-all.ps1
   ```

   前端：<http://localhost:5173>；后端：<http://localhost:8081>。启动脚本会以 8081 端口运行后端，并让 Vite 代理到同一端口；停止服务执行 `./scripts/stop-all.ps1`。

也可以手动运行：后端在 `gym-management-system/` 执行 `mvn spring-boot:run`（默认端口 3300）；前端在 `frontend/` 执行 `npm install`、`npm run dev`，Vite 默认代理到 3300。

## 登录与注册

- **会员**：在登录页点击“立即注册”，自行填写账号、姓名、性别、手机号和密码；注册成功后自动登录。登录时可使用自定义账号、会员号或手机号。
- **管理员 / 教练**：在登录页切换到对应角色，使用后台创建的账号和密码登录。
- 登录页不再自动填充固定演示账号；种子数据内置初始管理员 `admin`（初始化密码 `123456`）以及演示教练、会员和业务数据，正式部署后请修改默认密码。

## 说明

- 支付为模拟支付，不接入真实支付渠道。
- 密码使用 PBKDF2-HMAC-SHA256 加盐存储。
- 课程/私教/排课有服务端冲突检测；统计与演示日期基于 `CURDATE()`、`NOW()` 相对生成。
- `scripts/` 中的 `smoke-api.mjs`、`e2e-browser.mjs` 可用于本地验收；如测试改动了数据，重新执行 `./scripts/init-db.ps1` 即可恢复演示库。
