<template>
  <AppShell>
    <template #sidebar>
      <AvatarCard />
    </template>

    <ChatPanel mode="role" />
  </AppShell>
</template>

<script setup lang="ts">
useHead({
  title: '虚拟角色对话 — Lucas Space',
  meta: [
    { name: 'description', content: '虚拟角色对话 — 角色卡模型与情景聊天' },
  ],
})
</script>
