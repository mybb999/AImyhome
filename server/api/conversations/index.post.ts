/**
 * 新建会话转发(M3.2) —— 透传 Authorization 头给 Agent 服务鉴权。
 * 2026-11-17 起支持 body { mode: 'chat'|'role' }，按模块隔离会话。
 */
export default defineEventHandler(async (event) => {
  const agentBase = (process.env.AGENT_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
  const auth = getHeader(event, 'authorization')
  const body = await readBody(event).catch(() => null)

  let res: Response
  try {
    res = await fetch(`${agentBase}/api/conversations`, {
      method: 'POST',
      headers: {
        ...(auth ? { Authorization: auth } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw createError({ statusCode: 502, statusMessage: 'Agent service unavailable' })
  }

  setResponseStatus(event, res.status)
  return res.json()
})
