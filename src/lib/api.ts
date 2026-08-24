import { supabase } from './supabase'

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
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${name}?${new URLSearchParams(params)}`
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
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${name}${qs}`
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
