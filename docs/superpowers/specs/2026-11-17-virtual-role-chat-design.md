# 虚拟角色对话模块设计（v1.2.0）

## 背景与目标

角色卡能力目前混在「聊天工具」里：普通模型和角色卡模型共用一个模型下拉，
角色卡选择、角色卡 CRUD、重新生成/版本切换也都挂在 `ChatPanel.vue`。

这次把角色卡能力独立成「虚拟角色对话」模块：

- 顶部导航新增 `虚拟角色对话` Tab
- 角色卡相关 UI/逻辑从聊天工具迁移到新模块；聊天工具只保留普通模型
- 新模块聊天框外观、会话侧栏、登录表单与聊天工具保持一致
- 两个模块共用同一账号（同一 token / user）
- 未登录时，虚拟角色对话的角色卡模型列表为空
- 会话列表按模块隔离（用户已确认）

## 现状

| 位置 | 现状 |
|------|------|
| `components/shared/AppHeader.vue` | 首页 / 聊天工具 / 博客 三个 Tab |
| `pages/ai-agent.vue` | `AppShell` + `AvatarCard` + `ChatPanel` |
| `components/agent/ChatPanel.vue` | 普通聊天 + 角色卡聊天混在一起；约 1400 行 |
| `composables/useAgentAuth.ts` | token/user 存 `localStorage`（`agent-token` / `agent-user`） |
| `conversations` 表 | 只有 `user_id/title/created_at/updated_at`，无模块类型 |
| 角色卡后端 | `role_cards` 表、DZMM Card-Chat API、重新生成/版本切换已具备 |

角色卡相关代码集中在：

- 模型下拉里的「角色卡模型」分组（角色卡 chips + 模型列表）
- `cardModels` / `roleCards` / `selectedCardId` / `cardForm` 状态
- 新建/编辑/删除角色卡弹窗与确认弹窗
- `fetchCardModels` / `fetchRoleCards` / `saveCard` / `deleteCard`
- `send()` 里的开场白与 `card_id`
- `regenerate()` / `canRegenerateMsg()` / 版本切换
- `loadModels()` 里恢复 `dzmm:` 模型的逻辑

## 方案

### 1. 路由与导航

- 新页面：`pages/virtual-role.vue`，路径 `/virtual-role`
- 页面结构复用聊天页：
  ```vue
  <AppShell>
    <template #sidebar><AvatarCard /></template>
    <ChatPanel mode="role" />
  </AppShell>
  ```
- `AppHeader.vue` 新增 Tab：
  - 桌面端文案：`虚拟角色对话`
  - 小屏（<lg）用短文案 `虚拟角色`，避免 4 个 Tab 挤压导航
  - active 条件：`route.path.startsWith('/virtual-role')`
- 聊天工具仍为 `/ai-agent`，不改变现有链接。

### 2. ChatPanel 分模式

给 `ChatPanel` 增加只读 prop：

```ts
const props = withDefaults(defineProps<{ mode?: 'chat' | 'role' }>(), {
  mode: 'chat',
})
const isRoleMode = computed(() => props.mode === 'role')
```

页面级组件只挂载一次，模式不会在运行中切换；按页面重挂载即可。

#### chat 模式（聊天工具）

- 模型下拉只渲染普通模型（豆包 / 智谱 / DeepSeek）
- 不请求 `/api/agent/card-models` 和 `/api/agent/role-cards`
- 不渲染角色卡分组、角色卡 chips、角色卡表单/确认弹窗
- 不显示重新生成/版本切换（`canRegenerateMsg` 直接返回 false）
- 模型选择存 `agent-model-chat`，忽略旧的 `dzmm:` 选择
- 会话列表使用 `mode=chat`

#### role 模式（虚拟角色对话）

- 模型下拉只渲染角色卡模型（`dzmm:`），不渲染普通模型
- 渲染角色卡选择 chips、新建/编辑/删除、重新生成/版本切换
- 模型选择存 `agent-model-role`，角色卡选择存 `agent-card`
- 会话列表使用 `mode=role`
- 未登录：
  - `cardModels = []`、`roleCards = []`
  - 模型下拉为空/显示「登录后选择角色卡」
  - 聊天区显示登录提示，发送按钮禁用（账号侧栏仍有登录表单）
- 已登录但非 `lucas`：
  - 角色卡接口 403，模型列表同样为空；按未授权空态展示
- 已登录 `lucas`：
  - 拉取角色卡模型和角色卡列表
  - 优先恢复 `agent-model-role` 中仍可用的模型；否则选第一个可用模型
  - 优先恢复 `agent-card` 中仍存在的卡；否则选第一张

#### 共用登录态

- 两个模块继续使用同一个 `useAgentAuth`，localStorage key 不变
- 在聊天工具登录后切到虚拟角色页，重新挂载时 `restore()` 恢复 token/user
- 两个浏览器 Tab 同时打开时，`useAgentAuth` 监听 `storage` 事件同步
  token/user（同标签页路由切换靠重挂载恢复，不依赖事件）

### 3. 角色卡功能迁移清单

从聊天工具移到虚拟角色页（代码仍可放在 ChatPanel 内，但由 `isRoleMode` 控制）：

- 模型分组：角色卡 chips + 角色卡模型列表
- 角色卡新建/编辑/删除（含确认弹窗）
- 角色卡开场白首条消息
- 请求体里的 `card_id`
- 重新生成、版本切换、`versions` 拉取
- 角色卡模型实测耗时刷新

聊天工具里对应内容全部隐藏/不请求；
新模块里普通模型分组不再出现。

### 4. 会话按模块隔离

#### 数据层

`conversations` 表新增：

```sql
mode TEXT NOT NULL DEFAULT 'chat' CHECK (mode IN ('chat', 'role'))
```

- 新库建表直接包含 `mode`
- 旧库用 `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` 迁移，默认 `chat`
- 现有历史会话全部落在 `chat`；旧角色卡会话不会自动搬走

#### 函数/接口

- `create_conversation(pool, user_id, mode='chat')`
- `list_conversations(pool, user_id, mode='chat')`：按 mode 过滤；
  空列表时按该 mode 自愈一条主会话
- `is_main_conversation(pool, user_id, conversation_id, mode)`：
  主会话 = 该用户在该 mode 下 id 最小的会话
- `get_conversation` 返回 `mode`，供删除/聊天时校验
- `GET /api/conversations?mode=chat|role`（默认 chat）
- `POST /api/conversations` body `{ mode: 'chat'|'role' }`（默认 chat）
- `DELETE /api/conversations/{id}`：先取会话 mode，再判断该 mode 的主会话
- `/api/agent`：
  - 角色卡模型（`dzmm:`）要求会话 `mode=role`
  - 普通模型要求会话 `mode=chat`
  - 不匹配返回 400，防止绕过前端串线

#### 博客代理

- `server/api/conversations/index.get.ts` 透传 `mode` 查询参数
- `server/api/conversations/index.post.ts` 透传请求体 `{ mode }`

### 5. UI 状态矩阵

| 模块 | 未登录 | 已登录 lucas | 已登录非 lucas |
|------|--------|--------------|----------------|
| 聊天工具 | 普通模型可用（游客聊天） | 普通模型 + 收费模型（白名单） | 普通模型（无收费模型） |
| 虚拟角色对话 | 角色卡模型空，提示登录 | 角色卡模型 + 角色卡选择/管理 | 角色卡模型空 |

### 6. 文件改动预估

| 文件 | 改动 |
|------|------|
| `pages/virtual-role.vue` | 新增页面 |
| `components/shared/AppHeader.vue` | 新增 Tab + active |
| `components/agent/ChatPanel.vue` | `mode` prop；角色卡 UI/请求/会话按模式分流 |
| `composables/useAgentAuth.ts` | 可选：`storage` 事件跨 Tab 同步 |
| `server/api/conversations/index.get.ts` | 透传 `mode` |
| `server/api/conversations/index.post.ts` | 透传 `mode` |
| `aimyhome-agent/app/accounts.py` | `conversations.mode`、CRUD 过滤、主会话 |
| `aimyhome-agent/app/main.py` | 会话接口 mode、`/api/agent` 校验 |
| `aimyhome-agent/tests/...` | 会话 mode 测试 |
| `docs/PRD-v1.2.0.md`、`docs/README.md`、`CLAUDE.md` | 版本/索引/指引 |

## 验收标准

1. 顶部导航出现「虚拟角色对话」，点击进入 `/virtual-role`，active 状态正确。
2. 聊天工具不再出现角色卡分组、角色卡选择、角色卡表单、重新生成/版本按钮。
3. 虚拟角色页的聊天框、侧栏、消息样式与聊天工具一致。
4. 未登录打开虚拟角色页：角色卡模型列表为空，不能发送角色卡消息，侧栏可登录。
5. 在聊天工具登录后进入虚拟角色页：直接是已登录状态；反之亦然。
6. 虚拟角色页登录 lucas 后：角色卡模型、角色卡选择、新建/编辑/删除、重新生成/版本切换均可用。
7. 两个模块的会话列表互不混入；各自都有主会话，切换/新建/删除正常。
8. 旧会话仍在聊天工具；虚拟角色页首次进入自动有一条角色会话。
9. 移动端导航不溢出，两个模块布局正常。
10. `pytest`、`npm run build`、真库会话 mode 检查和本地/线上 CDP 回归通过。

## 非目标

- 不改变角色卡后端模型/DZMM 接口
- 不自动迁移旧的未标记会话到 role
- 不新增游客角色卡聊天
- 不改变角色卡重新生成的“记忆始终最新版”语义
