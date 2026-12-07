# 虚拟角色对话：全年龄 / 成人向双模块设计（v1.3.0）

> 前置版本：`docs/superpowers/specs/2026-11-17-virtual-role-chat-design.md`
> 目标版本：v1.3.0

## 1. 背景与目标

v1.2.0 已把角色卡能力从聊天工具迁到 `/virtual-role`，但只有一个模型池：
DZMM 角色卡模型，且仅 `lucas` 可用。

本次把虚拟角色对话拆成两个模块：

- **全年龄向**：所有登录用户可用，接通用大模型（GLM-5.3 Flash / 豆包），
  `DeepSeek` 仅 `lucas` 可用。
- **成人向**：仅 `lucas` 可见可用，继续走 DZMM Card-Chat API。

两个模块各自有模型、角色卡、会话列表和主会话，互不混入。
角色卡支持「简洁 / 沉浸 / 自定义」三种回复风格。

## 2. 已确认的产品决策

| 决策 | 结论 |
|------|------|
| 模块形态 | `/virtual-role` 页内切换「全年龄 / 成人向」 |
| 会话隔离 | 按 audience 隔离，各有独立主会话 |
| 全年龄受众 | 所有登录用户 |
| 全年龄限额 | 非 `lucas` 50 条/天；`lucas` 不限 |
| 成人向受众 | 仅 `lucas` |
| 成人向限额 | `lucas` 不限；DZMM 自己计费 |
| 全年龄模型 | GLM-5.3 Flash（默认）、豆包；DeepSeek 仅 `lucas` |
| 成人向模型 | DZMM 全部模型 |
| 角色卡 | 按 audience 分开；全年龄卡所有登录用户可建/用；成人卡仅 `lucas` |
| 回复风格 | 简洁 / 沉浸 / 自定义；仅全年龄通用模型生效 |
| 旧角色卡 | 现有「艾琳」迁移为 `adult` |
| 旧角色会话 | 现有 24、26 迁移为 `adult`；24 为成人向主会话 |

## 3. 模型与路由

### 3.1 模型清单

| audience | 前端 id | 后端模型 | 可见账号 | 备注 |
|----------|---------|----------|----------|------|
| general | `rp:glm53` | `glm-5.3-flash` | 所有登录用户 | 默认；`reasoning_effort: "low"` |
| general | `rp:doubao` | `doubao-seed-2-1-lite-260915` | 所有登录用户 | 免费兜底、低延迟 |
| general | `rp:deepseek-flash` | `deepseek-flash` | 仅 `lucas` | 中文拟人，收费 |
| adult | `dzmm:<id>` | DZMM | 仅 `lucas` | 沿用现有 Card-Chat API |

### 3.2 GLM-5.3 Flash 参数

实测结论：

- `glm-5.3-flash` 可用，但**始终思考**，`thinking.type=disabled` 会返回
  `1210 该模型始终思考，不支持关闭思考`。
- 默认 `max` 思考首字约 10 秒；`reasoning_effort: "low"` 首字约 2.2 秒、
  总耗时约 2.7 秒，适合聊天。
- 代码固定 `reasoning_effort: "low"`，`max_tokens` 至少 4096。

### 3.3 通用角色卡路径

`rp:*` 不经过 LangGraph 图，也不接工具，和 DZMM 路径一样是纯聊天：

1. 从 checkpointer 读历史（`thread_id = conversation_id`）。
2. 用角色卡字段 + 风格提示词拼 system prompt。
3. 历史 + 本轮用户消息组成 chat messages。
4. 调 `get_llm()` 流式生成。
5. 用现有 `write_card_turn` 写回记忆。
6. 重新生成、版本存档沿用现有逻辑。

### 3.4 成人向路径

`dzmm:*` 完全沿用现有 `stream_card_chat`：

- 继续把 `card` 对象传给 DZMM；
- 不读 `reply_style` / `style_prompt`；
- 权限仍为仅 `lucas`。

## 4. 角色卡

### 4.1 字段

`role_cards` 新增：

```sql
audience TEXT NOT NULL DEFAULT 'general'
    CHECK (audience IN ('general', 'adult')),
reply_style TEXT NOT NULL DEFAULT 'concise'
    CHECK (reply_style IN ('concise', 'immersive', 'custom')),
style_prompt TEXT NOT NULL DEFAULT ''
```

- `audience`：角色卡归属模块。
- `reply_style`：仅全年龄通用模型使用；成人向忽略。
- `style_prompt`：仅 `reply_style='custom'` 时使用，限 500 字。

### 4.2 提示词拼装

基础 system prompt：

```text
你正在扮演「{name}」。

【角色背景】
{description}

【性格】
{personality}

【场景】
{scenario}

【补充设定】
{system_prompt}

【规则】
- 始终保持角色，不要出戏
- 不要解释自己是 AI
- 不要替用户做决定或替用户说话
- 只输出全年龄内容，不生成色情、暴力或违法内容
- 用中文回复

【回复风格】
{style}
```

风格模板：

| `reply_style` | 追加内容 |
|---------------|----------|
| `concise` | 回复控制在 1–3 句，口语化，少写动作和环境描写 |
| `immersive` | 使用多段叙事，包含动作、神态、环境细节；对话用引号，动作用 `*...*`；不要替用户行动 |
| `custom` | 直接追加用户填写的 `style_prompt`；为空时回退到简洁 |

开场白：

- `first_message` 非空 → 作为空白会话的第一条 assistant 消息；
- 已有历史 → 不重复插入开场白。

### 4.3 角色卡接口

- `GET /api/role-cards?audience=general|adult`
- `POST /api/role-cards` body 增加 `audience`、`reply_style`、`style_prompt`
- `PUT /api/role-cards/{id}` 同样支持
- `DELETE /api/role-cards/{id}` 不变

权限：

- `general`：任何登录用户；只能操作自己的卡（SQL 带 `user_id`），
  卡不跨用户共享。
- `adult`：仅 `lucas`；非 `lucas` 列表为空/403。
- 跨 audience 读取/修改：404 或 403，不泄露存在性。
- 迁移：现有 `role_cards` 全部设为 `audience='adult'`、
  `reply_style='immersive'`（当前只有 lucas 的「艾琳」卡）；
  新建全年龄卡使用 `audience='general'`、`reply_style='concise'`。

## 5. 会话

### 5.1 数据层

`conversations` 新增：

```sql
audience TEXT NOT NULL DEFAULT 'general'
    CHECK (audience IN ('general', 'adult'))
```

- `mode` 仍为 `chat` / `role`。
- 主会话 = 该用户在该 `(mode, audience)` 下 id 最小的会话。
- `chat` 模式的 `audience` 固定 `general`，不参与筛选。

### 5.2 接口

- `GET /api/conversations?mode=role&audience=general|adult`
- `POST /api/conversations` body `{ mode, audience }`
- `DELETE /api/conversations/{id}`：按会话自身 `(mode, audience)` 判断主会话
- `GET /api/conversations`（chat）忽略 audience

博客代理：

- `server/api/conversations/index.get.ts` 透传 `audience`
- `server/api/conversations/index.post.ts` 透传 `{ mode, audience }`

### 5.3 `/api/agent` 校验

| 模型 | 要求 |
|------|------|
| `dzmm:*` | `mode=role` 且 `audience=adult`；仅 `lucas` |
| `rp:glm53` / `rp:doubao` | `mode=role` 且 `audience=general`；任何登录用户 |
| `rp:deepseek-flash` | 同上；仅 `lucas` |
| 普通模型 | `mode=chat` |

不匹配返回 400；无权限返回 403。

### 5.4 迁移

- 旧 `role` 会话（24、26）→ `audience='adult'`。
- 旧 `chat` 会话 → `audience='general'`。
- 24 保留为成人向主会话。
- 全年龄首次进入时按需新建 `general` 主会话。

## 6. 全年龄每日限额

### 6.1 数据表

```sql
CREATE TABLE IF NOT EXISTS role_usage (
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    audience TEXT NOT NULL DEFAULT 'general'
        CHECK (audience IN ('general', 'adult')),
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, day, audience)
)
```

### 6.2 规则

- 仅统计 `general`；`adult` 由 DZMM 计费，不经过此表。
- 非 `lucas`：50 条/天；第 51 条返回 429。
- `lucas`：跳过限额检查，全年龄/成人向都不限。
- 聊天工具现有 `uitest1` 的 DeepSeek 测试白名单不变；
  「DeepSeek 仅 lucas」只约束角色模块。
- 每次发送或重新生成请求计数 1 次；失败也计（实现简单、防重试刷量）。
- 日期按 `Asia/Shanghai` 计算。
- 计数在请求进入流式生成前完成；并发请求用数据库原子更新。

## 7. 前端

### 7.1 页面

`pages/virtual-role.vue`：

- 顶部 segmented control：「全年龄 / 成人向」。
- 非 `lucas` 只渲染「全年龄」。
- `lucas` 首次默认成人向（保留现有 24/26 体验），之后记住上次选择；
  非 `lucas` 固定全年龄。
- `ChatPanel` 增加 `audience` prop；切换 audience 时用 `:key` 重挂载，
  避免模型/会话/卡片状态串线。

### 7.2 模型下拉

- general：
  - GLM-5.3 Flash（默认）
  - 豆包
  - DeepSeek（仅 `lucas`）
- adult：
  - DZMM 模型列表（仅 `lucas`）

新增 `GET /api/role-models?audience=general|adult`：

- general 返回上述 2–3 个模型，含 `id/name/description/available/reason`
- adult 委托现有 DZMM 模型列表
- 非 `lucas` 请求 adult → 403；前端隐藏入口

### 7.3 角色卡表单

- 新增「回复风格」下拉：简洁 / 沉浸 / 自定义。
- 选「自定义」时显示 `style_prompt` 输入框（最多 500 字）。
- 成人向卡片隐藏风格字段（DZMM 不读取）。
- 全年龄卡默认 `concise`；成人卡默认 `immersive`。

### 7.4 localStorage

- `agent-model-role-general`
- `agent-model-role-adult`
- `agent-card-general`
- `agent-card-adult`
- 旧 `agent-model-role` / `agent-card` 作为 adult 的兼容回退。

### 7.5 错误与空态

- 未登录：模型为空、输入禁用、侧栏可登录。
- 非 `lucas`：看不到成人向切换；直接请求 adult 接口返回 403。
- GLM-5.3 返回 1113/429/5xx：顶部错误提示，建议切豆包；
  v1 不做自动降级。
- 限额用完：输入区提示「今日 50 条已用完」，发送禁用。

## 8. 文件改动预估

| 文件 | 改动 |
|------|------|
| `aimyhome-agent/app/accounts.py` | `conversations.audience`、`role_cards.audience/reply_style/style_prompt`、`role_usage` |
| `aimyhome-agent/app/main.py` | role-models、role-cards、conversations、agent 路由/权限/限额 |
| `aimyhome-agent/app/llm.py` | 新增 `glm53`、`doubao` 角色模型；`reasoning_effort: low` |
| `aimyhome-agent/app/role_prompt.py`（新增） | 角色卡 + 风格 → system prompt |
| `aimyhome-agent/tests/...` | 权限、限额、audience、提示词、路由测试 |
| `AImyhome/components/agent/ChatPanel.vue` | audience prop、模型/卡片/会话分流、风格表单 |
| `AImyhome/pages/virtual-role.vue` | 全年龄/成人向切换 |
| `AImyhome/server/api/agent/role-models.get.ts`（新增） | 模型列表代理 |
| `AImyhome/server/api/agent/role-cards...` | audience 透传 |
| `AImyhome/server/api/conversations/...` | audience 透传 |
| `docs/PRD-v1.3.0.md`、`docs/README.md`、`CLAUDE.md` | 版本/索引 |

## 9. 验收标准

1. 非 `lucas` 进入 `/virtual-role` 只看到全年龄；`lucas` 能看到全年龄/成人向切换。
2. 全年龄模型列表为 GLM-5.3 Flash、豆包；`lucas` 额外看到 DeepSeek；成人向只有 DZMM。
3. 非 `lucas` 直接请求成人向模型/角色卡/会话接口返回 403。
4. 非 `lucas` 全年龄第 51 条返回 429；`lucas` 不限。
5. 全年龄角色卡可选简洁/沉浸/自定义；提示词按选择生效；成人卡不显示风格字段。
6. 两个模块的角色卡、会话列表、主会话互不混入。
7. 通用角色卡路径支持开场白、历史、重新生成、版本切换。
8. 现有「艾琳」卡在成人向；24、26 在成人向，聊天工具不受影响。
9. GLM-5.3 Flash 首字约 2–3 秒；豆包可正常兜底。
10. `pytest`、`npm run build`、真库迁移检查、本地/线上 CDP 回归通过。

## 10. 非目标

- 不接 GLM-4.7-Flash。
- 不接 GPT-6 Luna / Gemini。
- 不做全年龄自定义模型上传。
- 不做自动模型降级（v1 手动切换）。
- 不改变成人向 DZMM 的计费/内容策略。
- 不把旧聊天会话迁入角色模块。

## 11. 风险

| 风险 | 应对 |
|------|------|
| GLM-5.3 强制思考导致慢 | 固定 `reasoning_effort: "low"`；超过 5 秒提示可切豆包 |
| 全年龄公开后被刷额度 | 登录限制 + 50 条/天 + 原子计数；后续可加 IP/验证码 |
| 角色卡提示词过长 | `style_prompt` 限 500 字；上下文沿用现有压缩策略 |
| ChatPanel 状态串线 | audience 变化用 `:key` 重挂载；localStorage 按 audience 分 key |
| 旧数据 audience 默认错 | 迁移明确把 24/26 和艾琳设为 adult；真库脚本校验 |
