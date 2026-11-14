/**
 * site-config —— 站点展示配置：是否开放在线支付 + 管理员联系邮箱
 *
 *   GET / POST  公开读 { payments_enabled, contact_email, email_verify }
 *   PATCH       管理员写（自行校验 JWT + is_admin）
 *
 * 为什么要有它：目前没有可用的支付平台，用户端一律改为「联系管理员开通」。
 * 但这个状态不能写死在前端，否则将来接上网关还得改代码发版。存进
 * app_secrets，后台改完立即生效。
 *
 * 安全：verify_jwt = false（未登录页面也要读得到联系方式），所以读接口只输出
 * 白名单里的两个字段；写接口自己做管理员校验。
 *
 * 单文件自包含（不 import _shared/*），部署只需上传这一个 index.ts，
 * 逻辑与 _shared/{cors,supabase,auth,secrets}.ts 等价。
 */
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

/** 后台没配时的兜底联系方式 —— 保证用户永远能找到人。 */
const DEFAULT_CONTACT_EMAIL = '3766253251@qq.com';

/** 轻量邮箱校验：够挡手滑即可，不追求 RFC 完整。 */
function isEmail(v: string): boolean {
  const at = v.indexOf('@');
  const dot = v.lastIndexOf('.');
  return at > 0 && dot > at + 1 && dot < v.length - 1 && v.indexOf(' ') === -1;
}

/** 3766253251@qq.com → 3766253251，用户可直接在 QQ 里加人。 */
function qqOf(email: string): string | null {
  const suffix = '@qq.com';
  if (!email.toLowerCase().endsWith(suffix)) return null;
  const head = email.slice(0, email.length - suffix.length);
  const allDigits = head.length > 0 && [...head].every((c) => c >= '0' && c <= '9');
  return allDigits ? head : null;
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS, PATCH',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function serviceClient(): SupabaseClient {
  return createClient(URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

const secretCache = new Map<string, string>();

async function getSecret(key: string): Promise<string> {
  if (secretCache.has(key)) return secretCache.get(key)!;
  const env = Deno.env.get(key);
  if (env) {
    secretCache.set(key, env);
    return env;
  }
  const { data, error } = await serviceClient().from('app_secrets').select('value').eq('key', key).maybeSingle();
  if (!error && data && typeof data.value === 'string') {
    secretCache.set(key, data.value);
    return data.value;
  }
  return '';
}

/** 管理员校验：验 JWT，再以调用者身份跑 is_admin()（避开 admin_users 递归 RLS）。 */
async function requireAdmin(req: Request): Promise<void> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer/i, '').trim();
  if (!token) throw new HttpError(401, '未登录或登录已过期');

  const client = createClient(URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: user, error } = await client.auth.getUser(token);
  if (error || !user.user) throw new HttpError(401, '未登录或登录已过期');

  const { data: isAdmin, error: adminErr } = await client.rpc('is_admin');
  if (adminErr) throw new HttpError(500, '权限校验失败: ' + adminErr.message);
  if (!isAdmin) throw new HttpError(403, '需要管理员权限');
}

/** 只有明确写成 1/true/on/yes 才算开启，其余一律关闭。 */
const toBool = (v: string) => ['1', 'true', 'on', 'yes'].includes(v.trim().toLowerCase());

/** 未配置视为开启 —— 注册验证码默认就是开的 */
async function emailVerifyOn(): Promise<boolean> {
  const v = (await getSecret('EMAIL_VERIFY_ENABLED')).trim();
  return v === '' ? true : toBool(v);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    // 公开读。POST 也支持：前端用 supabase.functions.invoke（固定 POST）。
    if (req.method === 'GET' || req.method === 'POST') {
      const email = (await getSecret('CONTACT_EMAIL')).trim() || DEFAULT_CONTACT_EMAIL;
      return json({
        ok: true,
        payments_enabled: toBool(await getSecret('PAYMENTS_ENABLED')),
        contact_email: email,
        contact_qq: qqOf(email),
        // 注册是否需要邮箱验证码：未配置时按开启处理（线上一直是开的）
        email_verify: await emailVerifyOn(),
      });
    }

    if (req.method === 'PATCH') {
      await requireAdmin(req);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const updates: Record<string, string> = {};

      if (typeof body.payments_enabled === 'boolean') {
        updates.PAYMENTS_ENABLED = body.payments_enabled ? '1' : '0';
      }
      if (typeof body.email_verify === 'boolean') {
        updates.EMAIL_VERIFY_ENABLED = body.email_verify ? '1' : '0';
      }
      if (typeof body.contact_email === 'string') {
        const email = body.contact_email.trim();
        if (!isEmail(email)) throw new HttpError(400, '联系邮箱格式不正确');
        updates.CONTACT_EMAIL = email;
      }
      if (Object.keys(updates).length === 0) throw new HttpError(400, '没有需要更新的配置');

      const sup = serviceClient();
      for (const [key, value] of Object.entries(updates)) {
        const { error } = await sup.from('app_secrets').upsert({ key, value }, { onConflict: 'key' });
        if (error) throw new HttpError(500, `保存 ${key} 失败: ${error.message}`);
        secretCache.delete(key); // 写完必须清缓存，否则实例还返回旧值
      }

      const email = (await getSecret('CONTACT_EMAIL')).trim() || DEFAULT_CONTACT_EMAIL;
      return json({
        ok: true,
        updated: Object.keys(updates),
        payments_enabled: toBool(await getSecret('PAYMENTS_ENABLED')),
        contact_email: email,
        email_verify: await emailVerifyOn(),
      });
    }

    throw new HttpError(405, '不支持的方法');
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    console.error('site-config 失败:', (e as Error).message);
    return json({ ok: false, error: (e as Error).message }, status);
  }
});
