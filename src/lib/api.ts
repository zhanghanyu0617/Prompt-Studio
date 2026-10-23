import { supabase, SUPABASE_URL } from './supabase'

/** 调用 Edge Function（自动携带用户 JWT），统一处理错误。 */
export async function invoke<T = any>(name: string, body?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let msg = error.message
    try {
      const ctx = (error as unknown as { context?: { json: () => Promise<unknown> } }).context
      if (ctx) {
        const j = (await ctx.json()) as { error?: string }
        if (j?.error) msg = j.error
      }
    } catch {
      /* ignore */
    }
    throw new Error(msg)
  }
  if (data && typeof data === 'object' && (data as { ok?: boolean }).ok === false) {
    throw new Error((data as { error?: string }).error || '请求失败')
  }
  return data as T
}

/** 调用 Edge Function 的 GET 接口（带 query 参数）。 */
export async function invokeGet<T = any>(name: string, params: Record<string, string> = {}): Promise<T> {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  const token = session?.access_token
  const url = `${SUPABASE_URL}/functions/v1/${name}?${new URLSearchParams(params)}`
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token ?? ''}` } })
  const j = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string } & T
  if (!res.ok) throw new Error(j.error || `请求失败 (${res.status})`)
  if (j.ok === false) throw new Error(j.error || '请求失败')
  return j as T
}

/** 通用 Edge Function 调用（可指定方法/查询参数/请求体）。 */
export async function invokeHttp<T = any>(
  name: string,
  opts: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: Record<string, unknown>; query?: Record<string, string> } = {},
): Promise<T> {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  const token = session?.access_token
  const qs = opts.query ? `?${new URLSearchParams(opts.query)}` : ''
  const url = `${SUPABASE_URL}/functions/v1/${name}${qs}`
  const res = await fetch(url, {
    method: opts.method ?? 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  })
  const j = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string } & T
  if (!res.ok) throw new Error(j.error || `请求失败 (${res.status})`)
  if (j.ok === false) throw new Error(j.error || '请求失败')
  return j as T
}

/** 判断当前用户是否为管理员（走 SECURITY DEFINER 的 is_admin()，绕过 admin_users 的递归 RLS）。 */
export async function isCurrentUserAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_admin')
  if (error) return false
  return !!data
}

/**
 * 把 Storage 的路径拼成可访问的完整地址。
 *
 * 后端存进数据库的是相对路径（形如 /storage/v1/object/public/generations/...），
 * 而不是绝对地址 —— 这样换代理域名时不需要动历史数据。
 *
 * 四种输入都要能正确处理：
 *   1. 空值                          → 返回空串，调用方自行判空
 *   2. 上游绝对地址（含 supabase.co） → 改写成同域代理，否则国内加载不出图
 *   3. 其它绝对地址（外部图床直链）    → 原样返回
 *   4. 相对路径（以 / 开头）          → 拼当前 SUPABASE_URL
 */
export function publicStorageUrl(pathOrUrl: string | null | undefined): string {
  if (!pathOrUrl) return ''
  const raw = String(pathOrUrl)

  // 历史数据里可能存的是上游绝对地址；同样改走代理，否则这些图片在国内打不开
  const upstream = String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')
  if (upstream && raw.startsWith(upstream)) return `${SUPABASE_URL}${raw.slice(upstream.length)}`

  if (/^https?:\/\//i.test(raw)) return raw
  return `${SUPABASE_URL}${raw.startsWith('/') ? '' : '/'}${raw}`
}
