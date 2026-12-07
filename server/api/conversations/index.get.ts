/**
 * 会话列表转发(M3.2) —— 透传 Authorization 头给 Agent 服务鉴权。
 * 2026-11-17 起支持 ?mode=chat|role，按模块隔离会话。
 */
export default defineEventHandler(async (event) => {
  const agentBase = (process.env.AGENT_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
  const auth = getHeader(event, 'authorization')
  const q = getQuery(event)
  const mode = typeof q.mode === 'string' && q.mode ? q.mode : ''
  const audience = typeof q.audience === 'string' && q.audience ? q.audience : ''
  const params = new URLSearchParams()
  if (mode) params.set('mode', mode)
  if (audience) params.set('audience', audience)
  const query = params.toString() ? `?${params.toString()}` : ''

  let res: Response
  try {
    res = await fetch(`${agentBase}/api/conversations${query}`, {
      headers: auth ? { Authorization: auth } : {},
    })
  } catch {
    throw createError({ statusCode: 502, statusMessage: 'Agent service unavailable' })
  }

  setResponseStatus(event, res.status)
  return res.json()
})
