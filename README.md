# 健身房管理系统 V3

前后端分离的健身房俱乐部管理系统，支持管理员、教练、会员三种角色

课堂展示可以参考[三分钟演示流程](docs/课堂演示.md)。登录后按 `Ctrl + K` 搜索功能，点击右上角全屏按钮进入投屏模式

## 功能概览

- **管理员端**涵盖运营总览、数据洞察、会员与教练管理、会员卡与套餐、缴费与退款、收支管理、健身项目、预约、场地、器械、打卡记录和用户反馈。
- **教练端**：工作台、预约排期、我的学员、训练记录、可约时间。
- **会员端**提供自助注册与登录、首页、会员卡（模拟支付）、课程预约、私教预约、我的预约、健身打卡、个人资料和意见反馈。

## 意见反馈

会员在「意见反馈」中选择场地器械、课程安排、服务体验或其他建议，提交后可在「我的反馈」查看自己的记录和回复。管理员在「用户反馈」中按类型及回复状态筛选，或搜索会员号、姓名和反馈正文。点击「查看详情」可阅读完整内容并回复一次。反馈和回复各限 1000 字。

## V3 智能助手

- 管理员在「数据洞察」选近 7、30 或 90 天，点击「AI 分析本期」。也可以从「运营总览」或侧栏进入「AI 经营决策」。助手会比较本期与前一等长周期，并提供建议与复盘指标。点击待收款或 7 天内到期卡，可打开已筛选的业务列表。助手没有改账、发卡、排课或通知会员的权限。
- 会员打开「AI 健身计划」时自动读取个人资料中的身高和体重，可以手动调整或重新读取。训练页的改动不会写回个人资料。再次打开对话时会恢复该对话的训练目标、经验、每周天数和单次时长。点击「生成一周训练计划」后可以继续追问。训练建议仅供参考。
- 会员和管理员都可以在「本地记录」中打开、继续或删除对话。刷新后恢复当前对话，「新对话」保留原有记录。管理员的记录按 7、30、90 天分析周期分开。每次请求带上当前对话最近 4 轮完整问答，单次提问最多 800 字符。中断的回答不会进入后续上下文。
- 记录按角色和账号 ID 保存在当前站点的浏览器 localStorage 中，退出登录后仍保留，换浏览器或设备不会同步。记录未加密，共用设备上请在退出前删除敏感对话。清除站点数据会移除本地记录。

### 后端配置

后端读取环境变量 `SILICONFLOW_API_KEY`，也支持在当前用户主目录的 `.gym-v3/siliconflow.properties` 中设置 `gym.ai.local-key`，环境变量优先。文件仅应允许该用户读取。修改后重启后端。不要把密钥写入前端、版本库或启动命令参数。默认模型是 `deepseek-ai/DeepSeek-V4-Flash`，可通过 `SILICONFLOW_MODEL` 指定兼容模型。没有密钥时普通业务和经营报表仍可用，发起对话返回 503。已有 V2 数据库无需重新初始化。

发送消息时，后端向硅基流动提交本次问题、近期问答和角色对应的上下文。管理员上下文仅含统计区间、收支、会员数量、到店、预约、待收款和到期卡等汇总数据。会员上下文仅含页面列出的六项训练资料。应用不会把聊天记录写入 MySQL 或 Redis。请勿在消息中输入身份信息、联系方式或病历。正式使用前请更换演示账号密码，配置访问范围和模型用量预算。

前端通过带登录会话的 POST 请求读取 SSE。管理员接口是 `/api/admin/ai/chat`，会员接口是 `/api/member/ai/chat`。管理员每次对话重新查询报表，先发送 `report` 事件更新页面。两端通过 `delta` 传输正文，以 `done` 或 `error` 结束。反向代理需关闭响应缓冲，读取超时应超过 100 秒。单个服务实例允许同时生成 8 个回答，每个账号同时只能生成 1 个。

### 验收

在项目根目录执行 `npm ci`，启动前后端后执行 `node scripts/test-assistant.mjs`。脚本使用本机 Chrome 和演示账号，校验角色权限、数据口径、页面入口、对话和移动端布局，默认模拟模型响应。设置 `CHROME_PATH` 可指定浏览器路径。添加 `--live` 会把演示库的经营汇总及虚拟训练资料发往硅基流动，并消耗模型额度。请在演示环境运行。

## 技术栈

| 模块 | 技术 |
| --- | --- |
| 前端 | Vue 3、Vite 8、Vue Router 5、Element Plus 2、Element Plus Icons、Axios、dayjs、Chart.js 4 |
| 后端 | Java 17、Spring Boot 4.2.0、MyBatis 4.1.0、MySQL 8、Lombok、HttpSession、PBKDF2、可选 Redis（Jedis） |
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
2. 根据数据库现状选择一种方式。

   **升级已有 V3 数据库**时，先在 MySQL 客户端选中项目数据库，执行 [001_member_feedback.sql](scripts/migrations/001_member_feedback.sql)。脚本只创建缺少的反馈表，可重复执行，不写入示例数据。也可以在项目根目录使用 PowerShell 执行以下命令，按本机配置调整端口。

   ```powershell
   mysql -u root -p -P 3306 --default-character-set=utf8mb4 gym_management_system --execute="source scripts/migrations/001_member_feedback.sql"
   ```

   **全新演示库**可以用以下命令初始化，包含 5 条反馈样例。此命令会删除并重建 `gym_management_system`，需要保留数据时请跳过。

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

- 初始化时，MySQL 为 12 名演示会员和 6 名演示教练随机生成姓名、手机号和拼音邮箱，同时生成会员的紧急联系人。本人和联系人共用去重后的号码池。号码仅供演示，请勿拨打或发送短信。
- 日常启动不会重新生成资料。演示时可用固定的会员号 `M1001` 或教练账号 `coach01`，手机号登录请以当前会员资料为准。重新执行初始化脚本会重建整个数据库，保留业务数据时请勿执行。
- **会员**：在登录页点击“立即注册”，自行填写账号、姓名、性别、手机号和密码；注册成功后自动登录。登录时可使用自定义账号、会员号或手机号。
- **管理员 / 教练**：普通登录页默认显示会员表单，点击“管理员入口”或“教练入口”即可切换。切换身份会清空账号和密码。
- 登录页不再自动填充固定演示账号；种子数据内置初始管理员 `admin`（初始化密码 `123456`）以及演示教练、会员和业务数据，正式部署后请修改默认密码。

## 会员个人资料

会员在「个人资料」中修改手机号时，须填写以 `13` 至 `19` 开头的 11 位数字。可以保留本人原号码，使用其他会员已占用的号码会提示“手机号已被使用”。

页面和 `PUT /api/member/profile` 接口都会校验手机号。以用例 27-2 为例，提交 `12345` 时，页面提示“手机号格式不正确”。直接调用接口会收到 HTTP 400 和相同提示，手机号、姓名、年龄、身高、体重等资料均保持原值。

## 注解开发与统计报表

- 实体、视图对象、通用响应和分页对象使用 Lombok `@Data`。控制器和服务使用 `@RequiredArgsConstructor` 注入依赖。Maven 已配置注解处理器，本次构建使用 JDK 21，编译目标为 Java 17。
- MyBatis 的简单查询和更新直接标在 Mapper 方法上，动态条件、复杂联表、结果映射保留在 XML。旧版本切换后若提示 AuthMapper 重复映射，请清理旧的 target 构建产物再打包。
- 运营总览展示最近 7 日出勤、各场次有效预约和累计销售。数据洞察按 7、30、90 天统计，含今天。每日打卡与出勤率组合图、热门器械散点图随周期更新。散点横轴为使用次数，纵轴为关联打卡的总时长。月度收支与利润、会员增长两张组合图固定展示近 6 个月。课程按开课时间，器械按打卡时间，卡种销售按发卡时间且排除已退款卡。
- 区间出勤率按到店会员去重人数除以当前活跃会员数计算。每日出勤率使用同一分母。器械时长表示关联打卡时长之和，同一次打卡涉及多件器械时，每件都会计入该次打卡的全部时长。

### 可选 Redis 缓存

默认关闭，未启用时只使用 MySQL。若已有 Redis，在启动后端的同一 PowerShell 会话中设置环境变量。若原后端正在运行，需先停止后端再重新启动。

```powershell
$env:GYM_REDIS_ENABLED = 'true'
$env:GYM_REDIS_HOST = '127.0.0.1'
$env:GYM_REDIS_PORT = '6379'
$env:GYM_REDIS_PREFIX = 'gym-demo'
```

如需密码，使用 `GYM_REDIS_PASSWORD` 传入。不同数据库或环境共用 Redis 时，分别指定不同的 `GYM_REDIS_PREFIX`，默认前缀为 `gym`。关闭时将 `GYM_REDIS_ENABLED` 设为 `false` 并重启后端。

Jedis 只缓存管理员数据洞察的汇总结果，按日期和天数区分，保留 30 秒。成功的业务写请求会切换缓存版本。页面“刷新”通过 `refresh=true` 重新查询并回填缓存。Redis 读写异常时返回 MySQL 查询结果，版本更新失败时旧值最多保留至原过期时间。登录会话、个人资料、预约明细和支付明细均不写入该缓存。

参见[非功能需求检查与建议](docs/非功能需求检查与建议.md)。

## 界面资源

- 三端共用浅色导航和顶栏。账户菜单位于右上角，按 `Ctrl + K` 或 `⌘ + K` 可搜索功能。
- 页面使用 Element Plus 和 `@element-plus/icons-vue`。统计报表使用表格和进度条，手机上可以横向滑动宽表格。
- 侧栏折叠和搜索快捷键的交互逻辑改编自 [TailAdmin Vue](https://github.com/TailAdmin/vue-tailwind-admin-dashboard/tree/a1a5d44d5bf2ff2f3a97b93a44d28882e29547ce)。[MIT 许可](frontend/public/licenses/tailadmin.txt)

## 说明

- 支付为模拟支付，不接入真实支付渠道。
- 密码使用 PBKDF2-HMAC-SHA256 加盐存储。
- 课程/私教/排课有服务端冲突检测；统计与演示日期基于 `CURDATE()`、`NOW()` 相对生成。
- `scripts/` 中的 `smoke-api.mjs`、`e2e-browser.mjs` 可用于本地验收；如测试改动了数据，重新执行 `./scripts/init-db.ps1` 即可恢复演示库。
- `gym-management-system/scripts/` 下的 `api-smoke.mjs` 和 `concurrency-check.mjs` 会写入测试数据，请使用独立测试库。默认连接 `http://localhost:8081`，可通过首个命令行参数或环境变量 `API_BASE` 指定本机 HTTP 或 HTTPS 根地址。仅允许 `localhost`、`127.0.0.1` 和 `[::1]`，可指定端口，禁止跟随重定向。
