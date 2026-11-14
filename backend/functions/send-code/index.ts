/**
 * send-code —— 给指定邮箱发 6 位验证码（注册用）。
 *   POST { email, scene? } -> { ok, expires_in, cooldown, masked }
 *
 * 走 QQ 邮箱 SMTP（smtp.qq.com:465，授权码登录），凭据在 app_secrets：
 *   SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / SMTP_FROM_NAME
 * 换服务商只改这几个值，不用重新部署。
 *
 * 三层频控（都查 email_codes 表）：同邮箱 60 秒 1 封、1 小时 5 封、同 IP 1 小时 20 封。
 *
 * 单文件自包含：SMTP 客户端也在这里，部署只传这一个 index.ts。
 */
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TTL = 600; // 验证码有效期（秒）
const COOLDOWN = 60; // 同邮箱冷却（秒）
const PER_EMAIL_HOUR = 5;
const PER_IP_HOUR = 20;
const HOUR_MS = 3600000;
const CRLF = String.fromCharCode(13, 10);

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

const client = () =>
  createClient(URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const secretCache = new Map<string, string>();

async function getSecret(key: string): Promise<string> {
  if (secretCache.has(key)) return secretCache.get(key)!;
  const env = Deno.env.get(key);
  if (env) {
    secretCache.set(key, env);
    return env;
  }
  const { data, error } = await client().from('app_secrets').select('value').eq('key', key).maybeSingle();
  if (!error && data && typeof data.value === 'string') {
    secretCache.set(key, data.value);
    return data.value;
  }
  return '';
}

/* ─────────── 极简 SMTP 客户端（握手 → AUTH LOGIN → MAIL/RCPT/DATA） ─────────── */

const enc = new TextEncoder();
const dec = new TextDecoder();

class Session {
  #text = '';
  #buf = new Uint8Array(16384);

  constructor(private conn: Deno.Conn) {}

  async #readLine(): Promise<string> {
    while (!this.#text.includes(String.fromCharCode(10))) {
      const n = await this.conn.read(this.#buf);
      if (n === null) throw new Error('SMTP 连接被上游关闭');
      this.#text += dec.decode(this.#buf.subarray(0, n));
    }
    const i = this.#text.indexOf(String.fromCharCode(10));
    let line = this.#text.slice(0, i);
    this.#text = this.#text.slice(i + 1);
    if (line.endsWith(String.fromCharCode(13))) line = line.slice(0, -1);
    return line;
  }

  /** 多行响应：第 4 个字符是 '-' 表示还有后续行 */
  async reply(): Promise<{ code: number; text: string }> {
    const lines: string[] = [];
    for (let i = 0; i < 60; i++) {
      const line = await this.#readLine();
      lines.push(line);
      if (line.length < 4 || line[3] !== '-') break;
    }
    const last = lines[lines.length - 1] ?? '';
    return { code: Number(last.slice(0, 3)) || 0, text: lines.join(' | ') };
  }

  async #write(s: string) {
    await this.conn.write(enc.encode(s));
  }

  async expect(codes: number[], what: string) {
    const r = await this.reply();
    if (!codes.includes(r.code)) throw new Error(what + ' 失败（' + r.code + '）：' + r.text.slice(0, 240));
  }

  async say(line: string, codes: number[], what: string) {
    await this.#write(line + CRLF);
    await this.expect(codes, what);
  }

  async auth(user: string, pass: string) {
    await this.#write('AUTH LOGIN' + CRLF);
    await this.expect([334], 'SMTP 认证');
    await this.#write(btoa(user) + CRLF);
    await this.expect([334], 'SMTP 账号');
    await this.#write(btoa(pass) + CRLF);
    await this.expect([235], 'SMTP 密码');
  }

  async body(raw: string) {
    await this.#write(raw + CRLF + '.' + CRLF);
    await this.expect([250], '投递邮件');
  }

  close() {
    try {
      this.conn.close();
    } catch {
      /* 已关闭 */
    }
  }
}

function toBase64(s: string): string {
  const bytes = enc.encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** base64 + 每 76 字符折行（MIME 惯例） */
function b64Lines(s: string): string {
  return (toBase64(s).match(/.{1,76}/g) ?? ['']).join(CRLF);
}

/** 含中文的头必须用 encoded-word，否则收件箱里是乱码 */
function encodeHeader(s: string): string {
  let ascii = true;
  for (const c of s) {
    const code = c.charCodeAt(0);
    if (code < 32 || code > 126) {
      ascii = false;
      break;
    }
  }
  return ascii ? s : '=?UTF-8?B?' + toBase64(s) + '?=';
}

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(label + ' 超时（' + ms + 'ms）')), ms)),
  ]);
}

async function sendMail(cfg: Smtp, mail: { to: string; subject: string; text: string; html: string }) {
  const task = (async () => {
    const conn = await Deno.connectTls({ hostname: cfg.host, port: cfg.port });
    const s = new Session(conn);
    try {
      await s.expect([220], 'SMTP 握手');
      await s.say('EHLO ' + cfg.host, [250], 'EHLO');
      await s.auth(cfg.user, cfg.pass);
      // QQ 邮箱不允许伪造发件人，From 必须是登录账号本身
      await s.say('MAIL FROM:<' + cfg.user + '>', [250], 'MAIL FROM');
      await s.say('RCPT TO:<' + mail.to + '>', [250, 251], 'RCPT TO');
      await s.say('DATA', [354], 'DATA');

      const boundary = 'ps_' + crypto.randomUUID().replace(/-/g, '');
      const headers = [
        'From: ' + encodeHeader(cfg.fromName) + ' <' + cfg.user + '>',
        'To: <' + mail.to + '>',
        'Subject: ' + encodeHeader(mail.subject),
        'Date: ' + new Date().toUTCString(),
        'Message-ID: <' + crypto.randomUUID() + '@' + cfg.host + '>',
        'MIME-Version: 1.0',
        'Content-Type: multipart/alternative; boundary="' + boundary + '"',
      ].join(CRLF);

      const part = (type: string, body: string) =>
        [
          '--' + boundary,
          'Content-Type: ' + type + '; charset=utf-8',
          'Content-Transfer-Encoding: base64',
          '',
          b64Lines(body),
        ].join(CRLF);

      const raw = [headers, '', part('text/plain', mail.text), part('text/html', mail.html), '--' + boundary + '--'].join(
        CRLF,
      );

      await s.body(raw);
      await s.say('QUIT', [221], 'QUIT').catch(() => undefined);
    } finally {
      s.close();
    }
  })();

  await withTimeout(task, 15000, '发送邮件');
}

/* ─────────── 业务 ─────────── */

interface Smtp {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromName: string;
}

function sixDigits(): string {
  const a = new Uint32Array(1);
  do {
    crypto.getRandomValues(a); // 拒绝采样，避免取模偏斜
  } while (a[0] >= 4294000000);
  return String(a[0] % 1000000).padStart(6, '0');
}

/** 3766253251@qq.com → 3******1@qq.com，响应里只给掩码 */
function mask(email: string): string {
  const at = email.indexOf('@');
  if (at < 1) return email;
  const name = email.slice(0, at);
  const head = name.slice(0, 1);
  const tail = name.length > 2 ? name.slice(-1) : '';
  return head + '*'.repeat(Math.max(3, Math.min(6, name.length - 2))) + tail + email.slice(at);
}

async function smtpConfig(): Promise<Smtp> {
  const host = (await getSecret('SMTP_HOST')).trim() || 'smtp.qq.com';
  const port = Number((await getSecret('SMTP_PORT')).trim() || '465') || 465;
  const user = (await getSecret('SMTP_USER')).trim();
  const pass = (await getSecret('SMTP_PASS')).trim();
  if (!user || !pass) throw new HttpError(500, '邮件服务尚未配置，请联系管理员');
  return { host, port, user, pass, fromName: (await getSecret('SMTP_FROM_NAME')).trim() || 'Prompt Studio' };
}

function mailBody(code: string, minutes: number, site: string) {
  const text = [
    '你的验证码是 ' + code,
    '',
    minutes + ' 分钟内有效，只能使用一次。',
    '如果不是你本人操作，忽略这封邮件即可。',
    site ? '—— ' + site : '',
  ]
    .filter(Boolean)
    .join(String.fromCharCode(10));

  const html = [
    '<!doctype html><html><body style="margin:0;padding:32px 16px;background:#f5f5f7;',
    "font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;\">",
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" ',
    'style="max-width:460px;margin:0 auto;background:#fff;border-radius:16px;">',
    '<tr><td style="padding:36px 32px;">',
    '<div style="font-size:15px;font-weight:700;color:#111;">Prompt Studio</div>',
    '<div style="font-size:12px;color:#9ca3af;margin-top:2px;">AI 创作工作站</div>',
    '<div style="height:26px;"></div>',
    '<div style="font-size:14px;color:#374151;line-height:1.7;">你正在注册账号，验证码是：</div>',
    '<div style="margin:18px 0;padding:16px 0;background:#fafafa;border-radius:12px;text-align:center;">',
    '<span style="font-family:Menlo,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:8px;',
    'color:#111;">' + code + '</span></div>',
    '<div style="font-size:13px;color:#6b7280;line-height:1.8;">验证码 ' + minutes + ' 分钟内有效，只能使用一次。<br>',
    '如果不是你本人操作，忽略这封邮件即可，你的邮箱不会被注册。</div>',
    '<div style="margin-top:26px;padding-top:14px;border-top:1px solid #f0f0f0;font-size:12px;color:#9ca3af;">',
    '这封邮件由系统自动发送，请勿直接回复。</div>',
    '</td></tr></table></body></html>',
  ].join('');

  return { text, html };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    if (req.method !== 'POST') throw new HttpError(405, '方法不支持');
    const body = await req.json().catch(() => ({}));
    const email = String(body.email ?? '').trim().toLowerCase();
    const scene = String(body.scene ?? 'register').trim() || 'register';

    if (!EMAIL_RE.test(email)) throw new HttpError(400, '邮箱格式不正确');

    // 走 /sb 代理时，Supabase 网关会用 Cloudflare 出口地址覆盖 cf-connecting-ip，
    // 只有代理写的 x-client-ip 能还原真实来源；直连时退回标准头。
    const ip =
      (req.headers.get('x-client-ip') ??
        req.headers.get('x-forwarded-for') ??
        req.headers.get('cf-connecting-ip') ??
        '')
        .split(',')[0]
        .trim() || null;
    const admin: SupabaseClient = client();

    const { data: exists } = await admin.from('users').select('id').eq('email', email).maybeSingle();
    if (exists) throw new HttpError(409, '该邮箱已注册，请直接登录');

    const since = new Date(Date.now() - HOUR_MS).toISOString();

    const { data: recent } = await admin
      .from('email_codes')
      .select('created_at')
      .eq('email', email)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(1);

    if (recent?.length) {
      const waited = (Date.now() - new Date(recent[0].created_at).getTime()) / 1000;
      if (waited < COOLDOWN) throw new HttpError(429, '操作过于频繁，请 ' + Math.ceil(COOLDOWN - waited) + ' 秒后再试');
    }

    const { count: emailCount } = await admin
      .from('email_codes')
      .select('id', { count: 'exact', head: true })
      .eq('email', email)
      .gte('created_at', since);
    if ((emailCount ?? 0) >= PER_EMAIL_HOUR) throw new HttpError(429, '该邮箱获取验证码次数过多，请 1 小时后再试');

    if (ip) {
      const { count: ipCount } = await admin
        .from('email_codes')
        .select('id', { count: 'exact', head: true })
        .eq('ip', ip)
        .gte('created_at', since);
      if ((ipCount ?? 0) >= PER_IP_HOUR) throw new HttpError(429, '当前网络获取验证码次数过多，请 1 小时后再试');
    }

    const code = sixDigits();
    const { data: row, error: insErr } = await admin
      .from('email_codes')
      .insert({ email, code, scene, ip, expires_at: new Date(Date.now() + TTL * 1000).toISOString() })
      .select('id')
      .single();
    if (insErr || !row) throw new HttpError(500, '验证码生成失败: ' + (insErr?.message ?? '未知错误'));

    const cfg = await smtpConfig();
    const { text, html } = mailBody(code, TTL / 60, (await getSecret('PUBLIC_SITE_URL')).trim());

    try {
      await sendMail(cfg, { to: email, subject: '【Prompt Studio】注册验证码 ' + code, text, html });
    } catch (e) {
      // 发不出去就删掉这条码，否则 60 秒冷却会把用户卡在原地
      await admin.from('email_codes').delete().eq('id', row.id);
      const detail = (e as Error).message;
      console.error('发信失败:', detail);
      // 上游 550 + recipient/exist：地址本身不存在，多半是用户打错了，
      // 跟「服务挂了」不是一回事，提示要说清楚。
      if (detail.includes('550') && /recipient|exist|account/i.test(detail)) {
        throw new HttpError(400, '该邮箱地址不存在，请检查后重试');
      }
      throw new HttpError(502, '验证码发送失败，请稍后重试或联系管理员');
    }

    // 顺手清掉 24 小时前的记录，表不会无限长
    await admin.from('email_codes').delete().lt('created_at', new Date(Date.now() - 24 * HOUR_MS).toISOString());

    return json({ ok: true, expires_in: TTL, cooldown: COOLDOWN, masked: mask(email) });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    console.error('send-code 失败:', (e as Error).message);
    return json({ ok: false, error: (e as Error).message }, status);
  }
});
