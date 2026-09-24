import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { sb } from './supabase.ts';

const URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** 解析 Authorization 头里的 JWT，返回用户对象或 null。 */
export async function getUser(req: Request) {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer/i, '').trim();
  if (!token) return null;
  const { data, error } = await sb(false).auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

export async function requireUser(req: Request) {
  const u = await getUser(req);
  if (!u) throw new HttpError(401, '未登录或登录已过期');
  return u;
}

/** 以调用者身份（RLS 生效）创建客户端。 */
export function asUser(token: string): SupabaseClient {
  return createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

/**
 * 要求管理员身份。
 * 复用数据库中已有的 is_admin()（SECURITY DEFINER），
 * 以调用者身份调用，避免 admin_users 的递归 RLS。
 */
export async function requireAdmin(req: Request): Promise<{ id: string; email?: string }> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer/i, '').trim();
  if (!token) throw new HttpError(401, '未登录或登录已过期');

  const client = asUser(token);
  const { data: userData, error: userErr } = await client.auth.getUser(token);
  if (userErr || !userData.user) throw new HttpError(401, '未登录或登录已过期');

  const { data: isAdmin, error: adminErr } = await client.rpc('is_admin');
  if (adminErr) throw new HttpError(500, '权限校验失败: ' + adminErr.message);
  if (!isAdmin) throw new HttpError(403, '需要管理员权限');

  return { id: userData.user.id, email: userData.user.email ?? undefined };
}
