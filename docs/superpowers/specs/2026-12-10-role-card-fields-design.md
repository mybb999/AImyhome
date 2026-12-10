# 角色卡可填项扩展设计（v1.4.0）

## 目标

把角色卡从 6 个 DZMM 原生字段扩展为「基础 + 高级」可填项，
支持角色形象、背景、世界观、场景、关系、语气、示例对话和边界，
让全年龄通用模型和 DZMM 成人向都能更稳定地塑造人物。

原则：

- **可填项优先**：输入框始终可手填；预设标签只是快捷插入。
- 每个字段都有 placeholder 示例和 `?` 气泡说明。
- 不填的字段不拼进提示词，避免空段落。
- 高级字段折叠，基础字段保持轻量。
- DZMM 只接收 6 个原生字段；高级字段合并进 `description` / `system_prompt`。

## 字段

### 基础（默认展开）

| 字段 | 类型 | 说明 |
|------|------|------|
| `name` | 手填 | 角色名，必填 |
| `identity` | 手填 + 预设 | 身份/定位，如御姐、学生、教师 |
| `description` | 手填 | 背景故事，现有字段 |
| `personality` | 手填 + 预设 | 性格，现有字段 |
| `scenario` | 手填 + 预设 | 当前场景，现有字段 |
| `first_message` | 手填 | 主开场白，必填 |

### 高级（折叠）

| 字段 | 类型 | 说明 |
|------|------|------|
| `appearance` | 手填 | 外貌、穿着、体态、标志物 |
| `world_setting` | 手填 | 世界观、时代、地点、规则 |
| `keywords` | 手填 | 其他关键词，逗号/顿号分隔 |
| `relationship` | 手填 + 预设 | 与用户的关系 |
| `user_persona` | 手填 | 用户设定 |
| `speech_style` | 手填 + 预设 | 语气覆盖；不填则跟随角色定义 |
| `example_dialogue` | 手填 | 2–3 轮示例对话 |
| `boundaries` | 手填 | 禁止事项，防止出戏/越界 |
| `alternate_greetings` | 手填 | 备选开场白，每行一条 |
| `system_prompt` | 手填 | 其他补充指令，现有字段 |

现有 `audience`、`reply_style`、`style_prompt` 保留：

- `reply_style` 控制回复长短/叙事方式（简洁/沉浸/自定义）
- `speech_style` 控制角色语气（御姐/可爱/毒舌）
- `style_prompt` 仍是自定义回复格式

### 预设标签

预设只插入文本，不替代输入：

- 身份：御姐、萝莉、学生、教师、护士、上司、邻居、青梅竹马、姐姐、妹妹、人妻、侦探、偶像
- 性格：高冷、傲娇、温柔、腹黑、病娇、三无、元气、毒舌、天然呆、认真、慵懒、占有欲
- 场景：校园、职场、奇幻、科幻、古风、现代都市、末日
- 关系：恋人、暧昧、朋友、青梅竹马、师生、主仆、同事、陌生人
- 语气：冷淡、可爱、慵懒、毒舌、敬语、软萌、成熟

## 提示词

`build_role_system_prompt` 按非空字段拼：

```text
你正在扮演「{name}」。

【身份】
{identity}

【角色背景】
{description}

【外貌】
{appearance}

【性格】
{personality}

【场景】
{scenario}

【世界观】
{world_setting}

【关键词】
{keywords}

【与用户的关系】
{relationship}

【用户设定】
{user_persona}

【补充设定】
{system_prompt}

【边界】
{boundaries}

【示例对话】
{example_dialogue}

【规则】
- 全年龄内容
- 不出戏、不替用户行动、不解释 AI

【回复风格】
{reply_style 模板 / style_prompt}

【说话风格】
{speech_style，仅非空时}
```

`speech_style` 为空时不出现，由模型根据身份/性格自行推导；
填写后作为覆盖，例如“御姐但语气偏可爱”。

## 开场白

- `first_message` 主开场白。
- `alternate_greetings` 每行一条备选。
- 前端新建会话时从「主 + 备选」随机选一条显示，并把选中的文本作为
  `opening_message` 发给 Agent。
- Agent 只在空白历史 + 该卡属于当前用户时使用 `opening_message`；
  DZMM 路径把选中的开场白作为 `card.first_message` 发送。
- 非空白会话不使用开场白。

## DZMM 映射

```python
description = join([
    description, identity, appearance, world_setting,
    relationship, user_persona, keywords,
])
system_prompt = join([system_prompt, boundaries, example_dialogue, speech_style])
first_message = opening_message or first_message
```

`personality` / `scenario` 保持原值。合并后的文本截断到 4000 字，
避免超过 DZMM 字段上限。DZMM 是否完全遵循高级字段需实测；
不遵循时也不影响全年龄路径。

## 数据与校验

`role_cards` 新增字段，全部 `TEXT NOT NULL DEFAULT ''`：

`identity`、`appearance`、`world_setting`、`keywords`、`relationship`、
`user_persona`、`speech_style`、`example_dialogue`、`boundaries`、
`alternate_greetings`。

上限：

- identity 200
- appearance / world_setting / example_dialogue 3000
- keywords / relationship / speech_style / boundaries 1000
- user_persona 1500
- alternate_greetings 3000（最多 5 行，每行 500）

现有卡迁移：新字段默认空，原有 6 字段不变。

## UI

- 新增 `RoleCardField.vue`：label + `?` 气泡 + placeholder + 可选预设 chips。
- 基础字段始终显示；高级字段放在 `<details>` 折叠区。
- 每个字段下不写长说明，说明放在 `?` 气泡里。
- 预设 chips 点击后插入文本；再次点击不重复插入。
- 移动端点击 `?` 显示气泡，点空白/再次点击关闭。
- 提示文案示例见 PRD v1.4.0。

## 验收

1. 角色卡表单基础/高级字段可填、可保存、可重新打开回填。
2. 预设 chips 能插入文本，用户仍可自由编辑。
3. 每个字段有 placeholder 和 `?` 说明。
4. 全年龄提示词只包含非空字段，背景/身份/性格/场景/关系/语气均生效。
5. 备选开场白可在新会话随机显示，并写入历史。
6. DZMM 卡仍能创建/编辑/对话；高级字段合并进 6 个原生字段。
7. 现有艾琳卡数据不丢，之前行为不变。
8. pytest、构建、真库检查、本地/线上 CDP 通过。

## 非目标

- 不做角色卡导入/导出（酒馆 JSON/PNG）
- 不做提示词预览页面（后续）
- 不做关键词冲突自动裁决；预设只是文本插入
- 不改变全年龄/成人向权限和额度
