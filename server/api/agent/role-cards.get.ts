// GET /api/agent/role-cards?audience=general|adult —— 角色卡列表,透传 Authorization
export default defineEventHandler(async (event) => {
  const agentBase = (process.env.AGENT_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
  const auth = getHeader(event, 'authorization')
  if (!auth) throw createError({ statusCode: 401, statusMessage: '未登录' })
  const audience = getQuery(event).audience === 'adult' ? 'adult' : 'general'
  try {
    return await $fetch(`${agentBase}/api/role-cards?audience=${audience}`, {
      headers: { Authorization: auth },
      timeout: 8000,
    })
  } catch (e: any) {
    throw createError({
      statusCode: e?.response?.status || 502,
      statusMessage: 'Role cards unavailable',
    })
  }
})
