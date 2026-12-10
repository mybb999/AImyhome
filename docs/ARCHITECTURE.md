# 技术架构说明

## 技术栈

| 层面 | 选型 | 说明 |
|------|------|------|
| 框架 | Nuxt 3 | Vue 3 全栈框架，支持 SSR |
| 样式 | Tailwind CSS | 原子化 CSS，Midnight Slate 主题定制 |
| 字体 | Geist | 自托管 woff2（public/fonts），不依赖 Google Fonts |
| 动效 | Vue Transition + Tailwind | 0kb 额外体积，纯原生 |
| 内容 | @nuxt/content | Markdown 博客渲染 + 代码高亮 |
| 留言 | Twikoo | 自建 Docker（2.0.17，LokiJS），同源 /api/twikoo 代理 |
| AI Agent | 智谱 GLM-4-Flash | LLM 对话，OpenAI 兼容 API |
| Markdown 渲染 | markdown-it | 轻量 Markdown → HTML（Agent 回复） |
| 部署 | 腾讯云 + Nginx | `106.55.76.235`，PM2；Vercel 保留预览/回滚 |
| 语言 | TypeScript | 全项目类型安全 |

## 项目结构

```
AImyhome/
├── app.vue                    # 应用入口
├── nuxt.config.ts             # Nuxt 配置
├── tailwind.config.ts         # Tailwind + Midnight Slate Token
├── CLAUDE.md                  # 项目开发指引
├── vercel.json                # Vercel 预览/回滚配置
│
├── layouts/
│   └── default.vue            # 全局布局（PC左固定+右滚动 / Mobile垂直）
│
├── pages/
│   ├── index.vue              # 首页（名片区 + 博客列表 + 留言板）
│   ├── ai-agent.vue           # 聊天工具（普通模型）
│   ├── virtual-role.vue       # 虚拟角色对话（角色卡）
│   └── blog/
│       └── [slug].vue         # 博客详情页（目录 + 正文）
│
├── components/
│   ├── home/                  # 首页组件
│   │   ├── AvatarCard.vue         # 聚合名片区（组合以下子组件）
│   │   ├── StatusBadge.vue        # 脉冲动画求职状态标签
│   │   ├── SocialLinks.vue        # 社交链接
│   │   └── SkillTree.vue          # 技能树卡片
│   ├── blog/                  # 博客组件
│   │   ├── BlogCard.vue           # 文章卡片
│   │   ├── BlogContent.vue        # Markdown 正文渲染
│   │   ├── BlogToc.vue            # 文章目录 + Scrollspy
│   │   └── BlogSidebar.vue        # 博客侧栏
│   ├── agent/                 # AI Agent 组件
│   │   ├── ChatPanel.vue          # 聊天面板（mode=chat / role；消息 + 流式逻辑）
│   │   └── ChatMessage.vue        # 单条消息气泡（Markdown 渲染）
│   └── shared/                # 共用组件
│       ├── BlogList.vue           # 文章列表（含骨架屏/空状态/动画）
│       ├── Guestbook.vue          # Twikoo 留言板（懒加载）
│       └── ResumeButton.vue       # PDF 下载按钮
│
├── server/
│   └── api/
│       ├── blog.ts            # 博客列表/详情 API
│       └── agent.post.ts     # AI Agent API（LLM 转发代理，流式 SSE）
│
├── content/
│   └── blog/                  # Markdown 博客文章
│
├── types/
│   └── blog.ts                # 博客类型定义
│
├── assets/
│   └── css/
│       └── main.css           # 全局样式 + Tailwind 层
│
├── public/                    # 静态资源（头像、简历 PDF 等）
│
├── docs/                      # 项目标准文档
│   ├── README.md              # 文档索引
│   ├── PRD-v1.4.0.md          # 需求规格 v1.4.0（角色卡可填项扩展）
│   ├── PRD-v1.3.0.md          # 需求规格 v1.3.0（全年龄/成人向）
│   ├── PRD-v1.2.0.md          # 需求规格 v1.2.0（虚拟角色对话）
│   ├── PRD-v1.1.0.md          # 需求规格 v1.1.0
│   ├── PRD-v1.0.0.md          # 需求规格 v1.0.0
│   ├── DESIGN.md              # Midnight Slate 设计规范
│   └── ARCHITECTURE.md        # 本文档
│
└── devlog/                    # 开发日志
    ├── TEMPLATE.md            # 日志模板
    └── YYYY-MM-DD.md          # 每日日志
```

## 数据流

```
Markdown 文件 ──→ server/api/blog.ts ──→ BlogList (首页列表)
                    │
                    └──→ BlogContent (详情页渲染)

Twikoo（浏览器）──→ /api/twikoo ──→ 自建 tkserver（127.0.0.1:8080，LokiJS）

浏览器 (ChatPanel.vue, mode=chat|role) ──→ server/api/agent.post.ts ──→ Python Agent
        ▲                                                                  │
        └────────────────────── SSE 流式响应 ──────────────────────────────┘

会话记录:conversations.mode = chat | role;conversations.audience = general | adult
  - 聊天工具只读 chat;虚拟角色对话按角色模块读 role + audience
  - /api/conversations?mode=...&audience=... 过滤;新建时传 mode + audience
  - /api/agent 校验模型类型与会话 mode/audience 一致
```

## 虚拟角色对话（v1.3.0）

- 页面:`pages/virtual-role.vue`,顶部导航「虚拟角色对话」
- `ChatPanel` 通过 `mode` + `audience` 复用同一套聊天壳:
  - `chat`:普通模型,无角色卡入口
  - `role + general`:GLM-5.3 Flash / 豆包 / DeepSeek(仅 lucas),
    角色卡回复风格生效,非 lucas 每天 50 条
  - `role + adult`:DZMM 模型,仅 lucas;角色卡回复风格不生效
- 角色卡按 `role_cards.audience` 隔离;现有「艾琳」归入 adult
- 会话按 `(mode, audience)` 隔离,各自有主会话;
  现有 24、26 归入 adult,全年龄主会话首次进入自动创建
- 登录态复用 `useAgentAuth` 的 `localStorage`(`agent-token` / `agent-user`),
  两个模块账号互通

## 渲染策略

- 首页 `/`：静态生成（SSG），预渲染 HTML
- AI Agent 页 `/ai-agent`：CSR 客户端渲染（纯交互式聊天，无需 SEO）
- 详情页 `/blog/:slug`：SSR 服务端渲染，SEO 友好
- API `/api/blog`：Nitro 服务端处理，返回 JSON
- API `/api/agent`：Nitro 服务端处理，SSE 流式转发 LLM 响应

## AI Agent 架构

```
┌─ 浏览器 ─────────────────────────────────────────────┐
│  pages/ai-agent.vue                                   │
│  └─ components/agent/ChatPanel.vue                    │
│     ├─ 消息列表（v-for ChatMessage）                  │
│     │  └─ components/agent/ChatMessage.vue            │
│     │     └─ markdown-it 渲染 Markdown                 │
│     ├─ 流式逐字输出（fetch + ReadableStream）         │
│     └─ 输入框 + 发送按钮                              │
│         │                                              │
│         │  POST /api/agent  { messages[] }             │
└─────────┼──────────────────────────────────────────────┘
          │
┌─────────┼──────────────────────────────────────────────┐
│  Nitro Server                                          │
│  server/api/agent.post.ts                              │
│  1. 接收 messages[]                                    │
│  2. 拼接 system prompt（定义 AI 助手角色）             │
│  3. POST → 智谱 GLM API，stream: true                  │
│  4. SSE 逐块转发 LLM 响应到浏览器                      │
└────────────────────────────────────────────────────────┘
          │
          ▼
  智谱 GLM API (glm-4.7-flash)
```

### Agent 关键设计决策

| 决策 | 选择 | 理由 |
|------|------|------|
| LLM 模型 | 智谱 GLM-4.7-Flash | 最新免费模型（2026-01 发布），200K 上下文，OpenAI 兼容格式 |
| 对话持久化 | 无（浏览器内存） | v1.0 最小可用，后续可加 localStorage/SQLite |
| 流式渲染 | SSE (Server-Sent Events) | Nuxt/Nitro 原生支持 ReadableStream |
| API Key 安全 | 仅服务端 | `.env` 存储，前端不可见 |
| 工具调用 | 暂无 | 纯文本对话，后续可扩展 |
| 超时限制 | Node 服务无 60s 限制 | 已迁到腾讯云 node-server，Vercel maxDuration 不再适用 |
