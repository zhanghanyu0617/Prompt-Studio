/**
 * register —— 注册：邀请码 + 邮箱验证码 → 建号 → 核销邀请码发额度。
 *
 *   POST { email, password, username?, invite_code, code }
 *
 * 邮箱验证码由 send-code 发出去，这里只负责校验消费。后台可用
 * EMAIL_VERIFY_ENABLED=0 临时关掉（邮件服务故障时不至于全员注册不了）。
 *
 * 单文件自包含（不 import _shared/*），部署只要传这一个 index.ts。
 */
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 同一个验证码最多试 5 次，防止六位数被穷举 */
const MAX_ATTEMPTS = 5;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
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

const toBool = (v: string) => ['1', 'true', 'on', 'yes'].includes(v.trim().toLowerCase());

/**
 * 校验并消费邮箱验证码。
 *
 * 消费用条件更新（`where consumed_at is null`），并发下只有一次能成功。
 * 输错则 attempts+1，超过上限这条码作废，必须重新获取。
 */
async function verifyEmailCode(admin: SupabaseClient, email: string, code: string, scene: string): Promise<void> {
  if (!/^\d{6}$/.test(code)) throw new HttpError(400, '请输入 6 位邮箱验证码');

  const { data: rows, error } = await admin
    .from('email_codes')
    .select('id, code, attempts')
    .eq('email', email)
    .eq('scene', scene)
    .is('consumed_at', null)
    .gte('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1);

  if (error) throw new HttpError(500, '验证码校验失败: ' + error.message);

  const rec = rows?.[0];
  if (!rec) throw new HttpError(400, '验证码已过期，请重新获取');
  if ((rec.attempts ?? 0) >= MAX_ATTEMPTS) throw new HttpError(429, '验证码错误次数过多，请重新获取');

  if (rec.code !== code) {
    await admin.from('email_codes').update({ attempts: (rec.attempts ?? 0) + 1 }).eq('id', rec.id);
    throw new HttpError(400, '验证码不正确');
  }

  const { data: consumed } = await admin
    .from('email_codes')
    .update({ consumed_at: new Date().toISOString() })
    .eq('id', rec.id)
    .is('consumed_at', null)
    .select('id');

  if (!consumed?.length) throw new HttpError(400, '验证码已被使用，请重新获取');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    if (req.method !== 'POST') throw new HttpError(405, '方法不支持');
    const body = await req.json().catch(() => ({}));
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const username = String(body.username ?? '').trim() || email.split('@')[0];
    const inviteCode = String(body.invite_code ?? '').trim();
    const code = String(body.code ?? '').trim();

    if (!EMAIL_RE.test(email)) throw new HttpError(400, '邮箱格式不正确');
    if (password.length < 6) throw new HttpError(400, '密码至少 6 位');
    if (!inviteCode) throw new HttpError(400, '请输入邀请码');

    const admin = serviceClient();

    // 邀请码先做只读预检：核销要等用户建好之后。提前挡掉不合格的，
    // 免得验证码先被消费、用户却卡在邀请码上。
    const { data: pre, error: preErr } = await admin.rpc('check_invite_code', { p_code: inviteCode });
    if (preErr) throw new HttpError(500, '邀请码校验失败: ' + preErr.message);
    const preRes = pre as { ok: boolean; error?: string };
    if (!preRes?.ok) throw new HttpError(400, preRes?.error ?? '邀请码不可用');

    // 邮箱验证码：后台可用 EMAIL_VERIFY_ENABLED=0 关掉
    if (toBool(await getSecret('EMAIL_VERIFY_ENABLED'))) {
      await verifyEmailCode(admin, email, code, 'register');
    }

    // 验证码都消费了才撞上邮箱重复就太亏，先查一遍
    const { data: dup } = await admin.from('users').select('id').eq('email', email).maybeSingle();
    if (dup) throw new HttpError(409, '该邮箱已注册，请直接登录');

    const { data: newUser, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { nickname: username },
    });
    if (createErr || !newUser.user) throw new HttpError(400, createErr?.message ?? '创建用户失败');

    const { data: redeem, error: redeemErr } = await admin.rpc('redeem_invite_code', {
      p_code: inviteCode,
      p_user: newUser.user.id,
    });
    const redeemRes = redeem as { ok: boolean; error?: string; reward_quota?: number };
    if (redeemErr || !redeemRes?.ok) {
      await admin.auth.admin.deleteUser(newUser.user.id);
      throw new HttpError(400, redeemErr?.message ?? redeemRes?.error ?? '邀请码核销失败');
    }

    return json({ ok: true, userId: newUser.user.id, email, reward_quota: redeemRes.reward_quota ?? 0 });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    console.error('register 失败:', (e as Error).message);
    return json({ ok: false, error: (e as Error).message }, status);
  }
});
