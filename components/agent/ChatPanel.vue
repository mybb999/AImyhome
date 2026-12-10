<template>
  <div class="card flex flex-col lg:flex-row h-[calc(100dvh-8.5rem)] lg:h-[calc(100vh-10rem)] relative overflow-hidden">
    <!-- ── 会话侧栏(M3.2):登录用户有会话列表;游客显示登录表单 ── -->
    <!-- 注意:aside 本身不滚 —— 滚动只发生在中间的会话列表区,
         这样顶部「新会话」和底部用户区(用户卡/退出)始终固定 -->
    <!-- -ml-5 + w-[228px]:.card 自带 20px 内边距,会把侧栏整体右推,
         视觉上「左边距 30px、右边距 10px」不居中。负外边距抵消这 20px、
         宽度补回来 —— 右边框线和聊天区纹丝不动,内容真正居中 -->
    <aside class="w-full max-h-[42%] lg:max-h-none lg:w-[228px] shrink-0 lg:-ml-5 border-b lg:border-b-0 lg:border-r border-brand-border flex flex-col">
      <!-- 登录态就绪前(首屏 JS 未加载完)不渲染内容:否则会先闪一下登录表单 -->
      <div v-if="!authReady" class="flex-1" />
      <template v-else-if="authUser">
        <!-- 新建会话按钮(顶部主操作) -->
        <div class="p-2.5 shrink-0">
          <button
            class="w-full py-2 rounded-lg text-body-sm font-medium bg-brand-accent/10 text-brand-accent
                   border border-brand-accent/30 hover:bg-brand-accent/20 transition-colors
                   flex items-center justify-center gap-1.5"
            :disabled="isStreaming"
            @click="newConversation"
          >
            <span class="text-body-md leading-none">＋</span> 新会话
          </button>
        </div>

        <!-- 会话列表(豆包式:主会话置顶 📌,分支对话排在下面)。
             点哪条切哪条,当前高亮。这是唯一滚动的区域(flex-1 + overflow-y-auto) -->
        <div class="flex-1 px-2 pb-2 space-y-0.5 overflow-y-auto sidebar-scroll">
          <button
            v-for="c in conversations"
            :key="c.id"
            class="w-full text-center px-3 py-2 rounded-lg text-body-sm transition-colors truncate flex items-center justify-center gap-1 group"
            :class="currentConversationId === c.id
              ? 'bg-brand-accent/15 text-brand-accent font-medium'
              : 'text-on-surface-variant hover:bg-surface-high/50 hover:text-on-surface'"
            @click="selectConversation(c.id)"
          >
            <!-- 主会话标记:置顶 + 不可删(后端也拦);分支可删 -->
            <span v-if="c.is_main" class="shrink-0 text-label-sm" title="主对话">📌</span>
            <!-- 主对话永远叫「主对话」,不看库里标题(用户 2026-10-14 定);分支才显示标题 -->
            <span class="truncate">{{ c.is_main ? '主对话' : (c.title || '新会话') }}</span>
            <span
              v-if="!c.is_main"
              class="opacity-0 group-hover:opacity-100 text-on-surface-variant/50 hover:text-red-400 shrink-0"
              title="删除会话"
              @click.stop="removeConversation(c.id)"
            >✕</span>
          </button>
          <p v-if="conversations.length === 0" class="px-3 py-2 text-label-sm text-on-surface-variant/50 text-center">
            还没有会话,点「新会话」开始
          </p>
        </div>

        <!-- 底部用户区:用户卡(或改密码表单)+ 操作行,沉在侧栏底部,整体居中 -->
        <div class="shrink-0">
          <!-- 分隔线:两端留白居中,不贴边 -->
          <div class="border-t border-brand-border mx-3" />
          <div class="p-3 pb-2">
            <template v-if="!showChangePwd">
              <!-- 用户卡:竖排居中(头像/用户名/剩余积分)+ 操作行 -->
              <div class="flex flex-col items-center text-center">
                <div class="w-9 h-9 rounded-full bg-brand-accent/15 text-brand-accent flex items-center justify-center
                            text-body-md font-semibold">
                  {{ authUser.username.slice(0, 1).toUpperCase() }}
                </div>
                <div class="mt-1.5 text-body-sm font-medium text-on-surface truncate max-w-full">
                  {{ authUser.username }}
                </div>
                <!-- 剩余积分:豆包取火山账户实时余额换算(1 积分 = 0.001 元);
                     智谱 GLM-4.7-Flash 免费 → 显示「免费」;查询失败显示「—」 -->
                <div class="mt-0.5 text-label-sm text-on-surface-variant/60">
                  剩余积分 {{ creditMain }}<span v-if="creditSub" class="ml-1">（{{ creditSub }}）</span>
                </div>
              </div>
            </template>
            <template v-else>
              <!-- 改密码表单:旧密码证明本人 → 新密码覆盖 -->
              <p class="text-body-sm font-medium text-on-surface mb-2 text-center">修改密码</p>
              <form class="space-y-2" @submit.prevent="handleChangePassword">
                <input v-model="pwdForm.oldPassword" type="password" placeholder="旧密码"
                  class="w-full rounded-lg px-3 py-2 text-body-sm bg-brand-bg border border-brand-border text-on-surface
                         placeholder-on-surface-variant focus:outline-none focus:border-brand-accent/50" />
                <input v-model="pwdForm.newPassword" type="password" placeholder="新密码(至少 6 位)"
                  class="w-full rounded-lg px-3 py-2 text-body-sm bg-brand-bg border border-brand-border text-on-surface
                         placeholder-on-surface-variant focus:outline-none focus:border-brand-accent/50" />
                <p v-if="pwdMsg" class="text-label-sm text-center" :class="pwdOk ? 'text-green-400' : 'text-red-400'">{{ pwdMsg }}</p>
                <div class="flex gap-2">
                  <button type="submit" :disabled="pwdLoading"
                    class="flex-1 py-1.5 rounded-lg text-body-sm font-medium bg-brand-accent text-on-primary
                           hover:bg-brand-accent-strong disabled:opacity-40 transition-colors">
                    {{ pwdLoading ? '提交中…' : '提交' }}
                  </button>
                  <button type="button"
                    class="px-3 py-1.5 rounded-lg text-body-sm text-on-surface-variant hover:bg-surface-high/50 transition-colors"
                    @click="showChangePwd = false; pwdMsg = ''">
                    取消
                  </button>
                </div>
              </form>
            </template>
          </div>
          <div class="px-2.5 pb-2.5 flex items-center justify-center gap-2">
            <button
              class="flex-1 py-1.5 rounded-lg text-body-sm text-on-surface-variant
                     hover:text-on-surface hover:bg-surface-high/50 transition-colors"
              @click="showChangePwd = true"
            >
              改密码
            </button>
            <button
              class="flex-1 py-1.5 rounded-lg text-body-sm text-on-surface-variant
                     hover:text-on-surface hover:bg-surface-high/50 transition-colors"
              @click="handleLogout"
            >
              退出登录
            </button>
          </div>
        </div>
      </template>

      <template v-else>
        <!-- 未登录:登录表单(注册入口已关闭 2026-10-19,前后端都关:
             只藏按钮挡不住 XSS 注入,后端 /api/auth/register 也返回 403) -->
        <div class="p-3 flex-1 overflow-y-auto">
          <p class="text-body-sm font-medium text-on-surface text-center">会员</p>

          <form class="mt-3 space-y-2" @submit.prevent="handleAuthSubmit">
            <input v-model="authForm.username" type="text" placeholder="用户名"
              class="w-full rounded-lg px-3 py-2 text-body-sm bg-brand-bg border border-brand-border text-on-surface
                     placeholder-on-surface-variant focus:outline-none focus:border-brand-accent/50" />
            <input v-model="authForm.password" type="password" placeholder="密码"
              class="w-full rounded-lg px-3 py-2 text-body-sm bg-brand-bg border border-brand-border text-on-surface
                     placeholder-on-surface-variant focus:outline-none focus:border-brand-accent/50" />
            <p v-if="authError" class="text-label-sm text-red-400">{{ authError }}</p>
            <button type="submit" :disabled="authLoading"
              class="w-full py-2 rounded-lg text-body-sm font-semibold bg-brand-accent text-on-primary
                     hover:bg-brand-accent-strong disabled:opacity-40 transition-all">
              {{ authLoading ? '请稍候…' : '登录' }}
            </button>
          </form>
        </div>
      </template>
    </aside>

    <!-- ── 右侧对话区 ── -->
    <div class="flex-1 flex flex-col min-w-0 min-h-0">
      <!-- ── Header ── -->
      <div class="flex flex-wrap items-center justify-between gap-2 pb-3 lg:pb-4 border-b border-brand-border shrink-0 px-3 lg:px-4 pt-3 lg:pt-4">
        <div class="min-w-0">
          <h1 class="text-headline-md lg:text-headline-lg text-on-surface flex items-center gap-2 lg:gap-3 whitespace-nowrap">
            {{ isRoleMode ? '🎭 虚拟角色对话' : '🤖 聊天工具' }}
          </h1>
          <p class="hidden lg:block mt-1 text-body-md text-on-surface-variant">
            {{ isRoleMode ? '角色卡 · 情景对话' : 'AI 驱动 · 智能助手' }}
          </p>
          <div v-if="isRoleMode && authUser?.username === 'lucas'"
            class="mt-1.5 inline-flex rounded-lg border border-brand-border p-0.5">
            <button
              class="px-3 py-1 rounded-md text-label-sm transition-colors"
              :class="effectiveAudience === 'general'
                ? 'bg-brand-accent/15 text-brand-accent font-medium'
                : 'text-on-surface-variant hover:text-on-surface'"
              @click="emit('update:audience', 'general')"
            >全年龄</button>
            <button
              class="px-3 py-1 rounded-md text-label-sm transition-colors"
              :class="effectiveAudience === 'adult'
                ? 'bg-brand-accent/15 text-brand-accent font-medium'
                : 'text-on-surface-variant hover:text-on-surface'"
              @click="emit('update:audience', 'adult')"
            >成人向</button>
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <!-- Model selector:聊天工具=普通模型;虚拟角色=角色卡 + 角色卡模型 -->
          <div v-if="isRoleMode ? (isAdultRole ? cardModels.length > 0 : roleModels.length > 0) : models.length > 1" class="relative">
            <button
              class="chip cursor-pointer hover:bg-surface-high/50 transition-colors whitespace-nowrap"
              :disabled="isStreaming"
              :title="isStreaming ? '回复生成中，暂不可切换' : '切换模型'"
              @click="showModelMenu = !showModelMenu"
            >
              <span class="status-dot" />
              <span>{{ currentModelName }}</span>
              <span v-if="isRoleMode && isRoleCardModel(selectedModel) && currentCardName"
                class="text-label-sm text-on-surface-variant/60">· {{ currentCardName }}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
            <div v-if="showModelMenu" class="fixed inset-0 z-10" @click="showModelMenu = false" />
            <div v-if="showModelMenu" class="absolute right-0 top-full mt-2 w-64 card p-2 z-20 space-y-1">
              <!-- 聊天工具:普通模型 -->
              <template v-if="!isRoleMode">
                <button
                  v-for="m in models"
                  :key="m.id"
                  class="w-full text-left px-3 py-2 rounded-lg text-body-md transition-colors"
                  :class="selectedModel === m.id
                    ? 'text-brand-accent bg-brand-accent/10'
                    : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-high/50'"
                  @click="selectModel(m.id)"
                >
                  <div class="font-medium">{{ m.name }}</div>
                  <div class="text-label-sm text-on-surface-variant/60">{{ m.description }}</div>
                </button>
              </template>

              <!-- 虚拟角色:角色卡 + 角色卡模型 -->
              <template v-else>
                <div class="px-2 pt-1 pb-1 text-label-sm text-on-surface-variant/60">角色卡</div>
                <div class="flex flex-wrap gap-1 px-1 pb-2">
                  <button
                    v-for="c in roleCards"
                    :key="c.id"
                    class="chip text-label-sm"
                    :class="selectedCardId === c.id
                      ? 'bg-brand-accent/15 text-brand-accent'
                      : 'hover:bg-surface-high/50'"
                    @click="openCard(c)"
                  >
                    {{ c.name }}
                  </button>
                  <button class="chip text-label-sm hover:bg-surface-high/50" @click="openNewCard">
                    ＋ 新建
                  </button>
                </div>
                <div v-if="!roleCards.length" class="px-2 pb-1 text-label-sm text-on-surface-variant/60">
                  还没有角色卡，先新建一张
                </div>
                <div class="border-t border-brand-border my-1" />

                <div v-if="isAdultRole" class="max-h-80 overflow-y-auto space-y-0.5">
                  <button
                    v-for="m in cardModels"
                    :key="m.id"
                    class="w-full text-left px-3 py-1.5 rounded-lg transition-colors"
                    :class="[
                      selectedModel === `dzmm:${m.id}`
                        ? 'text-brand-accent bg-brand-accent/10'
                        : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-high/50',
                      m.available === false ? 'opacity-40 cursor-not-allowed' : '',
                    ]"
                    :disabled="m.available === false"
                    @click="m.available !== false && selectModel(`dzmm:${m.id}`)"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-1.5">
                        <span class="text-body-sm font-medium">{{ m.name }}</span>
                        <span v-if="m.recommended" class="text-label-sm text-brand-accent">推荐</span>
                        <span v-if="m.min_level" class="text-label-sm text-on-surface-variant/50">Lv.{{ m.min_level }}</span>
                      </div>
                      <span v-if="m.available === false" class="text-label-sm text-red-400/80">不可用</span>
                    </div>
                    <div v-if="m.description" class="text-label-sm text-on-surface-variant/70">
                      {{ m.description }}
                    </div>
                    <div class="text-label-sm text-on-surface-variant/60">
                      {{ m.id }}<template v-if="m.context_window"> · {{ Math.round(m.context_window / 1000) }}K</template>
                      <template v-if="m.available === false && m.reason"> · {{ m.reason }}</template>
                    </div>
                    <div v-if="priceText(m) || latencyText(m)" class="text-label-sm text-on-surface-variant/50">
                      {{ priceText(m) }}<template v-if="priceText(m) && latencyText(m)"> · </template>{{ latencyText(m) }}
                    </div>
                  </button>
                </div>
                <div v-else class="max-h-80 overflow-y-auto space-y-0.5">
                  <button
                    v-for="m in roleModels"
                    :key="m.id"
                    class="w-full text-left px-3 py-2 rounded-lg transition-colors"
                    :class="selectedModel === m.id
                      ? 'text-brand-accent bg-brand-accent/10'
                      : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-high/50'"
                    :disabled="m.available === false"
                    @click="m.available !== false && selectModel(m.id)"
                  >
                    <div class="text-body-sm font-medium">{{ m.name }}</div>
                    <div v-if="m.description" class="text-label-sm text-on-surface-variant/70">{{ m.description }}</div>
                  </button>
                </div>
              </template>
            </div>
          </div>
          <span v-else-if="isRoleMode" class="chip text-label-sm text-on-surface-variant/60">
            {{ authUser ? '暂无角色卡模型' : '登录后选择角色卡' }}
          </span>

          <button v-if="messages.length > 0" class="btn-ghost text-body-sm" :disabled="isStreaming" @click="clearChat">
            {{ confirmClear ? '确认清空?' : '清空对话' }}
          </button>
        </div>
      </div>

      <!-- ── Message list ── -->
      <div ref="messagesContainer" class="flex-1 overflow-y-auto py-4 space-y-4 scroll-smooth px-4">
        <!-- Empty state: welcome -->
        <div v-if="messages.length === 0" class="flex flex-col items-center justify-center h-full text-center px-4">
          <div class="text-6xl mb-4">{{ isRoleMode ? '🎭' : '👋' }}</div>
          <p class="text-body-lg text-on-surface font-medium">
            {{ isRoleMode ? '选择角色卡开始对话' : '你好！我是 熊仔 的 AI 助手' }}
          </p>
          <p class="mt-2 text-body-md text-on-surface-variant max-w-md">
            <template v-if="isRoleMode">
              {{ !authUser
                ? '登录后可选择角色卡模型，开始虚拟角色对话。'
                : (roleCards.length
                  ? '先选一张角色卡，再选模型；角色设定会随每轮对话发送给模型。'
                  : '还没有角色卡，先点右上角模型菜单里的「＋ 新建」创建一张。') }}
            </template>
            <template v-else>
              由豆包 / 智谱 / DeepSeek 多模型驱动。我可以聊 Node 全栈、前端开发、Vue、React、TypeScript、可视化等技术话题，有什么想了解的？
            </template>
          </p>
        </div>

        <!-- Messages -->
        <ChatMessage
          v-for="msg in messages"
          :key="msg.id"
          :message="msg"
          :can-regenerate="canRegenerateMsg(msg)"
          @regenerate="regenerate"
          @version-change="(i: number) => switchVersion(msg, i)"
        />

        <!-- Thinking indicator -->
        <div v-if="isThinking && !isStreaming" class="flex gap-3">
          <div class="w-8 h-8 rounded-full flex items-center justify-center shrink-0
                      bg-brand-accent/15 text-brand-accent text-label-md font-semibold">AI</div>
          <div class="px-4 py-3 rounded-lg bg-surface-high rounded-bl-sm">
            <span class="flex gap-1.5">
              <span class="w-2 h-2 rounded-full bg-brand-accent/40 animate-bounce" />
              <span class="w-2 h-2 rounded-full bg-brand-accent/40 animate-bounce" style="animation-delay: 0.1s" />
              <span class="w-2 h-2 rounded-full bg-brand-accent/40 animate-bounce" style="animation-delay: 0.2s" />
            </span>
          </div>
        </div>

        <!-- Error banner -->
        <div v-if="errorMessage"
          class="flex items-center gap-2 px-4 py-3 rounded-lg bg-red-500/10 text-red-400 text-body-md">
          <span>⚠️</span>
          <span>{{ errorMessage }}</span>
          <span v-if="models.length > 1" class="text-label-sm text-on-surface-variant/60">可尝试切换模型重试</span>
          <button class="ml-auto text-on-surface-variant hover:text-on-surface transition-colors"
            @click="errorMessage = ''">
            ✕
          </button>
        </div>
      </div>

      <!-- ── Scroll to bottom button ── -->
      <button v-if="showScrollButton" class="absolute bottom-24 left-1/2 -translate-x-1/2 w-10 h-10 rounded-full
               bg-surface-high border border-brand-border
               flex items-center justify-center text-on-surface-variant
               hover:text-on-surface hover:bg-surface-highest transition-all
               animate-fade-in z-10" style="box-shadow: 0 2px 8px rgba(0,0,0,0.3)" @click="scrollToBottom()">
        ↓
      </button>

      <!-- ── Input area ── -->
      <div class="pt-3 border-t border-brand-border shrink-0 px-4 pb-4">
        <!-- 文档上传(仅会员;M4):解析成功挂在当前会话的临时库,直接开问 -->
        <div v-if="authUser && !isRoleMode" class="mb-2 flex items-center gap-2">
          <label class="chip cursor-pointer hover:bg-surface-high/50 transition-colors">
            📄 上传文档
            <input type="file" accept=".pdf,.doc,.docx" class="hidden" :disabled="uploading"
              @change="handleUpload" />
          </label>
          <span v-if="uploading" class="text-label-sm text-on-surface-variant/70">解析中,稍等…</span>
          <span v-else-if="uploadMsg" class="text-label-sm" :class="uploadOk ? 'text-green-400' : 'text-red-400'">
            {{ uploadMsg }}
          </span>
        </div>
        <!-- 记忆治理:上下文过长时提示压缩(手动按钮;超硬上限服务端自动兜底)。
             字数超过 5000 就显示计数(用户能看着它涨到阈值),超阈值再亮按钮;
             压缩反馈(compressMsg)单独算显示条件,压完字数掉下来也还能看到 -->
        <div v-if="!isRoleMode && authUser && (historyChars > 5000 || compressMsg)" class="mb-2 flex items-center gap-2">
          <span v-if="historyChars > 5000" class="text-label-sm text-on-surface-variant/70">📊 上下文 {{ historyChars }} 字</span>
          <button
            v-if="historyChars > historyThreshold"
            class="chip cursor-pointer hover:bg-surface-high/50 transition-colors disabled:opacity-50"
            :disabled="compressing"
            @click="compressContext"
          >
            {{ compressing ? '压缩中…' : '⚠ 压缩上下文' }}
          </button>
          <span v-if="compressMsg" class="text-label-sm text-on-surface-variant/70">{{ compressMsg }}</span>
        </div>
        <div class="flex gap-2">
          <textarea ref="inputEl" v-model="input" class="flex-1 resize-none rounded-lg px-4 py-2.5 text-body-md
                   bg-brand-bg border border-brand-border
                   text-on-surface placeholder-on-surface-variant
                   focus:outline-none focus:border-brand-accent/50 focus:ring-1 focus:ring-brand-accent/20
                   transition-colors duration-150
                   disabled:opacity-50 disabled:cursor-not-allowed" rows="1"
            :placeholder="isRoleMode
              ? (authUser ? '输入你的消息...（Enter 发送，Shift+Enter 换行）' : '登录后开始虚拟角色对话')
              : '输入你的问题...（Enter 发送，Shift+Enter 换行）'"
            :disabled="isStreaming || (isRoleMode && (!authUser || !selectedModel))" @keydown="handleKeydown"
            @input="autoResize" />
          <button class="shrink-0 px-5 py-2.5 rounded-lg font-semibold
                   bg-brand-accent text-on-primary
                   hover:bg-brand-accent-strong
                   disabled:opacity-40 disabled:cursor-not-allowed
                   transition-all duration-200
                   flex items-center gap-2"
            :disabled="isStreaming || !input.trim() || (isRoleMode && (!authUser || !selectedModel))" @click="send">
            <template v-if="isStreaming">
              <span class="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
              <span class="w-1.5 h-1.5 rounded-full bg-current animate-pulse" style="animation-delay: 0.15s" />
            </template>
            <span v-else>发送</span>
          </button>
        </div>
        <p class="mt-1.5 text-label-sm text-on-surface-variant/60">
          Enter 发送 · Shift+Enter 换行 · {{ authUser ? '对话已保存到账号' : '登录后对话不丢失' }}
        </p>
      </div>
    </div>
  </div>

  <!-- ── 新建角色卡弹窗(仅 lucas 能打开,后端同样校验) ── -->
  <div v-if="isRoleMode && showCardForm" class="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-4"
    @click.self="showCardForm = false">
    <div class="w-full max-w-lg card p-5 max-h-[85vh] overflow-y-auto">
      <h3 class="text-headline-md text-on-surface">{{ editingCardId ? '角色卡详情 / 编辑' : '新建角色卡' }}</h3>
      <p class="mt-1 text-label-sm text-on-surface-variant/60">这些设定会随每次对话发给角色卡模型</p>
      <div class="mt-4 space-y-3">
        <RoleCardField v-model="cardForm.name" label="角色名" required :maxlength="40"
          placeholder="例如：艾琳"
          help="角色的名字，会出现在提示词和开场白里。" />
        <RoleCardField v-model="cardForm.identity" label="身份 / 定位" :presets="IDENTITY_PRESETS"
          :maxlength="200" placeholder="例如：御姐、学生、邻居"
          help="角色的社会身份或类型；可点选预设，也可以直接手填。" />
        <RoleCardField v-model="cardForm.description" label="背景故事" required :rows="3" :maxlength="4000"
          placeholder="例如：小时候和你住同一条街，后来搬家失联，最近转学回来"
          help="角色经历过什么、和用户有什么过往。写得越具体，人物越稳。" />
        <RoleCardField v-model="cardForm.personality" label="性格" :presets="PERSONALITY_PRESETS"
          :rows="2" :maxlength="4000" placeholder="例如：外冷内热，嘴硬心软"
          help="角色面对事情时的反应方式；可点选预设，也可以手填。" />
        <RoleCardField v-model="cardForm.scenario" label="场景" :presets="SCENE_PRESETS"
          :rows="2" :maxlength="4000" placeholder="例如：放学后的天文社活动室，窗外在下雨"
          help="当前对话发生的时间、地点和氛围。" />
        <RoleCardField v-model="cardForm.first_message" label="开场白" required :rows="2" :maxlength="4000"
          placeholder="例如：你来了？我还以为你不会来。"
          help="新会话的第一条 AI 消息；下面是可选的备选开场白。" />

        <button type="button"
          class="w-full py-2 rounded-lg border border-brand-border text-label-sm
                 text-on-surface-variant hover:text-brand-accent hover:border-brand-accent/40 transition-colors"
          @click="showAdvancedCardFields = !showAdvancedCardFields">
          {{ showAdvancedCardFields ? '收起高级设定' : '展开高级设定（可选）' }}
        </button>

        <template v-if="showAdvancedCardFields">
          <p class="text-label-sm text-on-surface-variant/60">不填也能用，填得越具体角色越稳。</p>
          <RoleCardField v-model="cardForm.appearance" label="外貌 / 形象" :rows="2" :maxlength="3000"
            placeholder="例如：长发，金丝边眼镜，常穿深色衬衫"
            help="发色、穿着、体态、标志物等外观细节。" />
          <RoleCardField v-model="cardForm.world_setting" label="世界观" :rows="2" :maxlength="3000"
            placeholder="例如：现代都市，存在隐藏的魔法组织"
            help="角色所在世界的时代、地点、规则、势力。" />
          <RoleCardField v-model="cardForm.keywords" label="关键词" :maxlength="1000"
            placeholder="例如：天文、摄影、口是心非、怕黑"
            help="其他想强调的关键词，用逗号或顿号分隔；会拼进提示词。" />
          <RoleCardField v-model="cardForm.relationship" label="与用户的关系" :presets="RELATIONSHIP_PRESETS"
            :maxlength="1000" placeholder="例如：青梅竹马，最近刚重逢"
            help="角色怎么看待用户、两人是什么关系。" />
          <RoleCardField v-model="cardForm.user_persona" label="用户设定" :rows="2" :maxlength="1500"
            placeholder="例如：你是她的同桌，也是天文社成员"
            help="用户在这个世界里是谁；能帮角色保持称呼和关系一致。" />
          <RoleCardField v-model="cardForm.speech_style" label="说话风格 / 口癖" :presets="SPEECH_PRESETS"
            :maxlength="1000" placeholder="例如：御姐但语气偏可爱，偶尔叫他「笨蛋」"
            help="不填则跟随身份/性格；填了会覆盖默认语气。" />
          <RoleCardField v-model="cardForm.example_dialogue" label="示例对话" :rows="3" :maxlength="3000"
            placeholder="用户：你回来了？&#10;角色：……嗯，顺路。"
            help="用 2–3 轮对话锁定语气、称呼和反应方式。" />
          <RoleCardField v-model="cardForm.boundaries" label="边界 / 禁止" :rows="2" :maxlength="1000"
            placeholder="例如：不要替用户做决定；不要主动告白"
            help="角色绝对不能做的事，防止出戏或越界。" />
          <RoleCardField v-model="cardForm.alternate_greetings" label="备选开场白" :rows="3" :maxlength="3000"
            placeholder="每行一条，例如：&#10;你来了？&#10;外面下雨了，先进来吧。"
            help="新会话从主开场白和备选里随机选一条；最多 5 条。" />
          <RoleCardField v-model="cardForm.system_prompt" label="系统提示" :rows="2" :maxlength="4000"
            placeholder="例如：称呼用户为「大熊」；每轮结尾留一个悬念"
            help="其他补充指令，优先级较高；结构化字段放不下的要求可以写这里。" />

          <template v-if="!isAdultRole">
            <div>
              <label class="block text-label-sm text-on-surface-variant mb-1">回复风格</label>
              <select v-model="cardForm.reply_style"
                class="w-full rounded-lg px-3 py-2 text-body-md bg-brand-bg border border-brand-border text-on-surface focus:outline-none focus:border-brand-accent/50">
                <option value="concise">简洁 · 1–3 句</option>
                <option value="immersive">沉浸 · 酒馆式叙事</option>
                <option value="custom">自定义</option>
              </select>
            </div>
            <div v-if="cardForm.reply_style === 'custom'">
              <label class="block text-label-sm text-on-surface-variant mb-1">自定义回复格式（最多 500 字）</label>
              <textarea v-model="cardForm.style_prompt" rows="2" maxlength="500"
                placeholder="例如：每段不超过 80 字，多写心理活动"
                class="w-full resize-none rounded-lg px-3 py-2 text-body-md bg-brand-bg border border-brand-border text-on-surface placeholder-on-surface-variant focus:outline-none focus:border-brand-accent/50" />
            </div>
          </template>
        </template>
      </div>
      <p v-if="cardError" class="mt-2 text-label-sm text-red-400">{{ cardError }}</p>
      <div class="mt-4 flex items-center justify-between gap-2">
        <button
          v-if="editingCardId"
          class="text-label-sm text-red-400 hover:text-red-300 transition-colors disabled:opacity-40"
          :disabled="cardSaving || deletingCard"
          @click="openDeleteConfirm"
        >
          删除角色卡
        </button>
        <div class="ml-auto flex justify-end gap-2">
          <button class="btn-ghost text-body-sm" :disabled="deletingCard" @click="showCardForm = false">取消</button>
          <button class="chip bg-brand-accent text-on-primary disabled:opacity-40"
            :disabled="cardSaving || deletingCard || !cardFormValid" @click="saveCard">
            {{ cardSaving ? '保存中…' : (editingCardId ? '保存修改' : '保存') }}
          </button>
        </div>
      </div>
    </div>
  </div>

  <!-- ── 删除角色卡确认弹窗(叠在编辑弹窗之上) ── -->
  <div v-if="isRoleMode && showDeleteConfirm" class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
    @click.self="cancelDelete">
    <div class="w-full max-w-sm card p-5" role="dialog" aria-modal="true" aria-labelledby="delete-card-title">
      <div class="flex items-start gap-3">
        <span class="text-xl leading-none">⚠️</span>
        <div class="min-w-0">
          <h3 id="delete-card-title" class="text-headline-md text-on-surface">删除角色卡</h3>
          <p class="mt-1.5 text-body-md text-on-surface-variant">
            确定删除「{{ deletingCardName }}」吗？删除后无法恢复，历史会话会保留。
          </p>
        </div>
      </div>
      <p v-if="deleteError" class="mt-2 text-label-sm text-red-400">{{ deleteError }}</p>
      <div class="mt-5 flex justify-end gap-2">
        <button class="btn-ghost text-body-sm" :disabled="deletingCard" @click="cancelDelete">取消</button>
        <button
          class="rounded-lg px-4 py-2 text-body-sm font-semibold bg-red-500 text-white hover:bg-red-600 disabled:opacity-40 transition-colors"
          :disabled="deletingCard"
          @click="deleteCard"
        >
          {{ deletingCard ? '删除中…' : '确认删除' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ChatMessage, LLMModelInfo, SourceItem } from '~/types/chat'
import { generateMessageId } from '~/types/chat'

// ── 登录状态(M3.2) ──
// 注意要解构成顶层 ref:模板里「普通对象里的 ref」不会自动解包(auth.user 永远是
// truthy 的 Ref 对象,v-if 恒真 —— 实测踩过);解构后 user/token 在模板里直接用
const { user: authUser, token: authToken, login, register, logout, restore: restoreAuth, changePassword } = useAgentAuth()
// 同一套聊天框两种模式:chat = 聊天工具(普通模型);role = 虚拟角色对话(角色卡)
const props = withDefaults(defineProps<{
  mode?: 'chat' | 'role'
  audience?: 'general' | 'adult'
}>(), { mode: 'chat', audience: 'general' })
const emit = defineEmits<{ (e: 'update:audience', v: 'general' | 'adult'): void }>()
const isRoleMode = computed(() => props.mode === 'role')
// 非 lucas 即使父组件传了 adult,也强制回全年龄(前端体验;后端还有 403)
const effectiveAudience = computed<'general' | 'adult'>(() =>
  isRoleMode.value && authUser.value?.username === 'lucas' ? props.audience : 'general')
const isAdultRole = computed(() => isRoleMode.value && effectiveAudience.value === 'adult')
const conversationMode = computed(() => (isRoleMode.value ? 'role' : 'chat'))
const conversationAudience = computed(() =>
  isRoleMode.value ? effectiveAudience.value : 'general')
// 登录态是否已从 localStorage 恢复(onMounted 里置 true):
// 首屏 JS 未就绪前侧栏不渲染,避免闪出「登录表单」(SSR 时本地没 token 的默认形态)
const authReady = ref(false)
const authMode = ref<'login' | 'register'>('login')
const authForm = ref({ username: '', password: '' })
const authError = ref('')
const authLoading = ref(false)

// JWT 7 天过期后,前端不能继续「装作登录着」:统一在 401 时清掉本地登录态,
// 并在登录表单里提示。否则会话列表/历史接口静默返回空,看起来像数据丢了。
// 返回 true 表示已处理,调用方直接 return。
function handleAuthExpired(res: Response): boolean {
  if (res.status !== 401) return false
  if (authToken.value) {
    logout()
    authError.value = '登录已过期,请重新登录'
  }
  return true
}

// ── 改密码状态(用户卡里切换显示) ──
const showChangePwd = ref(false)
const pwdForm = ref({ oldPassword: '', newPassword: '' })
const pwdMsg = ref('')
const pwdOk = ref(false)
const pwdLoading = ref(false)

// 剩余积分(服务端 /api/credits):豆包 = 火山账户余额(缓存 5 分钟);
// 智谱免费;查不到显示「—」。这里只展示供应商账户额度,不做用户扣减。
interface CreditsInfo {
  ok: boolean
  points: number | null
  balance_cny: number | null
  currency?: string
}
const credits = ref<{ doubao?: CreditsInfo; zhipu?: { ok: boolean; free: boolean } } | null>(null)
// 按当前选中的模型显示对应额度(未选中时按服务端默认 doubao 处理)
const creditMain = computed(() => {
  if (isRoleCardModel(selectedModel.value)) return '—' // 角色卡模型额度未接入
  if (selectedModel.value === 'glm') return '免费'
  const d = credits.value?.doubao
  return d?.ok && d.points != null ? String(d.points) : '—'
})
const creditSub = computed(() => {
  if (selectedModel.value === 'glm' || isRoleCardModel(selectedModel.value)) return ''
  const d = credits.value?.doubao
  return d?.ok && d.balance_cny != null ? `≈ ¥${d.balance_cny.toFixed(2)}` : ''
})

// 登录/退出时同步角色卡模型列表(lucas 登录后才拉得到)
watch(authUser, async (u) => {
  if (!isRoleMode.value) {
    cardModels.value = []
    roleModels.value = []
    roleCards.value = []
    selectedCardId.value = null
    if (u) {
      await refreshConversations()
      await loadModels()
    } else {
      conversations.value = []
      currentConversationId.value = null
      messages.value = []
      await loadModels()
    }
    return
  }
  if (u) {
    if (isAdultRole.value) await fetchCardModels()
    else await fetchRoleModels()
    await fetchRoleCards()
    await refreshConversations()
  } else {
    cardModels.value = []
    roleModels.value = []
    roleCards.value = []
    selectedCardId.value = null
    selectedModel.value = ''
    conversations.value = []
    currentConversationId.value = null
    messages.value = []
  }
})

async function fetchCredits() {
  try {
    const res = await fetch('/api/credits')
    if (res.ok) credits.value = await res.json()
  } catch {
    // 查不到余额不影响聊天,侧栏显示「—」
  }
}

// ── 会话管理(M3.2,登录用户才有) ──
const conversations = ref<{ id: number; title: string; is_main?: boolean }[]>([])
const currentConversationId = ref<number | null>(null)

// ── State ──
const messages = ref<ChatMessage[]>([])
const input = ref('')
const isStreaming = ref(false)
const isThinking = ref(false)
const errorMessage = ref('')
const messagesContainer = ref<HTMLElement | null>(null)
const inputEl = ref<HTMLTextAreaElement | null>(null)
const showScrollButton = ref(false)
const models = ref<LLMModelInfo[]>([])
const selectedModel = ref('')
const showModelMenu = ref(false)
// 角色卡模型(DZMM):只有 lucas 能拉到列表,其他人 403 → 不显示级联菜单。
// 选中值用「dzmm:<模型id>」前缀,后端按前缀路由到角色卡接口。
interface CardModel {
  id: string
  name: string
  context_window?: number
  available?: boolean
  reason?: string
  pricing?: { unit?: string; input?: number; output?: number }
  latency?: { ttft_ms: number; total_ms: number } | null
  description?: string
  category?: string
  recommended?: boolean
  min_level?: number
  thinking?: boolean
}
const cardModels = ref<CardModel[]>([])

// 全年龄通用角色模型(GLM-5.3 / 豆包 / DeepSeek):id 用 rp: 前缀
interface RoleModel {
  id: string
  name: string
  description?: string
  available?: boolean
}
const roleModels = ref<RoleModel[]>([])

// 角色卡(多张,可选可新建):字段和 Card-Chat API 的 card 对象一致
interface RoleCard {
  id: number
  name: string
  description: string
  personality: string
  scenario: string
  first_message: string
  system_prompt: string
  identity: string
  appearance: string
  world_setting: string
  keywords: string
  relationship: string
  user_persona: string
  speech_style: string
  example_dialogue: string
  boundaries: string
  alternate_greetings: string
  audience: 'general' | 'adult'
  reply_style: 'concise' | 'immersive' | 'custom'
  style_prompt: string
}
const roleCards = ref<RoleCard[]>([])
const selectedCardId = ref<number | null>(null)
const showCardForm = ref(false)
const editingCardId = ref<number | null>(null)   // null = 新建;有值 = 编辑
const deletingCard = ref(false)
const showDeleteConfirm = ref(false)
const deleteError = ref('')
const cardSaving = ref(false)
const cardError = ref('')
const showAdvancedCardFields = ref(false)

// 预设只插入文本,不替代手填
const IDENTITY_PRESETS = ['御姐', '萝莉', '学生', '教师', '护士', '上司', '邻居', '青梅竹马', '姐姐', '妹妹', '人妻', '侦探', '偶像']
const PERSONALITY_PRESETS = ['高冷', '傲娇', '温柔', '腹黑', '病娇', '三无', '元气', '毒舌', '天然呆', '认真', '慵懒', '占有欲']
const SCENE_PRESETS = ['校园', '职场', '奇幻', '科幻', '古风', '现代都市', '末日']
const RELATIONSHIP_PRESETS = ['恋人', '暧昧', '朋友', '青梅竹马', '师生', '主仆', '同事', '陌生人']
const SPEECH_PRESETS = ['冷淡', '可爱', '慵懒', '毒舌', '敬语', '软萌', '成熟']

const emptyCardForm = () => ({
  name: '', description: '', personality: '',
  scenario: '', first_message: '', system_prompt: '',
  identity: '', appearance: '', world_setting: '', keywords: '',
  relationship: '', user_persona: '', speech_style: '',
  example_dialogue: '', boundaries: '', alternate_greetings: '',
  audience: effectiveAudience.value,
  reply_style: (isAdultRole.value ? 'immersive' : 'concise') as 'concise' | 'immersive' | 'custom',
  style_prompt: '',
})
const cardForm = ref(emptyCardForm())
// 当前选中的卡名(显示在模型按钮上,让用户知道用的是哪张卡)
const currentCardName = computed(() =>
  roleCards.value.find(c => c.id === selectedCardId.value)?.name || ''
)
// 删除确认弹窗里显示实际要删的卡名(以已保存的卡为准)
const deletingCardName = computed(() =>
  roleCards.value.find(c => c.id === editingCardId.value)?.name || cardForm.value.name.trim() || '这张角色卡'
)

// 角色卡模型统一判断:成人向 dzmm: / 全年龄 rp:
function isRoleCardModel(id: string) {
  return id.startsWith('dzmm:') || id.startsWith('rp:')
}

// 当前选中模型的中文名,显示在顶栏切换按钮上
const currentModelName = computed(() => {
  if (selectedModel.value.startsWith('dzmm:')) {
    const id = selectedModel.value.slice(5)
    return cardModels.value.find(m => m.id === id)?.name || '角色卡模型'
  }
  if (isRoleMode.value) {
    return roleModels.value.find(m => m.id === selectedModel.value)?.name
      || (selectedModel.value ? '角色模型' : '选择角色卡')
  }
  return models.value.find(m => m.id === selectedModel.value)?.name || 'AI 助手'
})

// ── 登录/注册 ──
// 表单提交:按当前 tab 走登录或注册;成功后拉会话列表并选中最近一个
async function handleAuthSubmit() {
  authError.value = ''
  if (!authForm.value.username.trim() || !authForm.value.password) {
    authError.value = '请填写用户名和密码'
    return
  }
  authLoading.value = true
  try {
    if (authMode.value === 'login') {
      await login(authForm.value.username.trim(), authForm.value.password)
    } else {
      await register(authForm.value.username.trim(), authForm.value.password)
    }
    authError.value = ''
    await refreshConversations()
    await loadModels()
  } catch (err: any) {
    authError.value = err.message || '操作失败,请重试'
  } finally {
    authLoading.value = false
  }
}

// ── 改密码 ──
// 提交改密码表单:成功后提示 + 清空表单,不自动退出(当前 token 仍有效)
async function handleChangePassword() {
  pwdMsg.value = ''
  if (!pwdForm.value.oldPassword || !pwdForm.value.newPassword) {
    pwdMsg.value = '请填写旧密码和新密码'
    pwdOk.value = false
    return
  }
  pwdLoading.value = true
  try {
    await changePassword(pwdForm.value.oldPassword, pwdForm.value.newPassword)
    pwdOk.value = true
    pwdMsg.value = '密码已修改'
    pwdForm.value = { oldPassword: '', newPassword: '' }
  } catch (err: any) {
    pwdOk.value = false
    pwdMsg.value = err.message || '修改失败,请重试'
  } finally {
    pwdLoading.value = false
  }
}

// 退出:登录态/会话列表/聊天区/输入框全清干净(游客消息本来就不保存)。
// 连正在生成中的流也拦不住地清 —— 流还在写也没用,写入处有存在性检查
function handleLogout() {
  logout()
  conversations.value = []
  currentConversationId.value = null
  messages.value = []
  historyChars.value = 0
  errorMessage.value = ''
  input.value = ''
  // 上传/压缩的会话反馈也清掉:否则换账号登录后还显示上一账号
  // 的「《xxx》解析完成」文件名(线上踩坑:泄露上一账号的文档名)
  uploadMsg.value = ''
  uploadOk.value = false
  compressMsg.value = ''
  // 登录表单也清空:否则退出后账号密码还填着,换账号要先手动删(E2E 实测发现)
  authForm.value = { username: '', password: '' }
  showChangePwd.value = false
  pwdForm.value = { oldPassword: '', newPassword: '' }
  pwdMsg.value = ''
  if (inputEl.value) {
    inputEl.value.style.height = 'auto'
  }
  // 重新拉模型列表:退出后收费模型对游客隐藏
  loadModels()
}

// ── 会话管理 ──
// 拉会话列表(服务端已排好:主会话置顶,分支按活跃倒序);
// 还没选中任何会话时,自动进主会话 —— 刷新/登录进来就落在主会话上(豆包式)
async function refreshConversations() {
  const res = await fetch(
    `/api/conversations?mode=${conversationMode.value}&audience=${conversationAudience.value}`,
    { headers: { Authorization: `Bearer ${authToken.value}` } },
  )
  if (handleAuthExpired(res)) return
  if (!res.ok) return
  const data = await res.json()
  conversations.value = data.items || []
  if (authUser.value && currentConversationId.value == null && conversations.value.length > 0) {
    await selectConversation(conversations.value[0].id)
  }
}

// 新建会话:建完切过去(消息区清空)
async function newConversation() {
  if (isStreaming.value) return
  const res = await fetch('/api/conversations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken.value}`,
    },
    body: JSON.stringify({
      mode: conversationMode.value,
      audience: conversationAudience.value,
    }),
  })
  if (handleAuthExpired(res)) return
  if (!res.ok) {
    errorMessage.value = '新建会话失败,请重试'
    return
  }
  const data = await res.json()
  // 新会话是「分支」:插到主会话下面(主会话永远置顶在 index 0)
  conversations.value.splice(1, 0, { id: data.id, title: '', is_main: false })
  currentConversationId.value = data.id
  messages.value = []
  historyChars.value = 0
  errorMessage.value = ''
}

// 从服务端拉会话完整历史回填消息区(切换会话/压缩后共用)
async function loadHistory(id: number) {
  const res = await fetch(`/api/conversations/${id}/messages`, {
    headers: { Authorization: `Bearer ${authToken.value}` },
  })
  if (handleAuthExpired(res)) return
  if (!res.ok) return
  const data = await res.json()
  messages.value = (data.items || []).map((m: { role: 'user' | 'assistant'; content: string }) => ({
    id: generateMessageId(),
    role: m.role,
    content: m.content,
    timestamp: Date.now(),
  }))
  // 服务端口径的历史总字数 + 亮按钮阈值(压缩按钮按这个判断)
  historyChars.value = data.chars ?? messages.value.reduce((n, m) => n + (m.content?.length || 0), 0)
  if (data.threshold) historyThreshold.value = data.threshold
  await nextTick()
  scrollToBottom()
  // 角色卡会话:把生成版本挂到最后一条回答上(刷新后箭头还在)
  fetchVersions()
}

// 切换会话:清空消息区 → 从服务端拉该会话的完整历史回填
async function selectConversation(id: number) {
  if (isStreaming.value || currentConversationId.value === id) return
  currentConversationId.value = id
  messages.value = []
  historyChars.value = 0
  errorMessage.value = ''
  await loadHistory(id)
}

// ── 记忆治理(压缩上下文)──
// 当前会话历史总字数 + 亮按钮阈值。口径 = 服务端真实字数(含工具轮内容):
// 加载历史/每轮结束时服务端返回,前端不自己数(按显示文字数会永远数不够,
// 按钮基本不亮)。聊天中途本地先累加,等服务端每轮末尾的 chars 事件校正。
const historyChars = ref(0)
const historyThreshold = ref(20000)
const compressing = ref(false)
const compressMsg = ref('')

// 手动压缩:服务端把历史压成 200 字摘要 + 保留最近几轮,然后重载历史
async function compressContext() {
  if (!currentConversationId.value || compressing.value) return
  compressing.value = true
  compressMsg.value = ''
  try {
    const res = await fetch(`/api/conversations/${currentConversationId.value}/summarize`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken.value}` },
    })
    if (handleAuthExpired(res)) return
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      throw new Error(data?.detail || '压缩失败,请重试')
    }
    if (data.compressed) {
      compressMsg.value = '已压缩:历史压成摘要,保留最近几轮'
      await loadHistory(currentConversationId.value)
    } else {
      compressMsg.value = data.reason || '上下文还不够长'
    }
  } catch (err: any) {
    compressMsg.value = err.message || '压缩失败,请重试'
  } finally {
    compressing.value = false
  }
}

// 删除会话(只能删分支,主会话无删除入口且后端也拦):
// 删掉后从列表移除;删的是当前分支则自动回到主会话 —— 永远有个「家」可回
async function removeConversation(id: number) {
  const res = await fetch(`/api/conversations/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${authToken.value}` },
  })
  if (handleAuthExpired(res)) return
  if (!res.ok) return
  conversations.value = conversations.value.filter(c => c.id !== id)
  if (currentConversationId.value === id) {
    currentConversationId.value = null
    messages.value = []
    historyChars.value = 0
    const main = conversations.value.find(c => c.is_main)
    if (main) {
      selectConversation(main.id)
    }
  }
}

// ── 文档上传(M4,仅会员)──
const uploading = ref(false)
const uploadOk = ref(false)
const uploadMsg = ref('')

// 解析服务地址:HTTPS 域名就绪(2026-10-15)后浏览器直传 —— 绕开 Vercel
// 4.5MB 请求体上限,文件可到 25MB;跨域已由解析服务的 CORS 放行
const PARSE_URL = 'https://agent.ai-myhome.space/api/parse'

// 上传文档:解析服务(8001)解析成 Markdown,切片挂当前会话的临时库;
// 解析完直接在对话里问,问题会命中 Agent 的 search_document 工具
async function handleUpload(e: Event) {
  const el = e.target as HTMLInputElement
  const file = el.files?.[0]
  if (!file) return
  el.value = ''               // 同一文件可重复选
  if (!currentConversationId.value) {
    uploadMsg.value = '先选一个会话再上传'
    uploadOk.value = false
    return
  }
  const form = new FormData()
  form.append('file', file)
  form.append('conversation_id', String(currentConversationId.value))
  uploading.value = true
  uploadOk.value = false
  uploadMsg.value = ''
  try {
    const res = await fetch(PARSE_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken.value}` },
      body: form,
    })
    if (handleAuthExpired(res)) return
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      throw new Error(data?.detail || '解析失败,请重试')
    }
    uploadOk.value = true
    uploadMsg.value = `《${file.name}》解析完成,直接问它内容吧`
  } catch (err: any) {
    uploadOk.value = false
    uploadMsg.value = err.message || '解析失败,请重试'
  } finally {
    uploading.value = false
  }
}

// ── Send message ──
// 发送一条消息的完整流程:拼请求(登录用户只发最新一句 + 会话 id)→ fetch → 逐行解析 SSE 流
async function send() {
  const content = input.value.trim()
  if (!content || isStreaming.value) return
  if (isRoleMode.value && (!authUser.value || !selectedModel.value)) return

  errorMessage.value = ''

  // 角色卡开场白:新会话从主开场白 + 备选里随机选一条,显示并写入历史
  let openingMessage: string | undefined
  if (isRoleCardModel(selectedModel.value) && selectedCardId.value != null && messages.value.length === 0) {
    const card = roleCards.value.find(c => c.id === selectedCardId.value)
    if (card) openingMessage = pickOpening(card)
    if (openingMessage) {
      messages.value.push({
        id: generateMessageId(),
        role: 'assistant',
        content: openingMessage,
        timestamp: Date.now(),
      })
    }
  }

  const userMsg: ChatMessage = {
    id: generateMessageId(),
    role: 'user',
    content,
    timestamp: Date.now(),
  }
  messages.value.push(userMsg)
  // 本地先累加字数(按钮实时感);服务端每轮末尾的 chars 事件会校正成真实值
  historyChars.value += content.length
  input.value = ''

  // 空 assistant 占位消息:流式内容往里填(streaming=true → 期间纯文本直出)
  messages.value.push({
    id: generateMessageId(),
    role: 'assistant',
    content: '',
    timestamp: Date.now(),
    streaming: true,
  })
  const assistantIndex = messages.value.length - 1

  isThinking.value = true
  isStreaming.value = true

  await nextTick()
  scrollToBottom()

  // M3.2:登录用户 → 只发最新一句 + conversation_id(历史由服务端 checkpointer 补);
  // 游客 → 老路,带完整历史(排除那条空的占位消息)
  const loggedIn = !!authUser.value && currentConversationId.value != null
  const requestMessages = messages.value
    .filter(m => m.content !== '')
    .map(m => ({ role: m.role, content: m.content }))
  // 角色卡模型要带上用户选的角色卡 id(后端校验归属;普通模型不需要)
  const cardId = isRoleCardModel(selectedModel.value)
    ? (selectedCardId.value ?? undefined)
    : undefined
  const body = loggedIn
    ? {
        messages: [{ role: 'user', content }],
        model: selectedModel.value || undefined,
        session_id: String(currentConversationId.value),
        ...(cardId ? { card_id: cardId } : {}),
        ...(openingMessage ? { opening_message: openingMessage } : {}),
      }
    : {
        messages: requestMessages,
        model: selectedModel.value || undefined,
        ...(cardId ? { card_id: cardId } : {}),
        ...(openingMessage ? { opening_message: openingMessage } : {}),
      }

  try {
    await streamAgent(assistantIndex, body, loggedIn)
    // 登录用户:发完刷新列表(首句会自动变成会话标题)
    if (loggedIn) {
      refreshConversations()
    }
    // 角色卡模型:成人向刷新实测响应时间;两边都拉最新版本列表
    if (isRoleCardModel(selectedModel.value)) {
      if (isAdultRole.value) fetchCardModels()
      fetchVersions()
    }
  } catch {
    // streamAgent 内部已处理(删占位气泡 + 错误横幅)
  }
}

// fetch /api/agent → 逐行解析 SSE → token 攒批写进 messages[assistantIndex]。
// send() 和 regenerate() 共用;失败时 removeEmptyOnError=false 保留气泡(重生用)
async function streamAgent(assistantIndex: number, body: Record<string, unknown>, loggedIn: boolean, removeEmptyOnError = true) {
  // token 攒批:60ms 合并一次再写响应式状态。
  // 原来每来一个字就 += 并滚动,触发整篇 Markdown + 代码高亮重渲染,长回答会卡
  let pendingText = ''
  let flushTimer: ReturnType<typeof setTimeout> | null = null
  const flushTokens = () => {
    if (flushTimer) {
      clearTimeout(flushTimer)
      flushTimer = null
    }
    if (!pendingText) return
    const msg = messages.value[assistantIndex]
    if (msg) {
      msg.content += pendingText
      scrollToBottom()
    }
    pendingText = ''
  }
  const scheduleFlush = () => {
    if (flushTimer) return
    flushTimer = setTimeout(flushTokens, 60)
  }

  try {
    const response = await fetch('/api/agent', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(loggedIn ? { Authorization: `Bearer ${authToken.value}` } : {}),
      },
      body: JSON.stringify(body),
    })

    if (handleAuthExpired(response)) {
      throw new Error('登录已过期,请重新登录')
    }
    if (!response.ok) {
      const errData = await response.json().catch(() => ({ statusMessage: 'AI 服务暂时不可用' }))
      throw new Error(errData.statusMessage || `请求失败 (${response.status})`)
    }

    isThinking.value = false

    const reader = response.body!.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let currentEvent = ''   // 记录当前 SSE 事件类型:决定后面 data: 行怎么解读

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith(':')) continue

        // 记录 event: 行,决定后面 data: 行怎么解读
        if (trimmed.startsWith('event:')) {
          currentEvent = trimmed.slice(6).trim()
          continue
        }

        let data: string
        if (trimmed.startsWith('data:')) {
          data = trimmed.slice(5)
          if (data.startsWith(' ')) data = data.slice(1)
        } else {
          continue
        }

        if (data === '[DONE]') {
          break
        }

        let parsed: any
        try {
          parsed = JSON.parse(data)
        } catch {
          // 解析不了的行(如心跳注释)跳过
          currentEvent = ''
          continue
        }

        // 后端流中途失败:以 {"error":{"message":"..."}} 收尾。
        // 抛给外层 catch → 删掉空占位气泡 + 顶部红色横幅
        if (parsed?.error) {
          throw new Error(parsed.error.message || '生成失败，请重试')
        }

        if (currentEvent === 'sources') {
          // 来源事件 → 挂到当前 assistant 消息,不追加正文
          // (存在性检查:流没结束就退出登录时,消息已被清空,别再往空数组写)
          if (messages.value[assistantIndex]) {
            messages.value[assistantIndex].sources = parsed.items || [] as SourceItem[]
          }
        } else if (currentEvent === 'chars') {
          // 每轮结束:服务端真实历史字数(含工具轮内容),压缩按钮按它亮/灭
          historyChars.value = parsed.chars || 0
        } else {
          const content = parsed.choices?.[0]?.delta?.content
          if (content && messages.value[assistantIndex]) {
            pendingText += content
            scheduleFlush()
          }
        }
        currentEvent = ''   // 事件块结束,重置
      }
    }

    flushTokens()   // 收尾前把缓冲的 token 全部落地
  } catch (err: any) {
    // 出错删掉空占位消息,显示错误横幅(重生时保留气泡,由调用方恢复旧内容)
    if (removeEmptyOnError && messages.value[assistantIndex]?.content === '') {
      messages.value.splice(assistantIndex, 1)
    }
    errorMessage.value = err.message || '生成失败，请重试'
    // 成人向角色卡模型失败:刷新可用性标记(后端会把 429/5xx 记进模型状态)
    if (isAdultRole.value) fetchCardModels()
  } finally {
    flushTokens()
    // 流结束:切回 Markdown 渲染(final 一次 hljs 高亮,而不是每个 token 一次)
    const assistantMsg = messages.value[assistantIndex]
    if (assistantMsg) assistantMsg.streaming = false
    isStreaming.value = false
    isThinking.value = false
    if (inputEl.value) {
      inputEl.value.style.height = 'auto'
    }
  }
}

// 角色卡回答重新生成:只有最后一条 AI 回答能重生(记忆是线性的,
// 重生旧对话会打乱后续上下文)。新回答替换当前气泡,旧版本由服务器存档
async function regenerate() {
  if (!isRoleMode.value || isStreaming.value || isThinking.value) return
  const idx = messages.value.length - 1
  const lastMsg = messages.value[idx]
  if (!lastMsg || lastMsg.role !== 'assistant' || lastMsg.streaming) return

  errorMessage.value = ''
  const prevContent = lastMsg.content
  const lastUser = [...messages.value].reverse().find(m => m.role === 'user')
  lastMsg.versions = undefined
  lastMsg.versionIndex = undefined
  lastMsg.content = ''
  lastMsg.streaming = true
  isThinking.value = true
  isStreaming.value = true
  await nextTick()
  scrollToBottom()

  const cardId = isRoleCardModel(selectedModel.value)
    ? (selectedCardId.value ?? undefined)
    : undefined
  const body = {
    messages: [{ role: 'user', content: lastUser?.content ?? '' }],
    model: selectedModel.value || undefined,
    session_id: String(currentConversationId.value),
    ...(cardId ? { card_id: cardId } : {}),
    regenerate: true,
  }

  await streamAgent(idx, body, true, false)
  // 成功:拉最新版本列表挂到气泡上;失败:恢复旧回答(重生失败不能把上一条也吞了)
  if (messages.value[idx] === lastMsg) {
    if (lastMsg.content) {
      fetchCardModels()
      fetchVersions()
    } else {
      lastMsg.content = prevContent
    }
  }
}

// 是否给这条消息显示重新生成按钮:仅角色卡模型 + 登录 + 最后一条 AI 回答
function canRegenerateMsg(msg: ChatMessage): boolean {
  if (!isRoleMode.value || !isRoleCardModel(selectedModel.value)) return false
  if (!authUser.value || currentConversationId.value == null) return false
  if (messages.value[messages.value.length - 1] !== msg) return false
  return msg.role === 'assistant' && !msg.streaming
}

// 版本切换:纯展示,不改服务端记忆(记忆里始终是最新版)
function switchVersion(msg: ChatMessage, index: number) {
  if (!msg.versions?.length) return
  msg.versionIndex = Math.min(Math.max(index, 0), msg.versions.length - 1)
}

// 拉当前会话的生成版本列表(角色卡重新生成),挂到最后一条 AI 回答上;
// 失败不打扰对话,只是没有箭头
async function fetchVersions() {
  if (!isRoleMode.value || !authUser.value || currentConversationId.value == null) return
  try {
    const data = await $fetch<{ versions: { version_no: number; content: string }[] }>(
      `/api/agent/conversations/${currentConversationId.value}/versions`,
      { headers: { Authorization: `Bearer ${authToken.value}` } },
    )
    const lastMsg = messages.value[messages.value.length - 1]
    if (lastMsg?.role === 'assistant') {
      lastMsg.versions = data.versions || []
      lastMsg.versionIndex = lastMsg.versions.length ? lastMsg.versions.length - 1 : undefined
    }
  } catch {
    // 忽略:没有版本只是少个箭头
  }
}

// ── Keyboard handling ──
// Enter 发送,Shift+Enter 换行
function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    send()
  }
}

// ── Auto-resize textarea ──
// 输入框随内容自动长高,最高 160px
function autoResize() {
  const el = inputEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = Math.min(el.scrollHeight, 160) + 'px'
}

// ── Scroll ──
// 滚动到最新一条消息(流式回答每追加一段就调一次)
function scrollToBottom() {
  nextTick(() => {
    const el = messagesContainer.value
    if (!el) return
    el.scrollTop = el.scrollHeight
  })
}

// 用户往上翻超过 100px 时,显示「回到底部」按钮
function checkScrollPosition() {
  const el = messagesContainer.value
  if (!el) return
  const threshold = 100
  showScrollButton.value = (el.scrollHeight - el.scrollTop - el.clientHeight) > threshold
}

// ── Clear chat ──
// 游客:纯前端清数组;登录用户:先调服务端删 checkpointer 记忆再清本地
// (线上踩坑:只清前端,刷新后历史从服务端复原,像「清不掉」)。
// 破坏性操作加确认:第一次点变「确认清空?」,3 秒内再点才执行。
const confirmClear = ref(false)
let confirmClearTimer: ReturnType<typeof setTimeout> | null = null

async function clearChat() {
  if (!confirmClear.value) {
    confirmClear.value = true
    confirmClearTimer = setTimeout(() => { confirmClear.value = false }, 3000)
    return
  }
  confirmClear.value = false
  if (confirmClearTimer) {
    clearTimeout(confirmClearTimer)
    confirmClearTimer = null
  }
  messages.value = []
  historyChars.value = 0
  errorMessage.value = ''
  input.value = ''
  isStreaming.value = false
  isThinking.value = false
  if (inputEl.value) {
    inputEl.value.style.height = 'auto'
  }
  // 登录用户:删服务端记忆(会话保留);失败也照清本地,下次再试
  if (authUser.value && currentConversationId.value != null) {
    try {
      await fetch(`/api/conversations/${currentConversationId.value}/messages`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken.value}` },
      })
    } catch {
      // 网络失败不阻塞本地清空
    }
  }
}

// ── Model selection ──
// 切换对话模型:更新选中态 + 存 localStorage,下次打开还在
function selectModel(id: string) {
  selectedModel.value = id
  showModelMenu.value = false
  const key = isRoleMode.value
    ? `agent-model-role-${effectiveAudience.value}`
    : 'agent-model-chat'
  localStorage.setItem(key, id)
}

// 普通模型列表:只有聊天工具需要。带上登录态 —— 收费模型(DeepSeek)
// 只对白名单账号返回,游客/其他账号由服务端过滤掉。
async function loadModels() {
  if (isRoleMode.value) {
    models.value = []
    return
  }
  try {
    const res = await fetch('/api/agent/models', {
      headers: authToken.value ? { Authorization: `Bearer ${authToken.value}` } : {},
    })
    if (handleAuthExpired(res)) return
    if (!res.ok) return
    const data = await res.json()
    models.value = data.models || []
    // 新 key 按模块隔离;旧 agent-model 只兼容普通模型
    const savedChat = localStorage.getItem('agent-model-chat')
    const legacy = localStorage.getItem('agent-model')
    const saved = savedChat ?? (legacy && !isRoleCardModel(legacy) ? legacy : null)
    selectedModel.value = models.value.some(m => m.id === saved)
      ? saved!
      : (models.value[0]?.id || '')
  } catch {
    // keep selector hidden — chat still works with server default
  }
}

// 角色卡模型:成人向 DZMM(lucas)/ 全年龄 GLM/豆包/DeepSeek
function restoreRoleModel() {
  if (!isRoleMode.value) return
  const key = `agent-model-role-${effectiveAudience.value}`
  const savedRole = localStorage.getItem(key)
  if (isAdultRole.value) {
    const legacy = localStorage.getItem('agent-model-role')
      ?? localStorage.getItem('agent-model')
    const saved = savedRole ?? (legacy?.startsWith('dzmm:') ? legacy : null)
    const available = cardModels.value.filter(m => m.available !== false)
    selectedModel.value = saved && available.some(m => `dzmm:${m.id}` === saved)
      ? saved
      : (available[0] ? `dzmm:${available[0].id}` : '')
    return
  }
  const available = roleModels.value.filter(m => m.available !== false)
  selectedModel.value = savedRole && available.some(m => m.id === savedRole)
    ? savedRole
    : (available[0]?.id || '')
}

async function fetchCardModels() {
  if (!isAdultRole.value || !authToken.value) {
    cardModels.value = []
    restoreRoleModel()
    return
  }
  try {
    const res = await fetch('/api/agent/role-models?audience=adult', {
      headers: { Authorization: `Bearer ${authToken.value}` },
    })
    if (handleAuthExpired(res)) { cardModels.value = []; return }
    if (res.ok) {
      const data = await res.json()
      cardModels.value = data.models || []
      restoreRoleModel()
    } else if (!cardModels.value.length) {
      // 首次加载失败/无权限才清空选择;刷新失败时保留已有选择
      restoreRoleModel()
    }
  } catch {
    if (!cardModels.value.length) restoreRoleModel()
  }
}

async function fetchRoleModels() {
  if (!isRoleMode.value || isAdultRole.value || !authToken.value) {
    roleModels.value = []
    restoreRoleModel()
    return
  }
  try {
    const res = await fetch('/api/agent/role-models?audience=general', {
      headers: { Authorization: `Bearer ${authToken.value}` },
    })
    if (handleAuthExpired(res)) { roleModels.value = []; return }
    if (res.ok) {
      const data = await res.json()
      roleModels.value = data.models || []
      restoreRoleModel()
    } else if (!roleModels.value.length) {
      restoreRoleModel()
    }
  } catch {
    if (!roleModels.value.length) restoreRoleModel()
  }
}

// 角色卡列表(全年龄任何登录用户;成人向仅 lucas)
async function fetchRoleCards() {
  if (!isRoleMode.value || !authToken.value) {
    roleCards.value = []
    selectedCardId.value = null
    return
  }
  try {
    const res = await fetch(`/api/agent/role-cards?audience=${effectiveAudience.value}`, {
      headers: { Authorization: `Bearer ${authToken.value}` },
    })
    if (handleAuthExpired(res)) { roleCards.value = []; selectedCardId.value = null; return }
    if (res.ok) {
      const data = await res.json()
      roleCards.value = data.cards || []
      const key = `agent-card-${effectiveAudience.value}`
      const legacy = isAdultRole.value ? localStorage.getItem('agent-card') : null
      const saved = Number(localStorage.getItem(key) || legacy || 0)
      selectedCardId.value = roleCards.value.some(c => c.id === saved)
        ? saved
        : (roleCards.value[0]?.id ?? null)
    } else {
      roleCards.value = []
      selectedCardId.value = null
    }
  } catch {
    roleCards.value = []
    selectedCardId.value = null
  }
}

function selectCard(id: number) {
  selectedCardId.value = id
  localStorage.setItem(`agent-card-${effectiveAudience.value}`, String(id))
}

// 新会话开场白:主开场白 + 备选(每行一条)随机选一条
function pickOpening(card: RoleCard): string {
  const lines = [card.first_message, ...(card.alternate_greetings || '').split('\n')]
    .map(s => s.trim())
    .filter(Boolean)
  return lines.length ? lines[Math.floor(Math.random() * lines.length)]! : ''
}

// 模型说明:接口只返回价格/上下文,响应时间靠真实对话实测(首字/总耗时)
function priceText(m: CardModel) {
  const p = m.pricing
  if (!p || p.input == null) return ''
  const unit = (p.unit || '').includes('credit') ? '积分/千 tokens' : (p.unit || '')
  return p.input === p.output
    ? `${p.input} ${unit}`
    : `入 ${p.input} / 出 ${p.output} ${unit}`
}

function latencyText(m: CardModel) {
  if (!m.latency) return ''
  return `首字 ${(m.latency.ttft_ms / 1000).toFixed(1)}s · 总 ${(m.latency.total_ms / 1000).toFixed(1)}s`
}

// 新建:清空表单
function openNewCard() {
  editingCardId.value = null
  cardForm.value = emptyCardForm()
  cardError.value = ''
  showDeleteConfirm.value = false
  deleteError.value = ''
  showAdvancedCardFields.value = false
  showCardForm.value = true
}

// 点击卡片:选中 + 打开查看/编辑弹窗(预填当前值)
function openCard(c: RoleCard) {
  selectCard(c.id)
  editingCardId.value = c.id
  cardForm.value = {
    name: c.name,
    description: c.description,
    personality: c.personality,
    scenario: c.scenario,
    first_message: c.first_message,
    system_prompt: c.system_prompt,
    identity: c.identity ?? '',
    appearance: c.appearance ?? '',
    world_setting: c.world_setting ?? '',
    keywords: c.keywords ?? '',
    relationship: c.relationship ?? '',
    user_persona: c.user_persona ?? '',
    speech_style: c.speech_style ?? '',
    example_dialogue: c.example_dialogue ?? '',
    boundaries: c.boundaries ?? '',
    alternate_greetings: c.alternate_greetings ?? '',
    audience: c.audience ?? effectiveAudience.value,
    reply_style: c.reply_style ?? (isAdultRole.value ? 'immersive' : 'concise'),
    style_prompt: c.style_prompt ?? '',
  }
  cardError.value = ''
  showDeleteConfirm.value = false
  deleteError.value = ''
  showCardForm.value = true
}

// 名字 / 背景 / 开场白是接口必填(缺了会 400),前端先拦
const cardFormValid = computed(() =>
  !!cardForm.value.name.trim()
  && !!cardForm.value.description.trim()
  && !!cardForm.value.first_message.trim())

// 保存:编辑走 PUT,新建走 POST;成功后选中该卡
async function saveCard() {
  if (!cardFormValid.value || cardSaving.value) return
  cardSaving.value = true
  cardError.value = ''
  const editing = editingCardId.value
  try {
    const res = await fetch(
      editing ? `/api/agent/role-cards/${editing}` : '/api/agent/role-cards',
      {
        method: editing ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken.value}`,
        },
        body: JSON.stringify({ ...cardForm.value, audience: effectiveAudience.value }),
      },
    )
    const data = await res.json().catch(() => null)
    if (!res.ok) throw new Error(data?.statusMessage || data?.detail || '保存失败')
    if (editing) {
      const idx = roleCards.value.findIndex(c => c.id === editing)
      if (idx >= 0) roleCards.value[idx] = data
    } else {
      roleCards.value.unshift(data)
    }
    selectCard(data.id)
    showCardForm.value = false
    cardForm.value = emptyCardForm()
  } catch (e: any) {
    cardError.value = e.message || '保存失败'
  } finally {
    cardSaving.value = false
  }
}

// 删除:编辑弹窗里点「删除角色卡」→ 独立确认弹窗 → 确认后请求
function openDeleteConfirm() {
  if (!editingCardId.value || deletingCard.value) return
  deleteError.value = ''
  showDeleteConfirm.value = true
}

function cancelDelete() {
  if (deletingCard.value) return
  showDeleteConfirm.value = false
  deleteError.value = ''
}

async function deleteCard() {
  const id = editingCardId.value
  if (id == null) return
  deletingCard.value = true
  deleteError.value = ''
  try {
    const res = await fetch(`/api/agent/role-cards/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken.value}` },
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) throw new Error(data?.statusMessage || data?.detail || '删除失败')

    roleCards.value = roleCards.value.filter(c => c.id !== id)
    if (selectedCardId.value === id) {
      const next = roleCards.value[0]?.id ?? null
      if (next != null) selectCard(next)
      else {
        selectedCardId.value = null
        localStorage.removeItem(`agent-card-${effectiveAudience.value}`)
      }
    }
    showDeleteConfirm.value = false
    showCardForm.value = false
    editingCardId.value = null
    cardForm.value = emptyCardForm()
  } catch (e: any) {
    deleteError.value = e.message || '删除失败'
  } finally {
    deletingCard.value = false
  }
}

// 跨标签页登录/退出:storage 事件同步 token/user(同标签页路由切换靠重挂载恢复)
function handleStorageAuth(e: StorageEvent) {
  if (e.key === 'agent-token' || e.key === 'agent-user' || e.key === null) {
    restoreAuth()
  }
}

// ── Lifecycle ──
// 挂载时:恢复登录态 + 绑滚动监听 + 拉会话/模型
onMounted(async () => {
  restoreAuth()
  authReady.value = true
  if (authUser.value) {
    await refreshConversations()
    fetchCredits()
  }

  const el = messagesContainer.value
  if (el) {
    el.addEventListener('scroll', checkScrollPosition, { passive: true })
  }
  window.addEventListener('storage', handleStorageAuth)

  // chat 模式加载普通模型;role 模式的角色卡模型由 authUser watcher 拉取
  if (!isRoleMode.value) {
    await loadModels()
  }
})

// 卸载时解绑监听,防止内存泄漏
onUnmounted(() => {
  const el = messagesContainer.value
  if (el) {
    el.removeEventListener('scroll', checkScrollPosition)
  }
  window.removeEventListener('storage', handleStorageAuth)
  if (confirmClearTimer) {
    clearTimeout(confirmClearTimer)
  }
})
</script>

<style scoped>
/* 侧栏滚动条定制:默认 Windows 滚动条又宽又贴边,压细成 4px 半透明,
   贴着内容滚动不抢视觉(「有一条线贴到右边」就是这个滚动条) */
.sidebar-scroll {
  scrollbar-width: thin;                    /* Firefox */
  scrollbar-color: rgba(255, 255, 255, 0.15) transparent;
}
.sidebar-scroll::-webkit-scrollbar {
  width: 4px;
}
.sidebar-scroll::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.15);
  border-radius: 2px;
}
.sidebar-scroll::-webkit-scrollbar-track {
  background: transparent;
}
</style>
