# 角色卡可填项扩展 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 角色卡新增 10 个可填字段，提示词按非空字段拼装，UI 提供 placeholder + `?` 气泡 + 可选预设。

**Architecture:** `role_cards` 增加文本字段；`role_prompt.py` 扩展提示词；`ChatPanel` 用 `RoleCardField.vue` 渲染基础/高级字段；开场白支持主 + 备选随机。

**Tech Stack:** FastAPI + psycopg + Vue 3 / Nuxt 3。

## Global Constraints

- 可填项优先，预设只插入文本。
- 全年龄提示词只拼非空字段。
- DZMM 只发送 6 个原生字段，高级字段合并进 description/system_prompt。
- 现有字段、权限、额度、模块隔离不变。
- 每步先写测试再实现。

---

### Task 1: 数据层字段与校验

**Files:**
- Modify: `aimyhome-agent/app/accounts.py`
- Test: `aimyhome-agent/tests/test_role_cards.py`

**Interfaces:**
- Produces: `CARD_PROMPT_FIELDS`、`DZMM_CARD_FIELDS`、`GREETING_LIMIT`
- `validate_card_payload` 返回所有新字段
- `list/create/update/get_role_card` 读写新字段

- [ ] 写测试：默认空字段、超长字段报错、备选开场白最多 5 行
- [ ] 运行确认失败
- [ ] 实现 schema ALTER + 校验 + CRUD
- [ ] 运行测试通过
- [ ] 提交

### Task 2: 提示词与 DZMM 映射

**Files:**
- Modify: `aimyhome-agent/app/role_prompt.py`
- Modify: `aimyhome-agent/app/dzmm.py`（新增 `card_for_dzmm`）
- Test: `tests/test_role_prompt.py`, `tests/test_dzmm.py`

**Interfaces:**
- `build_role_system_prompt(card)` 包含所有非空字段
- `card_for_dzmm(card, opening_message=None)` 合并高级字段并截断 4000

- [ ] 写测试：背景/身份/世界观/关系/语气/示例/边界均出现；空字段不出现
- [ ] 运行失败
- [ ] 实现
- [ ] 运行通过
- [ ] 提交

### Task 3: 开场白与 Agent 请求

**Files:**
- Modify: `aimyhome-agent/app/main.py`
- Test: `tests/test_role_chat.py`, `tests/test_api.py`

**Interfaces:**
- `AgentRequest.opening_message: str | None`
- 通用角色路径在空白历史时使用 `opening_message`
- DZMM 路径把选中的开场白作为 `card.first_message`

- [ ] 写测试：空白历史使用传入开场白；非空历史忽略
- [ ] 运行失败
- [ ] 实现
- [ ] 运行通过
- [ ] 提交

### Task 4: RoleCardField 组件

**Files:**
- Create: `AImyhome/components/agent/RoleCardField.vue`

**Interfaces:**
- props: `modelValue`, `label`, `placeholder`, `help`, `presets?`, `rows?`, `maxlength?`, `required?`
- emits: `update:modelValue`

- [ ] 实现 label + `?` 气泡 + placeholder + 预设 chips
- [ ] 点击 chip 插入文本、去重
- [ ] 移动端点击气泡显示/关闭
- [ ] 构建通过
- [ ] 提交

### Task 5: ChatPanel 表单接入

**Files:**
- Modify: `AImyhome/components/agent/ChatPanel.vue`

**Interfaces:**
- `RoleCard` / `cardForm` 增加新字段
- 基础字段 + `<details>` 高级字段
- `pickOpening(card)` 从主/备选开场白随机选
- `send` 请求体带 `opening_message`

- [ ] 替换基础字段为 `RoleCardField`
- [ ] 增加高级字段（外貌、世界观、关键词、关系、用户设定、语气、示例对话、边界、备选开场白）
- [ ] 保存/回填新字段
- [ ] 开场白随机 + `opening_message`
- [ ] 构建通过
- [ ] 提交

### Task 6: 文档与验证

**Files:**
- Create: `AImyhome/docs/PRD-v1.4.0.md`
- Modify: `docs/README.md`, `CLAUDE.md`, `docs/ARCHITECTURE.md`, `aimyhome-agent/PLAN.md`
- Create: `AImyhome/devlog/2026-12-10.md`

- [ ] 写 PRD v1.4.0
- [ ] 全量 pytest、真库检查、构建
- [ ] 本地 + 线上 CDP：字段回填、预设插入、`?` 气泡、开场白随机、DZMM 卡对话
- [ ] 部署 Agent + 博客
- [ ] 记录 devlog

## Self-Review

- 可填项 → Task 1/5
- 提示词 → Task 2
- 开场白 → Task 3/5
- 提示气泡 → Task 4/5
- 文档/验证 → Task 6
