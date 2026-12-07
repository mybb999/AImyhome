// GET /api/agent/role-models?audience=general|adult
// 全年龄：GLM-5.3 / 豆包（DeepSeek 仅 lucas，由 Agent 决定）；
// 成人向：DZMM 列表，仅 lucas。透传 Authorization，权限在后端校验。
export default defineEventHandler(async (event) => {
  const agentBase = (process.env.AGENT_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
  const auth = getHeader(event, 'authorization')
  if (!auth) throw createError({ statusCode: 401, statusMessage: '未登录' })

  const audience = getQuery(event).audience === 'adult' ? 'adult' : 'general'
  try {
    return await $fetch(`${agentBase}/api/role-models?audience=${audience}`, {
      headers: { Authorization: auth },
      timeout: 8000,
    })
  } catch (e: any) {
    throw createError({
      statusCode: e?.response?.status || 502,
      statusMessage: 'Role models unavailable',
    })
  }
})
