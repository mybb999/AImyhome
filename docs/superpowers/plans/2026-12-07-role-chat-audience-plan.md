# 虚拟角色全年龄 / 成人向双模块 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 在 `/virtual-role` 增加「全年龄 / 成人向」双模块，模型、角色卡、会话完全隔离；成人向仅 `lucas`，全年龄非 `lucas` 每日 50 条。

**Architecture:** `conversations` / `role_cards` 增加 `audience`；全年龄走通用 Python LLM（GLM-5.3 Flash / 豆包 / DeepSeek 仅 lucas），成人向继续 DZMM Card-Chat API。角色卡增加 `reply_style` / `style_prompt`，通用路径用 `role_prompt.py` 拼 system prompt。

**Tech Stack:** FastAPI + psycopg + LangChain OpenAI 兼容层 + Nuxt 3 / Vue 3。

**执行状态（2026-12-07）:** Task 1–10 已全部完成；本地 189 测试、真库检查、构建、CDP 通过；线上已部署 Agent `0b94ccc` + 博客 `9ea1a07`，线上 CDP/权限/额度回归通过。

## Global Constraints

- 全年龄模型：`glm-5.3-flash`（默认）、`doubao-seed-2-1-lite-260915`；DeepSeek `deepseek-flash` 仅 `lucas`。
- 成人向模型：DZMM `dzmm:*`；仅 `lucas`。
- 非 `lucas` 全年龄 50 条/天；`lucas` 全年龄/成人向都不限。
- 成人向角色卡、会话接口对非 `lucas` 必须返回 403。
- 全年龄内容规则：不生成色情、暴力、违法内容。
- GLM-5.3 Flash 固定 `reasoning_effort: "low"`；不要用 GLM-4.7。
- 聊天工具现有行为不变；`uitest1` 的 DeepSeek 聊天白名单不变。
- 所有新接口先写失败测试，再实现；提交信息用 `feat:` / `test:` / `docs:`。

---

### Task 1: 数据层 schema 与角色卡字段

**Files:**
- Modify: `aimyhome-agent/app/accounts.py:16-80`（ensure_tables）
- Modify: `aimyhome-agent/app/accounts.py:130-219`（CARD_FIELDS / 校验 / CRUD）
- Test: `aimyhome-agent/tests/test_role_cards.py`

**Interfaces:**
- Produces:
  - `CARD_TEXT_FIELDS: tuple[str, ...]`（原六个 DZMM 字段）
  - `CARD_META_FIELDS = ("audience", "reply_style", "style_prompt")`
  - `ALL_AUDIENCES = ("general", "adult")`
  - `REPLY_STYLES = ("concise", "immersive", "custom")`
  - `validate_card_payload(payload) -> dict` 返回 9 个字段（6 文本 + 3 元数据）
  - `list_role_cards(pool, user_id, audience="general")`
  - `create_role_card(pool, user_id, card)` / `update_role_card(...)` 写入元数据

- [x] **Step 1: 写失败测试**

在 `tests/test_role_cards.py` 增加：

```python
import pytest

from app.accounts import validate_card_payload


def test_validate_card_defaults_to_general_concise():
    card = validate_card_payload({
        "name": "小满", "description": "同学", "first_message": "早",
    })
    assert card["audience"] == "general"
    assert card["reply_style"] == "concise"
    assert card["style_prompt"] == ""


def test_validate_card_accepts_adult_immersive():
    card = validate_card_payload({
        "name": "艾琳", "description": "老师", "first_message": "你来了",
        "audience": "adult", "reply_style": "immersive",
    })
    assert card["audience"] == "adult"
    assert card["reply_style"] == "immersive"


def test_validate_card_rejects_bad_audience_and_style():
    for payload, needle in [
        ({"name": "x", "description": "d", "first_message": "f", "audience": "kids"}, "audience"),
        ({"name": "x", "description": "d", "first_message": "f", "reply_style": "long"}, "reply_style"),
    ]:
        try:
            validate_card_payload(payload)
            raise AssertionError("应该报错")
        except ValueError as e:
            assert needle in str(e)


def test_validate_card_custom_style_limited():
    card = validate_card_payload({
        "name": "x", "description": "d", "first_message": "f",
        "reply_style": "custom", "style_prompt": "  每段不超过 80 字  ",
    })
    assert card["style_prompt"] == "每段不超过 80 字"
    with pytest.raises(ValueError, match="500"):
        validate_card_payload({
            "name": "x", "description": "d", "first_message": "f",
            "reply_style": "custom", "style_prompt": "字" * 501,
        })
```

- [x] **Step 2: 运行测试确认失败**

Run: `cd aimyhome-agent && uv run pytest tests/test_role_cards.py -q`
Expected: FAIL（`audience` 不存在 / 长度未校验）

- [x] **Step 3: 实现 schema 与校验**

`ensure_tables` 的 `conversations` 建表加：

```sql
audience TEXT NOT NULL DEFAULT 'general'
    CONSTRAINT conversations_audience_check CHECK (audience IN ('general', 'adult'))
```

旧库迁移（只在列不存在时执行一次，避免把新建的 general 会话改成 adult）：

```sql
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'conversations' AND column_name = 'audience'
  ) THEN
    ALTER TABLE conversations ADD COLUMN audience TEXT NOT NULL DEFAULT 'general';
    UPDATE conversations SET audience = 'adult' WHERE mode = 'role';
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'conversations_audience_check') THEN
    ALTER TABLE conversations ADD CONSTRAINT conversations_audience_check
      CHECK (audience IN ('general', 'adult'));
  END IF;
END $$;
```

`role_cards` 建表加：

```sql
audience TEXT NOT NULL DEFAULT 'general'
    CONSTRAINT role_cards_audience_check CHECK (audience IN ('general', 'adult')),
reply_style TEXT NOT NULL DEFAULT 'concise'
    CONSTRAINT role_cards_style_check CHECK (reply_style IN ('concise', 'immersive', 'custom')),
style_prompt TEXT NOT NULL DEFAULT ''
```

旧库迁移（只在 `audience` 列不存在时执行一次，避免把新建的 general 卡改成 adult）：

```sql
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'role_cards' AND column_name = 'audience'
  ) THEN
    ALTER TABLE role_cards ADD COLUMN audience TEXT NOT NULL DEFAULT 'general';
    ALTER TABLE role_cards ADD COLUMN reply_style TEXT NOT NULL DEFAULT 'concise';
    ALTER TABLE role_cards ADD COLUMN style_prompt TEXT NOT NULL DEFAULT '';
    UPDATE role_cards SET audience = 'adult', reply_style = 'immersive';
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'role_cards_audience_check') THEN
    ALTER TABLE role_cards ADD CONSTRAINT role_cards_audience_check
      CHECK (audience IN ('general', 'adult'));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'role_cards_style_check') THEN
    ALTER TABLE role_cards ADD CONSTRAINT role_cards_style_check
      CHECK (reply_style IN ('concise', 'immersive', 'custom'));
  END IF;
END $$;
```

`role_usage` 表：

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

校验函数：

```python
CARD_TEXT_FIELDS = ("name", "description", "personality", "scenario", "first_message", "system_prompt")
CARD_META_FIELDS = ("audience", "reply_style", "style_prompt")
ALL_AUDIENCES = ("general", "adult")
REPLY_STYLES = ("concise", "immersive", "custom")
STYLE_PROMPT_LIMIT = 500

# validate_card_payload 里追加
audience = (payload.get("audience") or "general").strip()
if audience not in ALL_AUDIENCES:
    raise ValueError("audience 只能是 general 或 adult")
style = (payload.get("reply_style") or "concise").strip()
if style not in REPLY_STYLES:
    raise ValueError("reply_style 只能是 concise / immersive / custom")
style_prompt = (payload.get("style_prompt") or "").strip()
if len(style_prompt) > STYLE_PROMPT_LIMIT:
    raise ValueError(f"style_prompt 最多 {STYLE_PROMPT_LIMIT} 字")
card.update({"audience": audience, "reply_style": style, "style_prompt": style_prompt})
```

SQL CRUD 的 `SELECT/INSERT/UPDATE` 用 `CARD_TEXT_FIELDS + CARD_META_FIELDS`；
`list_role_cards` 增加 `audience` 参数并 `WHERE user_id=%s AND audience=%s`。

- [x] **Step 4: 运行测试确认通过**

Run: `uv run pytest tests/test_role_cards.py -q`
Expected: PASS

- [x] **Step 5: 提交**

```bash
git add app/accounts.py tests/test_role_cards.py
git commit -m "feat: add role card audience and reply style fields"
```

---

### Task 2: 角色卡提示词与模型注册表

**Files:**
- Create: `aimyhome-agent/app/role_prompt.py`
- Modify: `aimyhome-agent/app/llm.py`
- Test: `aimyhome-agent/tests/test_role_prompt.py`, `aimyhome-agent/tests/test_llm.py`

**Interfaces:**
- Produces:
  - `build_role_system_prompt(card: dict) -> str`
  - `ROLE_MODEL_IDS = {"rp:glm53": "glm53", "rp:doubao": "doubao", "rp:deepseek-flash": "deepseek-flash"}`
  - `is_role_model(model) -> bool`
  - `role_model_key(model) -> str | None`
  - `is_lucas_only_role_model(model) -> bool`
  - `get_llm("glm53")` 返回 `ChatOpenAI(model="glm-5.3-flash", extra_body={"reasoning_effort": "low"})`

- [x] **Step 1: 写失败测试**

`tests/test_role_prompt.py`：

```python
from app.role_prompt import build_role_system_prompt


def test_prompt_contains_card_and_style():
    prompt = build_role_system_prompt({
        "name": "艾琳", "description": "老师", "personality": "外冷内热",
        "scenario": "深夜教室", "system_prompt": "保持人设",
        "reply_style": "concise", "style_prompt": "",
    })
    assert "艾琳" in prompt and "外冷内热" in prompt and "1–3 句" in prompt
    assert "全年龄" in prompt


def test_immersive_style_adds_narration_rules():
    prompt = build_role_system_prompt({
        "name": "小满", "description": "同学", "personality": "活泼",
        "scenario": "教室", "system_prompt": "",
        "reply_style": "immersive", "style_prompt": "",
    })
    assert "动作" in prompt and "环境" in prompt


def test_custom_style_uses_user_prompt_and_falls_back():
    prompt = build_role_system_prompt({
        "name": "小满", "description": "同学", "personality": "活泼",
        "scenario": "教室", "system_prompt": "",
        "reply_style": "custom", "style_prompt": "每段不超过 80 字",
    })
    assert "每段不超过 80 字" in prompt
    fallback = build_role_system_prompt({
        "name": "小满", "description": "同学", "personality": "活泼",
        "scenario": "教室", "system_prompt": "",
        "reply_style": "custom", "style_prompt": "",
    })
    assert "1–3 句" in fallback
```

`tests/test_llm.py`：

```python
def test_glm53_uses_low_reasoning(monkeypatch):
    monkeypatch.setattr(llm.settings, "llm_api_key", "test-key")
    model = llm.get_llm("glm53")
    assert model.model_name == "glm-5.3-flash"
    assert model.extra_body["reasoning_effort"] == "low"


def test_role_model_prefixes():
    assert llm.is_role_model("rp:glm53")
    assert llm.is_role_model("rp:doubao")
    assert llm.is_role_model("rp:deepseek-flash")
    assert not llm.is_role_model("doubao")
    assert llm.is_lucas_only_role_model("rp:deepseek-flash")
    assert not llm.is_lucas_only_role_model("rp:glm53")
```

- [x] **Step 2: 运行确认失败**

Run: `uv run pytest tests/test_role_prompt.py tests/test_llm.py -q`
Expected: FAIL（模块/函数不存在）

- [x] **Step 3: 实现**

`app/role_prompt.py`：

```python
"""全年龄角色卡的 system prompt 拼装（纯函数，方便单测）。"""

STYLE_TEMPLATES = {
    "concise": "回复控制在 1–3 句，口语化，少写动作和环境描写。",
    "immersive": (
        "使用多段叙事，包含动作、神态、环境细节；对话用引号，"
        "动作用 *...*；不要替用户行动。"
    ),
}


def _style_text(card: dict) -> str:
    style = card.get("reply_style") or "concise"
    if style == "custom":
        return (card.get("style_prompt") or "").strip() or STYLE_TEMPLATES["concise"]
    return STYLE_TEMPLATES.get(style, STYLE_TEMPLATES["concise"])


def build_role_system_prompt(card: dict) -> str:
    name = card.get("name") or "角色"
    return f"""你正在扮演「{name}」。

【角色背景】
{card.get('description') or ''}

【性格】
{card.get('personality') or ''}

【场景】
{card.get('scenario') or ''}

【补充设定】
{card.get('system_prompt') or ''}

【规则】
- 始终保持角色，不要出戏
- 不要解释自己是 AI
- 不要替用户做决定或替用户说话
- 只输出全年龄内容，不生成色情、暴力或违法内容
- 用中文回复

【回复风格】
{_style_text(card)}
"""
```

`app/llm.py`：

```python
GLM53_MODEL = "glm-5.3-flash"
ROLE_MODEL_IDS = {
    "rp:glm53": "glm53",
    "rp:doubao": "doubao",
    "rp:deepseek-flash": "deepseek-flash",
}


def is_role_model(model_id: str | None) -> bool:
    return (model_id or "") in ROLE_MODEL_IDS


def role_model_key(model_id: str | None) -> str | None:
    return ROLE_MODEL_IDS.get(model_id or "")


def is_lucas_only_role_model(model_id: str | None) -> bool:
    return model_id == "rp:deepseek-flash"
```

`get_llm` 增加 `glm53` 分支：`model=GLM53_MODEL`、`base_url=ZHIPU_BASE`、
`extra_body={"reasoning_effort": "low"}`、`max_tokens=4096`。

- [x] **Step 4: 运行确认通过**

Run: `uv run pytest tests/test_role_prompt.py tests/test_llm.py -q`
Expected: PASS

- [x] **Step 5: 提交**

```bash
git add app/role_prompt.py app/llm.py tests/test_role_prompt.py tests/test_llm.py
git commit -m "feat: add role prompt builder and role model registry"
```

---

### Task 3: 每日限额数据层

**Files:**
- Modify: `aimyhome-agent/app/accounts.py`
- Test: `aimyhome-agent/tests/test_role_usage.py`（新建）

**Interfaces:**
- Produces:
  - `consume_role_quota(pool, user_id, audience, limit, is_unlimited) -> tuple[bool, int]`
    返回 `(allowed, used)`；`is_unlimited=True` 时直接 `(True, 0)`
  - `get_role_usage(pool, user_id, audience) -> int`
  - 日期按 `Asia/Shanghai`

- [x] **Step 1: 写失败测试**

用 fake pool/connection 测纯逻辑较绕；本任务先写一个真实 SQL 函数，
测试只锁常量与 `is_unlimited` 分支：

```python
def test_unlimited_does_not_touch_db():
    import asyncio
    from app.accounts import consume_role_quota
    ok, used = asyncio.run(consume_role_quota(None, 1, "general", 50, is_unlimited=True))
    assert ok is True and used == 0
```

- [x] **Step 2: 运行确认失败**

Run: `uv run pytest tests/test_role_usage.py -q`
Expected: FAIL（函数不存在）

- [x] **Step 3: 实现**

```python
async def consume_role_quota(pool, user_id: int, audience: str,
                             limit: int, is_unlimited: bool = False) -> tuple[bool, int]:
    """消费一次全年龄额度。返回 (allowed, used)。lucas 不落库。"""
    if is_unlimited:
        return True, 0
    async with pool.connection() as conn:
        row = await (await conn.execute(
            "INSERT INTO role_usage (user_id, day, audience, count) "
            "VALUES (%s, (now() AT TIME ZONE 'Asia/Shanghai')::date, %s, 1) "
            "ON CONFLICT (user_id, day, audience) DO UPDATE "
            "SET count = role_usage.count + 1 "
            "WHERE role_usage.count < %s "
            "RETURNING count",
            (user_id, audience, limit),
        )).fetchone()
        if row is None:
            used = (await (await conn.execute(
                "SELECT count FROM role_usage WHERE user_id = %s "
                "AND day = (now() AT TIME ZONE 'Asia/Shanghai')::date "
                "AND audience = %s",
                (user_id, audience),
            )).fetchone())[0]
            return False, used
        return True, row[0]
```

- [x] **Step 4: 运行确认通过**

Run: `uv run pytest tests/test_role_usage.py -q`
Expected: PASS

- [x] **Step 5: 提交**

```bash
git add app/accounts.py tests/test_role_usage.py
git commit -m "feat: add daily role usage quota"
```

---

### Task 4: 后端模型/角色卡/会话接口

**Files:**
- Modify: `aimyhome-agent/app/main.py`
- Modify: `aimyhome-agent/app/accounts.py`（list/create/update 签名）
- Test: `aimyhome-agent/tests/test_role_cards.py`, `tests/test_accounts_api.py`

**Interfaces:**
- Produces:
  - `GET /api/role-models?audience=general|adult`
  - `GET /api/role-cards?audience=general|adult`
  - `POST/PUT /api/role-cards` body 含 `audience/reply_style/style_prompt`
  - `GET /api/conversations?mode=role&audience=general|adult`
  - `POST /api/conversations {mode, audience}`

- [x] **Step 1: 写失败测试**

`tests/test_accounts_api.py`：

```python
def test_conversations_accepts_audience_query():
    resp = client.get("/api/conversations?mode=role&audience=general")
    assert resp.status_code == 401


def test_role_cards_audience_requires_login():
    assert client.get("/api/role-cards?audience=general").status_code == 401
    assert client.get("/api/role-cards?audience=adult").status_code == 401


def test_role_models_requires_login():
    assert client.get("/api/role-models?audience=general").status_code == 401
    assert client.get("/api/role-models?audience=adult").status_code == 401
```

`tests/test_role_cards.py` 增加 `RoleCardBody` 校验：

```python
def test_role_card_body_accepts_meta():
    from app.main import RoleCardBody
    body = RoleCardBody(name="x", description="d", first_message="f",
                        audience="general", reply_style="custom", style_prompt="短句")
    assert body.audience == "general"
    assert body.reply_style == "custom"
```

- [x] **Step 2: 运行确认失败**

Run: `uv run pytest tests/test_role_cards.py tests/test_accounts_api.py -q`
Expected: FAIL（接口/字段不存在）

- [x] **Step 3: 实现**

`ConversationBody` 加 `audience: Literal["general","adult"] = "general"`；
`conversations` 路由加 `audience` 查询参数，`chat` 模式忽略。

`RoleCardBody` 加三个字段。`role_cards_api`：

```python
@app.get("/api/role-cards")
async def role_cards_api(audience: Literal["general", "adult"] = "general",
                         authorization: str | None = Header(default=None)):
    user_id = _user_from_auth(authorization)
    if audience == "adult":
        await _require_card_user(user_id)
    return {"cards": await list_role_cards(_pool, user_id, audience)}
```

新建/编辑同样：`audience=adult` 先 `_require_card_user`；`general` 只要求登录。

`GET /api/role-models`：

```python
@app.get("/api/role-models")
async def role_models_api(audience: Literal["general", "adult"] = "general",
                          authorization: str | None = Header(default=None)):
    user_id = _user_from_auth(authorization)
    username = await get_username(_pool, user_id)
    if audience == "adult":
        await _require_card_user(user_id)
        return {"models": await asyncio.to_thread(list_card_models)}
    models = [
        {"id": "rp:glm53", "name": "GLM-5.3 Flash", "description": "中文角色扮演 · 默认", "available": True},
        {"id": "rp:doubao", "name": "豆包 Seed-2.1-Lite", "description": "免费兜底 · 低延迟", "available": True},
    ]
    if username == "lucas":
        models.append({"id": "rp:deepseek-flash", "name": "DeepSeek-V4.1-Flash",
                       "description": "中文拟人 · 仅管理员", "available": True})
    return {"models": models}
```

`/api/card-models` 保留给成人向兼容，内部委托 `role_models_api("adult")`。

- [x] **Step 4: 运行确认通过**

Run: `uv run pytest tests/test_role_cards.py tests/test_accounts_api.py -q`
Expected: PASS

- [x] **Step 5: 提交**

```bash
git add app/main.py app/accounts.py tests/test_role_cards.py tests/test_accounts_api.py
git commit -m "feat: add audience-aware role model and role card APIs"
```

---

### Task 5: 通用角色卡流式对话与 agent 路由

**Files:**
- Modify: `aimyhome-agent/app/main.py`
- Modify: `aimyhome-agent/app/accounts.py`（get_conversation 返回 audience）
- Test: `aimyhome-agent/tests/test_role_chat.py`（新建）

**Interfaces:**
- Produces:
  - `stream_general_role_chat(req, user_id, conversation_id, username)`
  - `build_general_role_messages(history, card, user_text) -> list`
  - `/api/agent` 接受 `rp:*`，校验 audience 和 lucas-only 权限

- [x] **Step 1: 写失败测试**

```python
from app.main import build_general_role_messages


def test_general_role_messages_open_with_card():
    card = {"name": "小满", "first_message": "早呀", "description": "同学",
            "personality": "活泼", "scenario": "教室", "system_prompt": "",
            "reply_style": "concise", "style_prompt": ""}
    msgs = build_general_role_messages([], card, "早上好")
    assert msgs[0].type == "system"
    assert "小满" in msgs[0].content
    assert msgs[1].content == "早呀"
    assert msgs[2].content == "早上好"
```

接口测试：

```python
def test_agent_rejects_deepseek_role_for_guest(monkeypatch):
    resp = client.post("/api/agent", json={
        "messages": [{"role": "user", "content": "hi"}],
        "model": "rp:deepseek-flash",
    })
    assert resp.status_code == 403
```

- [x] **Step 2: 运行确认失败**

Run: `uv run pytest tests/test_role_chat.py -q`
Expected: FAIL

- [x] **Step 3: 实现**

`build_general_role_messages`：

```python
def build_general_role_messages(history: list, card: dict | None,
                                user_text: str) -> list:
    if card is None:
        card = {
            "name": "熊仔的 AI 助手", "description": "博客访客",
            "personality": "友好、简洁", "scenario": "博客聊天页",
            "system_prompt": "", "first_message": "",
            "reply_style": "concise", "style_prompt": "",
        }
    msgs = [SystemMessage(content=build_role_system_prompt(card))]
    if not history and card.get("first_message"):
        msgs.append(AIMessage(content=card["first_message"]))
    msgs.extend(history)
    msgs.append(HumanMessage(content=user_text))
    return msgs
```

`stream_general_role_chat`：

```python
async def stream_general_role_chat(req, user_id, conversation_id, username):
    key = role_model_key(req.model)
    if key is None:
        raise HTTPException(status_code=400, detail="未知角色模型")
    card = None
    if req.card_id is not None:
        card = await get_role_card(_pool, user_id, req.card_id)
        if card is None or card["audience"] != "general":
            raise HTTPException(status_code=400, detail="角色卡不存在")
    memory = get_graph("doubao", with_checkpoint=True)
    config = {"configurable": {"thread_id": str(conversation_id)}}
    state = await memory.aget_state(config)
    history = state.values.get("messages", []) if state and state.values else []
    user_text = req.messages[-1].content
    if req.regenerate:
        history, old_answer = trim_last_answer(history)
        if old_answer is None:
            raise HTTPException(status_code=400, detail="没有可重新生成的回答")
    messages = build_general_role_messages(
        history, card, user_text, add_opening=not req.regenerate,
    )
    llm = get_llm(key)

    async def gen():
        answer = ""
        try:
            async for chunk in llm.astream(messages):
                piece = _message_text(chunk.content)
                if not piece:
                    continue
                answer += piece
                yield format_delta(piece)
            if req.regenerate:
                new_messages = [AIMessage(content=answer)]
            else:
                new_messages = build_card_saved_messages(history, card, user_text, answer)
            await write_card_turn(
                memory.checkpointer, str(conversation_id),
                history=history, new_messages=new_messages,
            )
            try:
                if not req.regenerate:
                    await reset_chat_versions(_pool, user_id, conversation_id)
                await archive_chat_version(_pool, user_id, conversation_id, answer)
            except Exception:
                logger.exception("版本存档失败(conversation=%s)", conversation_id)
            snap = await memory.aget_state(config)
            yield format_chars(history_chars(snap.values.get("messages", [])))
            yield "data: [DONE]\n\n"
        except Exception as e:
            logger.exception("通用角色模型生成失败(model=%s, conversation=%s)",
                             req.model, conversation_id)
            payload = json.dumps({"error": {"message": f"生成失败: {e}"}},
                                 ensure_ascii=False)
            yield f"data: {payload}\n\n"

    return gen()
```

`build_general_role_messages` 增加 `add_opening` 参数：

```python
def build_general_role_messages(history: list, card: dict | None,
                                user_text: str, add_opening: bool = True) -> list:
    if card is None:
        card = {
            "name": "熊仔的 AI 助手", "description": "博客访客",
            "personality": "友好、简洁", "scenario": "博客聊天页",
            "system_prompt": "", "first_message": "",
            "reply_style": "concise", "style_prompt": "",
        }
    msgs = [SystemMessage(content=build_role_system_prompt(card))]
    if add_opening and not history and card.get("first_message"):
        msgs.append(AIMessage(content=card["first_message"]))
    msgs.extend(history)
    msgs.append(HumanMessage(content=user_text))
    return msgs
```

`/api/agent` 路由：

```python
role_model = is_role_model(req.model)
if role_model:
    if conversation_id is None:
        raise HTTPException(403, "该模型仅限登录用户")
    if is_lucas_only_role_model(req.model):
        username = await get_username(_pool, user_id)
        if username != "lucas":
            raise HTTPException(403, "该模型仅限指定账号使用")
    if req.model.startswith("dzmm:"):
        expected_audience = "adult"
    else:
        expected_audience = "general"
    if conv["mode"] != "role" or conv["audience"] != expected_audience:
        raise HTTPException(400, "会话类型与模型不匹配")
```

`get_conversation` 返回值加 `audience`。

限额：在进入流式生成前，对 `rp:*` 全年龄调用 `consume_role_quota`；
`lucas` 传 `is_unlimited=True`。非 lucas 的 429 文案：

```python
ok, used = await consume_role_quota(
    _pool, user_id, "general", 50, is_unlimited=(username == "lucas"),
)
if not ok:
    raise HTTPException(status_code=429, detail=f"今日全年龄额度已用完（{used}/50）")
```

成人向 DZMM 路径在把卡传给 `iter_card_chat` 前，必须只保留 DZMM 六个文本字段：

```python
card = {k: card[k] for k in CARD_TEXT_FIELDS if k in card}
```

- [x] **Step 4: 运行确认通过**

Run: `uv run pytest tests/test_role_chat.py -q`
Expected: PASS

- [x] **Step 5: 提交**

```bash
git add app/main.py app/accounts.py tests/test_role_chat.py
git commit -m "feat: route general role chat through generic LLMs"
```

---

### Task 6: 博客代理

**Files:**
- Create: `AImyhome/server/api/agent/role-models.get.ts`
- Modify: `AImyhome/server/api/agent/role-cards.get.ts`
- Modify: `AImyhome/server/api/agent/role-cards.post.ts`
- Modify: `AImyhome/server/api/agent/role-cards/[id].put.ts`
- Modify: `AImyhome/server/api/conversations/index.get.ts`
- Modify: `AImyhome/server/api/conversations/index.post.ts`

**Interfaces:**
- Produces: 所有代理透传 `audience` 查询参数或 body 字段。

- [x] **Step 1: 写/改代理**

`role-models.get.ts`：

```ts
export default defineEventHandler(async (event) => {
  const agentBase = (process.env.AGENT_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
  const auth = getHeader(event, 'authorization')
  if (!auth) throw createError({ statusCode: 401, statusMessage: '未登录' })
  const audience = getQuery(event).audience === 'adult' ? 'adult' : 'general'
  try {
    return await $fetch(`${agentBase}/api/role-models?audience=${audience}`, {
      headers: { Authorization: auth }, timeout: 8000,
    })
  } catch (e: any) {
    throw createError({ statusCode: e?.response?.status || 502, statusMessage: 'Role models unavailable' })
  }
})
```

`role-cards.get.ts` 透传 `audience` 查询参数；`role-cards.post.ts` /
`[id].put.ts` 直接透传 body（body 里已有 audience）。

`conversations/index.get.ts` 追加 `audience` 查询参数；
`index.post.ts` body 原样透传（已含 audience）。

- [x] **Step 2: 构建检查**

Run: `cd AImyhome && npm run build`
Expected: 构建成功（此时代码尚未接 UI，代理可先通过）

- [x] **Step 3: 提交**

```bash
git add server/api/agent/role-models.get.ts server/api/agent/role-cards.get.ts server/api/agent/role-cards.post.ts server/api/agent/role-cards/[id].put.ts server/api/conversations/index.get.ts server/api/conversations/index.post.ts
git commit -m "feat: proxy role audience parameters"
```

---

### Task 7: ChatPanel 分 audience

**Files:**
- Modify: `AImyhome/components/agent/ChatPanel.vue`
- Test: 浏览器 CDP（Task 9）

**Interfaces:**
- 新增 prop：`audience?: 'general' | 'adult'`（默认 `general`）
- `isAdultRole = mode==='role' && audience==='adult'`
- 全年龄模型列表 `roleModels`；成人向继续 `cardModels`

- [x] **Step 1: 加 prop 与状态**

```ts
const props = withDefaults(defineProps<{
  mode?: 'chat' | 'role'
  audience?: 'general' | 'adult'
}>(), { mode: 'chat', audience: 'general' })
const isRoleMode = computed(() => props.mode === 'role')
const isAdultRole = computed(() => isRoleMode.value && props.audience === 'adult')
const conversationAudience = computed(() => isRoleMode.value ? props.audience : 'general')
```

新增 `roleModels`（接口 `{id,name,description,available?}`）与 `fetchRoleModels()`：
- `isAdultRole` → 请求 `/api/agent/card-models`，写入 `cardModels`
- 否则 → 请求 `/api/agent/role-models?audience=general`，写入 `roleModels`

- [x] **Step 2: 模型下拉**

模板条件改成：

```vue
<div v-if="isRoleMode ? (isAdultRole ? cardModels.length > 0 : roleModels.length > 0) : models.length > 1">
```

角色卡 chips 两个 audience 都显示；模型列表分支：

```vue
<template v-if="isAdultRole">
  <!-- 现有 cardModels 按钮，selectedModel === `dzmm:${m.id}` -->
</template>
<template v-else>
  <button v-for="m in roleModels" :key="m.id" @click="selectModel(m.id)">
    <div>{{ m.name }}</div>
    <div>{{ m.description }}</div>
  </button>
</template>
```

- [x] **Step 3: 会话与卡片请求带 audience**

`refreshConversations` / `newConversation` 增加 `audience=${conversationAudience.value}`；
`fetchRoleCards` 请求 `/api/agent/role-cards?audience=${props.audience}`；
`localStorage` 分 key：

```ts
const modelKey = computed(() => isRoleMode.value
  ? `agent-model-role-${props.audience}`
  : 'agent-model-chat')
const cardKey = computed(() => `agent-card-${props.audience}`)
```

旧 `agent-model-role` / `agent-card` 只在 `isAdultRole` 时作为兼容回退。

- [x] **Step 4: 角色卡表单**

`emptyCardForm` 增加 `reply_style: 'concise'`、`style_prompt: ''`；
`RoleCard` 接口加 `audience/reply_style/style_prompt`；
`openCard` 预填；
模板在 `!isAdultRole` 时渲染风格下拉和自定义输入框；
`saveCard` 提交 `{...cardForm, audience: props.audience}`。

- [x] **Step 5: 发送/重生成/版本**

把 `selectedModel.startsWith('dzmm:')` 的角色判断统一改成：

```ts
function isRoleCardModel(id: string) {
  return id.startsWith('dzmm:') || id.startsWith('rp:')
}
```

`send()` 开场白、`cardId`、`regenerate`、`canRegenerateMsg`、`fetchVersions`
全部用这个函数；`fetchCardModels()` 只在 `isAdultRole` 时刷新。

- [x] **Step 6: 构建**

Run: `npm run build`
Expected: PASS

- [x] **Step 7: 提交**

```bash
git add components/agent/ChatPanel.vue
git commit -m "feat: support general and adult role audiences in chat panel"
```

---

### Task 8: 虚拟角色页切换

**Files:**
- Modify: `AImyhome/pages/virtual-role.vue`
- Test: 浏览器 CDP（Task 9）

**Interfaces:**
- `audience` ref；lucas 默认 `adult`（可用 localStorage `agent-role-audience` 记住），
  非 lucas 强制 `general`。

- [x] **Step 1: 页面状态**

```vue
<template>
  <AppShell>
    <template #sidebar><AvatarCard /></template>
    <div class="space-y-3">
      <div v-if="isLucas" class="flex gap-1">
        <button :class="audience === 'general' ? active : ''" @click="setAudience('general')">全年龄</button>
        <button :class="audience === 'adult' ? active : ''" @click="setAudience('adult')">成人向</button>
      </div>
      <ChatPanel :key="audience" mode="role" :audience="audience" />
    </div>
  </AppShell>
</template>
```

脚本：

```ts
const { user, restore } = useAgentAuth()
const audience = ref<'general' | 'adult'>('general')
const isLucas = computed(() => user.value?.username === 'lucas')

onMounted(() => {
  restore()
  if (isLucas.value) {
    audience.value = localStorage.getItem('agent-role-audience') === 'general' ? 'general' : 'adult'
  }
})
watch(user, (u) => {
  if (u?.username !== 'lucas') audience.value = 'general'
})
function setAudience(v: 'general' | 'adult') {
  audience.value = v
  localStorage.setItem('agent-role-audience', v)
}
```

- [x] **Step 2: 构建**

Run: `npm run build`
Expected: PASS

- [x] **Step 3: 提交**

```bash
git add pages/virtual-role.vue
git commit -m "feat: add general/adult switch to virtual role page"
```

---

### Task 9: 真库迁移脚本与全量验证

**Files:**
- Create: `aimyhome-agent/scripts/role_audience_check.py`
- Test: `aimyhome-agent/tests/...` 全量

- [x] **Step 1: 真库脚本**

脚本连接生产库（隧道），验证：

```python
# 1. conversations 24/26 audience=adult, chat 4 audience=general
# 2. role_cards 艾琳 audience=adult, reply_style=immersive
# 3. role_usage 表存在
# 4. 创建临时 general 会话/卡，验证列表隔离，删除临时数据
```

- [x] **Step 2: 运行**

Run: `uv run pytest -q`
Expected: 全部 PASS

Run: `PYTHONPATH=. uv run python scripts/role_audience_check.py`
Expected: 全部通过

- [x] **Step 3: 构建**

Run: `cd AImyhome && NITRO_PRESET=node-server npm run build`
Expected: exit 0

- [x] **Step 4: 本地 CDP**

启动本地 Agent + 博客，用 headless Chrome 验证：
- 非 lucas 只看到全年龄；lucas 看到两个
- 全年龄模型 GLM/豆包；lucas 额外 DeepSeek；成人向 DZMM
- 角色卡风格选择、开场白、重新生成、版本
- 会话/卡片隔离；50 条限额（第 51 条 429）

- [x] **Step 5: 提交**

```bash
git add scripts/role_audience_check.py
git commit -m "test: add role audience real-db check"
```

---

### Task 10: 版本文档与部署

**Files:**
- Create: `AImyhome/docs/PRD-v1.3.0.md`
- Modify: `AImyhome/docs/README.md`, `AImyhome/CLAUDE.md`, `AImyhome/docs/ARCHITECTURE.md`
- Modify: `aimyhome-agent/PLAN.md`
- Create: `AImyhome/devlog/2026-12-07.md`

- [x] **Step 1: 文档**

记录：双模块、模型清单、限额、角色卡 audience/style、迁移结果、
GLM-5.3 `reasoning_effort: low`、DZMM 成人向仅 lucas。

- [x] **Step 2: 部署**

- Agent: commit + push，服务器 `scripts/deploy.sh` 或 cron
- Blog: `deploy/deploy-blog.sh`
- 线上 CDP 回归（桌面 + 390×844）

- [x] **Step 3: 提交**

```bash
git add docs/PRD-v1.3.0.md docs/README.md CLAUDE.md docs/ARCHITECTURE.md devlog/2026-12-07.md
git commit -m "docs: v1.3.0 role chat audience modules"
```

## Self-Review

- [x] Spec 第 3 节模型路由 → Task 2/5
- [x] Spec 第 4 节角色卡字段/提示词 → Task 1/2/7
- [x] Spec 第 5 节会话 audience → Task 1/4/5
- [x] Spec 第 6 节限额 → Task 3/5
- [x] Spec 第 7 节前端 → Task 7/8
- [x] Spec 第 9 节验收 → Task 9
- [x] 文档/部署 → Task 10
