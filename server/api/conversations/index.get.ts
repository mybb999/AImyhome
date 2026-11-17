/**
 * 会话列表转发(M3.2) —— 透传 Authorization 头给 Agent 服务鉴权。
 * 2026-11-17 起支持 ?mode=chat|role，按模块隔离会话。
 */
export default defineEventHandler(async (event) => {
  const agentBase = (process.env.AGENT_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
  const auth = getHeader(event, 'authorization')
  const mode = getQuery(event).mode
  const query = typeof mode === 'string' && mode
    ? `?mode=${encodeURIComponent(mode)}`
    : ''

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
