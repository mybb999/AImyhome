<template>
  <AppShell>
    <template #sidebar>
      <AvatarCard />
    </template>

    <ChatPanel
      :key="audience"
      mode="role"
      :audience="audience"
      @update:audience="setAudience"
    />
  </AppShell>
</template>

<script setup lang="ts">
useHead({
  title: '虚拟角色对话 — Lucas Space',
  meta: [
    { name: 'description', content: '虚拟角色对话 — 全年龄与成人向角色卡聊天' },
  ],
})

const { user, restore } = useAgentAuth()
const audience = ref<'general' | 'adult'>('general')

function applyAudience(u: { username?: string } | null) {
  if (u?.username === 'lucas') {
    audience.value = localStorage.getItem('agent-role-audience') === 'general'
      ? 'general'
      : 'adult'
  } else {
    audience.value = 'general'
  }
}

function setAudience(v: 'general' | 'adult') {
  audience.value = v
  localStorage.setItem('agent-role-audience', v)
}

onMounted(() => {
  restore()
  applyAudience(user.value)
})

watch(user, (u) => applyAudience(u))
</script>
