// @ts-nocheck
/**
 * 同域反向代理 —— 把本站的 /sb/* 转发到 Supabase。
 *
 * 【为什么需要】
 * 前端原本直连 https://<project>.supabase.co。该域名在部分网络（尤其国内
 * 移动网络）下无法直连，浏览器表现为登录/加载时直接 "Failed to fetch"：
 * 请求还没发出去就失败，连 HTTP 状态码都拿不到，用户完全无从判断。
 *
 * 站点本身就跑在 Cloudflare Pages 上，于是这里用 Pages Function 做一层
 * 同域反向代理：
 *
 *     https://<本站>/sb/auth/v1/token
 *        → https://<project>.supabase.co/auth/v1/token
 *
 * 同域请求不会被网络层拦截，也省掉了跨域预检。前端只需把 baseURL 换成
 * `${location.origin}/sb`（见 src/lib/supabase.ts），其余代码零改动。
 *
 * 【转发要点】
 *   - 保留 Authorization / apikey 等全部请求头，只改写 Origin；
 *   - 透传请求体（含 Storage 的 multipart 上传）；
 *   - 去掉会干扰 Cloudflare 的编码/长度头；
 *   - 3xx 重定向的 Location 改回同域，避免把浏览器又打回 supabase.co。
 */

const SUPABASE_ORIGIN = 'https://afyeslpcmqyzajasxssh.supabase.co'
const PREFIX = '/sb'

export const onRequest = async (context) => {
  const req = context.request
  const url = new URL(req.url)

  if (!url.pathname.startsWith(PREFIX)) {
    return new Response('Not Found', { status: 404 })
  }

  const rest = url.pathname.slice(PREFIX.length) || '/'

  // 健康检查：用来确认这层代理是否真的部署生效（前端切换前会先打这个）
  if (rest === '/__health') {
    return new Response(JSON.stringify({ ok: true, proxying: SUPABASE_ORIGIN, build: 'sb-2026-11-14' }), {
      status: 200,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    })
  }

  const target = new URL(rest + url.search, SUPABASE_ORIGIN)

  const headers = new Headers(req.headers)
  headers.delete('host')
  headers.delete('referer')
  // 服务端 fetch 本就绕过 CORS，但仍把 Origin 归一到上游自身，
  // 免得 Supabase 的 CORS 白名单把同域来源当成陌生来源拒掉。
  headers.set('origin', SUPABASE_ORIGIN)

  // 让上游看到真实客户端 IP。不设的话 Supabase 只会看到 Cloudflare 的出口 IP，
  // 结果是全站用户共用一个 IP —— 邮箱验证码那类「同 IP 每小时 N 次」的限流会直接误伤。
  const clientIp = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-real-ip')
  if (clientIp) {
    headers.set('x-forwarded-for', clientIp)
    headers.set('cf-connecting-ip', clientIp)
    // 自定义头：Supabase 网关会用自己的连接地址覆盖 cf-connecting-ip，
    // 这个头不会被改写，下游函数优先读它。
    headers.set('x-client-ip', clientIp)
  }

  const method = req.method.toUpperCase()
  const hasBody = method !== 'GET' && method !== 'HEAD'

  let upstream
  try {
    upstream = await fetch(target.toString(), {
      method,
      headers,
      body: hasBody ? req.body : undefined,
      redirect: 'manual',
    })
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: `代理到上游失败: ${(e && e.message) || e}` }), {
      status: 502,
      headers: { 'content-type': 'application/json' },
    })
  }

  const resHeaders = new Headers(upstream.headers)
  // Cloudflare 自行管理这些，透传会导致响应异常
  resHeaders.delete('content-encoding')
  resHeaders.delete('content-length')
  resHeaders.delete('transfer-encoding')
  // 同域访问不需要 CORS 头
  resHeaders.delete('access-control-allow-origin')
  resHeaders.delete('access-control-allow-credentials')
  resHeaders.delete('access-control-expose-headers')

  // 上游若要求跳转，把 Location 改回同域，避免浏览器又被带回 supabase.co
  const loc = resHeaders.get('location')
  if (loc && loc.startsWith(SUPABASE_ORIGIN)) {
    resHeaders.set('location', PREFIX + loc.slice(SUPABASE_ORIGIN.length))
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: resHeaders,
  })
}
