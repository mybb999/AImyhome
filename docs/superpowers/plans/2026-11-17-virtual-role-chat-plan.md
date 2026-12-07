# 虚拟角色对话模块实施计划（v1.2.0）

> 设计见 `docs/superpowers/specs/2026-11-17-virtual-role-chat-design.md`
> 产品版本说明见 `docs/PRD-v1.2.0.md`

## 执行状态（2026-11-17）

- [x] Task 0 文档与版本
- [x] Task 1 Agent 会话模式（真库脚本 + API 模式校验通过）
- [x] Task 2 博客会话代理
- [x] Task 3 ChatPanel 分模式
- [x] Task 4 新页面与导航
- [x] Task 5 登录共享 与未登录空态
- [x] Task 6 本地验证（pytest / build / 真库 / CDP）
- [x] Task 7 线上部署与线上一轮回归（Agent `bae9b7f` + 博客 `3965a7a`）
- [x] Task 8 旧角色卡会话数据补齐（2026-11-18）

## Task 0：文档与版本（本次）

- [x] 新增 v1.2.0 PRD / 版本更新说明
- [x] 新增虚拟角色对话设计文档
- [x] 新增本实施计划
- [x] 更新 `docs/README.md` 索引、`CLAUDE.md` 的 PRD 路径

## Task 1：Agent 会话模式（后端）

- [ ] `conversations` 表加 `mode TEXT NOT NULL DEFAULT 'chat'`
      （`CHECK (mode IN ('chat','role'))`）；`ensure_tables` 兼容旧库 ALTER
- [ ] `create_conversation(..., mode='chat')`
- [ ] `list_conversations(..., mode='chat')` 按 mode 过滤；
      空列表按 mode 自愈主会话
- [ ] `is_main_conversation(..., mode)` 改为「该 mode 下 id 最小」
- [ ] `get_conversation` 返回 mode
- [ ] `GET /api/conversations?mode=`、`POST /api/conversations {mode}`
- [ ] 删除会话按会话自身 mode 判断主会话
- [ ] `/api/agent` 校验模型类型与会话 mode 一致（dzmm→role，普通→chat）
- [ ] 测试：现有账号测试通过；新增 mode 过滤/主会话/归属测试；
      真库脚本验证 chat/role 各自主会话、不能互删、模式不匹配拒绝
- 验收：curl/真库脚本能分别列出 chat/role，老会话默认 chat；
  跨模式请求被拒绝

## Task 2：博客会话代理

- [ ] `server/api/conversations/index.get.ts` 透传 `mode` 查询参数
- [ ] `server/api/conversations/index.post.ts` 透传 `{ mode }` body
- 验收：`/api/conversations?mode=chat|role` 返回各自列表；
  POST 创建对应 mode

## Task 3：ChatPanel 分模式

- [ ] 增加 `mode: 'chat' | 'role'` prop（默认 chat）与 `isRoleMode`
- [ ] 模型下拉拆成两套渲染：
      chat 只普通模型；role 只角色卡 chips + 角色卡模型
- [ ] 角色卡状态/请求只在 role 模式启用：
      `cardModels` / `roleCards` / `fetchCardModels` / `fetchRoleCards`
- [ ] 角色卡表单、删除确认、开场白、`card_id`、重新生成/版本只在 role 模式
- [ ] 模型 localStorage 拆 key：`agent-model-chat` / `agent-model-role`；
      角色卡仍用 `agent-card`
- [ ] 会话列表/新会话带 `mode`（chat/role）
- [ ] 未登录 role 模式：模型空态、发送禁用、侧栏登录可用
- [ ] 登录/退出后按模式刷新：chat 刷新普通模型；role 刷新角色卡模型/卡
- 验收：聊天工具无任何角色卡入口；虚拟角色页登录后角色卡全功能可用

## Task 4：新页面与导航

- [ ] 新增 `pages/virtual-role.vue`：
      `AppShell + AvatarCard + <ChatPanel mode="role" />`
- [ ] `AppHeader.vue` 增加「虚拟角色对话」Tab（小屏短文案「虚拟角色」）
- [ ] active 样式、移动端不换行/不溢出
- 验收：导航可进入，active 正确，390px 视口无横向溢出

## Task 5：登录共享

- [ ] 两页复用 `useAgentAuth`，确认 localStorage token/user 直接互通
- [ ] 可选：`storage` 事件同步跨 Tab 登录/退出
- 验收：A 页登录 → B 页进入即已登录；退出同理；未登录 role 模型为空

## Task 6：验证与回归

- [ ] `uv run pytest` 全量通过
- [ ] 真库脚本验证 conversations.mode
- [ ] `NITRO_PRESET=node-server npm run build`
- [ ] 本地 Agent + 博客 + CDP：
      导航/Tab、聊天工具无角色卡、role 未登录空态、
      lucas 登录后角色卡 CRUD/对话/重生成/版本、会话列表隔离
- [ ] 线上部署后同套 CDP 回归（含移动端 390×844）
- 验收：证据留档到 `devlog/2026-11-17.md`

## Task 7：文档收尾与部署

- [ ] 更新 `docs/ARCHITECTURE.md`（新页面、ChatPanel mode、conversations.mode）
- [ ] 更新 `devlog/2026-11-17.md`
- [ ] 提交博客仓 + Agent 仓
- [ ] 部署 Agent（cron/手动）与博客（`deploy-blog.sh`）
- [ ] 线上回归

## Task 8：旧角色卡会话数据补齐（2026-11-18）

- [x] 线上库识别旧角色卡会话：24（你来了吗，4 条消息）、
      26（艾老师来了呢，11 条消息 + 2 个生成版本）
- [x] `UPDATE conversations SET mode='role' WHERE id IN (24,26)`
- [x] 删除自动建的空 role 主会话 34（0 消息、0 版本）及其 checkpointer thread
- [x] 验证：chat 列表只剩 `[4]`；role 列表 `[24(主),26]`；
      线上 API 返回正确；CDP 打开 24/26 历史消息均正常，无 console 报错

## 风险与规避

| 风险 | 规避 |
|------|------|
| ChatPanel 1400 行，分模式回归面大 | 先加 mode 分支，逐块验证；不重写聊天核心 |
| 旧角色卡会话没有 mode | 默认 chat；已人工识别并迁移 24/26，其余留在聊天工具 |
| 两个模块主会话冲突 | 主会话按 mode 分别计算；真库脚本覆盖 |
| 移动端第 4 个 Tab 挤压 | 小屏短文案 + 检查 390px |
| 登录态不同步 | 复用 localStorage；可选 storage 事件 |
