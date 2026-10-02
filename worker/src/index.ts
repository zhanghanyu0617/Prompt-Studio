/**
 * Supabase 反向代理 Worker
 * ============================================================================
 *
 * 为什么需要它：
 *   `*.supabase.co` 在部分网络环境下无法访问，浏览器会直接抛 "Failed to fetch"。
 *   这个 Worker 把请求转发到上游 Supabase，对外只暴露我们自己的域名，
 *   从而绕开对 supabase.co 的封锁。
 *
 * 代理范围（缺一不可）：
 *   /auth/v1/*       登录、注册、刷新 token
 *   /rest/v1/*       PostgREST 数据库读写
 *   /functions/v1/*  Edge Functions
 *   /storage/v1/*    Storage（历史记录里的图片与视频）
 *   /realtime/v1/*   WebSocket（当前项目未用，但保留透传能力）
 *
 * 部署：wrangler deploy
 */

interface Env {
  /** 上游 Supabase 项目地址，例如 https://xxxx.supabase.co */
  SUPABASE_ORIGIN: string
  /** 允许的跨域来源，逗号分隔；填 * 表示不限制 */
  ALLOWED_ORIGINS?: string
}

/** 允许代理的路径前缀，其余一律 404，避免变成开放代理。 */
const PROXY_PREFIXES = [
  '/auth/v1',
  '/rest/v1',
  '/functions/v1',
  '/storage/v1',
  '/realtime/v1',
]

/**
 * 需要透传给上游的请求头。
 * 采用白名单而非黑名单：黑名单容易漏掉关键头（比如 apikey），
 * 而白名单能确保不会把 Cloudflare 的内部头泄漏给上游。
 */
const FORWARD_REQUEST_HEADERS = [
  'accept',
  'accept-encoding',
  'accept-language',
  'apikey',
  'authorization',
  'cache-control',
  'content-type',
  'cookie',
  'prefer',
  'range',
  'x-client-info',
  'x-supabase-api-version',
  'x-upsert',
  'if-none-match',
  'if-modified-since',
]

/**
 * 响应头白名单。
 * 注意：这里**刻意不含** access-control-* —— CORS 头由本 Worker 统一写，
 * 否则会和上游返回的 CORS 头叠加成重复头，浏览器会直接拒绝。
 */
const FORWARD_RESPONSE_HEADERS = [
  'cache-control',
  'content-disposition',
  'content-encoding',
  'content-language',
  'content-length',
  'content-range',
  'content-type',
  'date',
  'etag',
  'expires',
  'last-modified',
  'location',
  'vary',
  'x-supabase-api-version',
]

function resolveAllowOrigin(request: Request, env: Env): string {
  const raw = (env.ALLOWED_ORIGINS ?? '*').trim()
  if (raw === '*' || raw === '') return '*'

  const origin = request.headers.get('Origin') ?? ''
  const allowed = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  // 命中白名单就回显具体 origin（这样才支持带 cookie 的请求）
  if (allowed.includes(origin)) return origin
  // 未命中：仍返回第一个，让浏览器自己决定（预检会失败，从而拦截非法来源）
  return allowed[0] ?? '*'
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const allowOrigin = resolveAllowOrigin(request, env)
  const headers: Record<string, string> = {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD',
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, prefer, range, x-upsert, x-supabase-api-version',
    'Access-Control-Expose-Headers':
      'content-range, content-length, content-disposition, x-supabase-api-version',
    'Access-Control-Max-Age': '86400',
  }
  // 回显 origin 时必须带 Vary，否则 CDN 会把 A 站的响应发给 B 站
  if (allowOrigin !== '*') headers['Vary'] = 'Origin'
  return headers
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const cors = corsHeaders(request, env)

    // 预检直接放行，不转发到上游
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors })
    }

    // 只代理白名单路径，防止有人拿它当通用代理刷流量
    const allowed = PROXY_PREFIXES.some(
      (p) => url.pathname === p || url.pathname.startsWith(p + '/'),
    )
    if (!allowed) {
      return new Response(JSON.stringify({ error: 'Not found', path: url.pathname }), {
        status: 404,
        headers: { ...cors, 'Content-Type': 'application/json' },
      })
    }

    const origin = (env.SUPABASE_ORIGIN ?? '').replace(/\/+$/, '')
    if (!origin) {
      return new Response(JSON.stringify({ error: 'SUPABASE_ORIGIN 未配置' }), {
        status: 500,
        headers: { ...cors, 'Content-Type': 'application/json' },
      })
    }

    // 构造上游 URL：保留完整 path 与 query
    const target = new URL(url.pathname + url.search, origin)

    // 组装转发请求头
    const headers = new Headers()
    for (const name of FORWARD_REQUEST_HEADERS) {
      const v = request.headers.get(name)
      if (v !== null) headers.set(name, v)
    }
    // Host 必须改写成上游域名，否则 Supabase 认不出是哪个项目
    headers.set('Host', new URL(origin).host)
    // 用真实客户端 IP 替换掉 Cloudflare 的，避免上游看到一堆 CF 内网地址
    const ip = request.headers.get('CF-Connecting-IP')
    if (ip) headers.set('X-Forwarded-For', ip)

    const isUpgrade = request.headers.get('Upgrade')?.toLowerCase() === 'websocket'

    let upstream: Response
    try {
      upstream = await fetch(target.toString(), {
        method: request.method,
        headers,
        // GET/HEAD 不能带 body，否则 fetch 会抛错
        body:
          request.method === 'GET' || request.method === 'HEAD'
            ? undefined
            : request.body,
        redirect: 'manual',
      })
    } catch (e) {
      return new Response(
        JSON.stringify({ error: '上游请求失败: ' + (e as Error).message }),
        { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } },
      )
    }

    // WebSocket 升级必须整体透传响应，不能重建
    if (isUpgrade && upstream.webSocket) {
      return new Response(null, {
        status: 101,
        webSocket: upstream.webSocket,
        headers: { ...cors, Upgrade: 'websocket' },
      })
    }

    // 组装响应头：白名单 + 自写 CORS
    const outHeaders = new Headers()
    for (const name of FORWARD_RESPONSE_HEADERS) {
      const v = upstream.headers.get(name)
      if (v !== null) outHeaders.set(name, v)
    }
    for (const [k, v] of Object.entries(cors)) outHeaders.set(k, v)

    // body 直接流式透传，不缓冲 —— 图片/视频可能很大
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: outHeaders,
    })
  },
}
