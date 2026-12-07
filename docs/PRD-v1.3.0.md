# 产品需求文档 (PRD) — Lucas Space

## 1. 文档基本信息

- **项目名称**: Lucas Space（刘俊雄个人品牌全栈网站）
- **当前版本**: v1.3.0
- **更新时间**: 2026-12-07
- **本次更新主题**: 虚拟角色对话拆分为「全年龄 / 成人向」双模块
- **上一版本**: v1.2.0（虚拟角色对话模块）

### 版本更新记录

| 版本 | 日期 | 更新内容 |
|------|------|----------|
| v1.0.0 | 2026-06 | 首页、博客中心、留言板、简历下载 |
| v1.1.0 | 2026-06 | 博客正文详情页、动态目录、Scrollspy |
| v1.2.0 | 2026-11-17 | 新增虚拟角色对话；角色卡迁移；会话按模块隔离 |
| v1.3.0 | 2026-12-07 | 虚拟角色拆全年龄/成人向；通用模型接入；角色卡回复风格 |

---

## 2. 本次更新目标

1. 虚拟角色对话增加「全年龄 / 成人向」两个模块，页内切换。
2. 全年龄向接通用大模型，成人向继续使用 DZMM。
3. 成人向仅 `lucas` 可见、可用；后端接口同样校验。
4. 全年龄向对所有登录用户开放，非 `lucas` 每天 50 条；`lucas` 不限。
5. 角色卡、会话按模块隔离，互不混入。
6. 角色卡支持「简洁 / 沉浸 / 自定义」三种回复风格。

---

## 3. 模块与模型

### 3.1 全年龄向

- 所有登录用户可用
- 模型：
  - **GLM-5.3 Flash**：默认，中文角色扮演，固定 `reasoning_effort: "low"`
  - **豆包 Seed-2.1-Lite**：免费兜底，低延迟
  - **DeepSeek V4.1 Flash**：仅 `lucas`
- 非 `lucas` 每日 50 条；`lucas` 不限
- 内容规则：不生成色情、暴力、违法内容

### 3.2 成人向

- 仅 `lucas` 可见、可用
- 模型：DZMM Card-Chat API v2 全部模型
- 继续使用 DZMM 自己的计费与内容策略
- 不读取角色卡的回复风格字段

---

## 4. 权限

| 能力 | 游客 | 普通登录用户 | lucas |
|------|------|--------------|-------|
| 全年龄模型列表 | 空 | GLM-5.3 / 豆包 | GLM-5.3 / 豆包 / DeepSeek |
| 成人向入口 | 不显示 | 不显示 | 显示 |
| 全年龄角色卡 | 不可用 | 可建/可用自己的卡 | 可建/可用 |
| 成人向角色卡 | 不可用 | 403 | 可建/可用 |
| 全年龄额度 | — | 50 条/天 | 不限 |
| 成人向额度 | — | — | 不限（DZMM 计费） |

- 前端隐藏只是体验；Agent 接口对成人向/DeepSeek 做 403 校验。
- 聊天工具现有 DeepSeek 白名单（lucas + uitest1）不变；本次限制只作用于角色模块。

---

## 5. 角色卡

### 5.1 字段

新增：

- `audience`：`general` / `adult`
- `reply_style`：`concise` / `immersive` / `custom`
- `style_prompt`：自定义风格提示词，最多 500 字

迁移：

- 现有「艾琳」卡 → `audience='adult'`、`reply_style='immersive'`
- 新建全年龄卡默认 `audience='general'`、`reply_style='concise'`

### 5.2 回复风格

- 简洁：1–3 句，口语化，少动作/环境描写
- 沉浸：多段叙事，动作/神态/环境细节，类似酒馆
- 自定义：用户填写 `style_prompt`；为空时回退简洁

通用模型路径把角色卡字段 + 风格拼成 system prompt；开场白作为首条 assistant 消息。
成人向 DZMM 不读取风格字段。

---

## 6. 会话

- `conversations` 新增 `audience`：`general` / `adult`
- 主会话按 `(mode, audience)` 分别计算
- 现有角色卡会话 24、26 → `adult`；24 为成人向主会话
- 全年龄首次进入自动创建 `general` 主会话
- 聊天工具 `mode=chat` 固定 `audience=general`，行为不变

`/api/agent` 校验：

| 模型 | 要求 |
|------|------|
| `dzmm:*` | `role + adult`，仅 lucas |
| `rp:glm53` / `rp:doubao` | `role + general`，登录用户 |
| `rp:deepseek-flash` | `role + general`，仅 lucas |
| 普通模型 | `chat` |

---

## 7. 接口与数据

| 变更 | 说明 |
|------|------|
| `role_cards.audience/reply_style/style_prompt` | 新增字段 |
| `conversations.audience` | 新增字段，默认 general |
| `role_usage` | 全年龄每日额度表 |
| `GET /api/role-models?audience=` | 全年龄/成人向模型列表 |
| `GET/POST/PUT /api/role-cards` | 支持 audience/style |
| `GET/POST /api/conversations` | 支持 audience |
| `/api/agent` | 模型类型、会话类型、权限、额度四重校验 |

---

## 8. 验收标准

1. 非 `lucas` 只看到全年龄；`lucas` 可切换全年龄/成人向。
2. 全年龄模型列表为 GLM-5.3 Flash、豆包；`lucas` 额外有 DeepSeek。
3. 成人向模型列表为 DZMM，且仅 `lucas` 可访问。
4. 非 `lucas` 请求成人向模型/角色卡/会话接口返回 403。
5. 非 `lucas` 全年龄第 51 条返回 429；`lucas` 不限。
6. 角色卡三种回复风格可保存并生效；成人向不显示风格字段。
7. 角色卡、会话、主会话按 audience 隔离。
8. 通用角色卡路径支持开场白、历史、重新生成、版本切换。
9. 现有「艾琳」和 24、26 在成人向；聊天工具只有原 chat 会话。
10. `pytest`、构建、真库检查、本地/线上 CDP 回归通过。

---

## 9. 非目标

- 不接 GLM-4.7-Flash、GPT-6 Luna、Gemini
- 不做全年龄自定义模型上传
- 不做自动模型降级（v1 手动切换）
- 不改变成人向 DZMM 的计费/内容策略
- 不把聊天工具会话迁入角色模块
