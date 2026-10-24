/**
 * payment-config —— 后台管理支付网关配置
 *
 *   GET                  读取当前配置（密钥脱敏）
 *   POST ?action=test    用当前配置探测网关连通性，返回人话诊断
 *   PATCH                更新配置（只改传入的字段，不传即保持原值）
 *
 * 【为什么需要它】
 * 支付网关是会换的 —— 服务商停运、跑路、涨价、换域名都属常态。之前换网关
 * 得改代码重新部署，对非技术使用者根本不现实。把「接口地址 / 商户号 /
 * 商户密钥 / 站点地址」收敛成这里的配置项，后台填完即时生效。
 *
 * 【为什么要「测试连接」】
 * 网关挂掉时前端只会拿到一个 HTTP 405/404，用户看到的是「支付网关异常」，
 * 但看不出到底是地址填错、被 IP 白名单拦了、还是对方整站已经停运。
 * 这个探测把常见故障翻译成人话，省掉一轮轮猜。
 *
 * 注意：探测**不会**创建真实订单，只发最小参数观察对方怎么回。
 */
import { json, preflight } from '../_shared/cors.ts';
import { sb } from '../_shared/supabase.ts';
import { HttpError, requireAdmin } from '../_shared/auth.ts';
import { getSecret, clearSecretCache } from '../_shared/secrets.ts';

/** 允许通过本接口读写的配置项。 */
const KEYS = ['PAY_MAPI_URL', 'PAY_MERCHANT_ID', 'PAY_MERCHANT_KEY', 'PUBLIC_SITE_URL'] as const;
type ConfigKey = (typeof KEYS)[number];

/** 需要脱敏的项（只露头尾，够对账即可）。 */
const SECRET_KEYS = new Set<string>(['PAY_MERCHANT_KEY']);

const PROBE_TIMEOUT_MS = 9_000;

function mask(v: string): string {
  const s = String(v ?? '');
  if (!s) return '';
  if (s.length <= 8) return s.slice(0, 2) + '****';
  return `${s.slice(0, 4)}****${s.slice(-4)}`;
}

interface ProbeResult {
  level: 'ok' | 'warn' | 'error';
  summary: string;
  detail: string;
  http_status?: number;
  elapsed_ms?: number;
  /** 对方返回体的开头，便于人工核对 */
  body_head?: string;
}

/**
 * 用彩虹易支付标准的 `api.php?act=query` 校验「商户号 + 密钥」是否匹配。
 *
 * 为什么优先用它：这个接口只查商户信息、**不会创建订单**，是最干净的验签
 * 方式。而 mapi.php 要验签就必须走完整下单流程，会真的生成一笔待支付订单，
 * 拿来做探针太脏。
 *
 * 不是所有网关都实现了 api.php，所以失败时返回 null 让调用方静默回退。
 */
async function verifyCredentials(
  mapiUrl: string,
  pid: string,
  key: string,
): Promise<ProbeResult | null> {
  if (!mapiUrl || !pid || !key) return null;

  let u: URL;
  try {
    u = new URL(mapiUrl.includes('://') ? mapiUrl : `https://${mapiUrl}`);
  } catch {
    return null;
  }
  // mapi.php → api.php（同一目录下）
  u.pathname = u.pathname.replace(/\/[^/]*$/, '/api.php');
  u.search = new URLSearchParams({ act: 'query', pid, key }).toString();

  const started = Date.now();
  try {
    const r = await fetch(u.toString(), {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PromptStudio/1.0)' },
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (!r.ok) return null;

    const j = (await r.json().catch(() => null)) as { code?: number; msg?: string } | null;
    if (!j || typeof j !== 'object' || j.code === undefined) return null;

    const elapsed = Date.now() - started;
    const msg = String(j.msg ?? '');

    if (Number(j.code) === 1) {
      return {
        level: 'ok',
        summary: '商户号与密钥均正确',
        detail: '网关已确认这组凭证有效，可以正常下单。',
        elapsed_ms: elapsed,
      };
    }
    if (/密钥/.test(msg)) {
      return {
        level: 'error',
        summary: '商户密钥错误',
        detail:
          '商户号是存在的，但这个密钥不被网关认可。常见原因：复制时漏了字符、' +
          '密钥已被重置、或填成了 V2 的私钥。建议回商户后台重新复制 MD5 密钥（或重置后重填）。',
        elapsed_ms: elapsed,
      };
    }
    if (/不存在|无效/.test(msg)) {
      return {
        level: 'error',
        summary: '商户号不存在',
        detail: `网关查不到商户号 ${pid}，请核对 PID。`,
        elapsed_ms: elapsed,
      };
    }
    return {
      level: 'warn',
      summary: `网关返回：${msg || '未知状态'}`,
      detail: '凭证校验未通过，请对照网关后台的参数核对。',
      elapsed_ms: elapsed,
    };
  } catch {
    // 该网关没有 api.php，或网络不通 —— 交给后面的连通性探测
    return null;
  }
}

/**
 * 探测网关连通性。
 *
 * 判定思路：不断言「一定配对了」，只判断「这个地址现在能不能正常对话」。
 * 因为不同易支付实现差异很大，只有拿到响应形态才能定性：
 *   - 返回 JSON 且带 code    → 接口活着（签名对错是下一步的事）
 *   - 返回 HTML              → 多半是首页/静态页，地址填错了（flwi 就是这样）
 *   - 405                    → 该路径不接受 POST
 *   - 404                    → 路径不存在
 *   - 403 / 401              → 被拦（IP 白名单、密钥不被认可）
 */
async function probeGateway(mapiUrl: string, pid: string, key: string): Promise<ProbeResult> {
  if (!mapiUrl) {
    return { level: 'error', summary: '未配置接口地址', detail: '请先填写支付网关的下单接口地址（通常是 .../mapi.php）' };
  }
  if (!/^https?:\/\//i.test(mapiUrl)) {
    return { level: 'error', summary: '接口地址格式不对', detail: '地址必须以 http:// 或 https:// 开头' };
  }

  // 能验凭证就先验凭证 —— 结论比「能不能连通」有用得多
  const cred = await verifyCredentials(mapiUrl, pid, key);
  if (cred) return cred;

  const started = Date.now();
  let res: Response;
  try {
    res = await fetch(mapiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        // 不少网关会挡掉脚本 UA，带上浏览器 UA 更接近真实下单
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      body: new URLSearchParams({ pid: pid || '', sign_type: 'MD5' }).toString(),
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
  } catch (e) {
    const msg = String((e as Error).message ?? '');
    const elapsed = Date.now() - started;
    if (/timeout|abort/i.test(msg)) {
      return { level: 'error', summary: '网关无响应（超时）', detail: `等待 ${PROBE_TIMEOUT_MS / 1000}s 没有回应，对方可能已宕机`, elapsed_ms: elapsed };
    }
    return { level: 'error', summary: '连不上网关', detail: `域名解析或网络不通：${msg}`, elapsed_ms: elapsed };
  }

  const elapsed = Date.now() - started;
  const text = await res.text().catch(() => '');
  const bodyHead = text.slice(0, 300).replace(/\s+/g, ' ').trim();
  const ctype = (res.headers.get('content-type') ?? '').toLowerCase();

  // 先看状态码：这几个是最常见的「地址配错/被拦」信号
  if (res.status === 405) {
    return {
      level: 'error',
      summary: '该地址不接受 POST 请求',
      detail:
        `HTTP 405。说明这个路径不是可用的下单接口：可能是地址填错了，` +
        `也可能对方的 API 端点不叫 mapi.php。建议核对网关后台给出的接口地址。`,
      http_status: res.status,
      elapsed_ms: elapsed,
      body_head: bodyHead,
    };
  }
  if (res.status === 404) {
    return {
      level: 'error',
      summary: '接口不存在（404）',
      detail: '路径找不到，请核对接口地址的路径部分是否与网关后台一致。',
      http_status: res.status,
      elapsed_ms: elapsed,
      body_head: bodyHead,
    };
  }
  if (res.status === 403) {
    return {
      level: 'error',
      summary: '被网关拒绝（403）',
      detail: '对方服务器拒绝了这次访问：常见原因是网关设置了 IP 白名单，或整站已停用。',
      http_status: res.status,
      elapsed_ms: elapsed,
      body_head: bodyHead,
    };
  }
  if (res.status === 401) {
    return {
      level: 'error',
      summary: '认证失败（401）',
      detail: '商户号或密钥不被认可，请核对 PID 与商户密钥。',
      http_status: res.status,
      elapsed_ms: elapsed,
    };
  }

  if (res.ok) {
    // 能拿到 JSON 基本就说明接口是活的
    if (ctype.includes('json') || /^\s*\{/.test(text)) {
      return {
        level: 'ok',
        summary: '接口可达，能正常返回数据',
        detail: '网关有响应且返回 JSON。若下单仍失败，多半是商户号/密钥或签名问题，可看返回内容里的 msg。',
        http_status: res.status,
        elapsed_ms: elapsed,
        body_head: bodyHead,
      };
    }
    // 返回 HTML —— 这是最容易被忽略的一种「假通」：状态码 200，其实是个网页
    return {
      level: 'error',
      summary: '返回的是网页，不是接口数据',
      detail:
        '状态码 200 但内容是 HTML。说明这个地址指向的是网关首页或一张静态页，' +
        '并非下单接口 —— 请求发过去也不会生成订单。请核对接口地址。',
      http_status: res.status,
      elapsed_ms: elapsed,
      body_head: bodyHead,
    };
  }

  if (res.status >= 500) {
    return {
      level: 'error',
      summary: `网关故障（HTTP ${res.status}）`,
      detail: '对方服务器出错，与你的配置无关，只能等对方恢复或换网关。',
      http_status: res.status,
      elapsed_ms: elapsed,
      body_head: bodyHead,
    };
  }

  return {
    level: 'warn',
    summary: `网关返回 HTTP ${res.status}`,
    detail: '收到了响应但不是预期状态，建议对照返回内容判断。',
    http_status: res.status,
    elapsed_ms: elapsed,
    body_head: bodyHead,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    await requireAdmin(req);
    const url = new URL(req.url);
    const sup = sb(true);

    if (req.method === 'GET') {
      const values: Record<string, string> = {};
      for (const k of KEYS) values[k] = await getSecret(k);

      // 已配置项一律脱敏返回，避免密钥通过后台接口外泄
      const shown: Record<string, { value: string; is_set: boolean }> = {};
      for (const k of KEYS) {
        const v = values[k] ?? '';
        shown[k] = { value: SECRET_KEYS.has(k) ? mask(v) : v, is_set: !!v };
      }

      // 站点地址没配时给出建议值，省得用户不知道填什么
      const siteUrl = values.PUBLIC_SITE_URL || req.headers.get('origin') || '';

      return json({
        ok: true,
        config: shown,
        suggested_site_url: siteUrl,
        // 只做一次轻量连通性探测，供页面首屏展示状态
        probe: await probeGateway(values.PAY_MAPI_URL ?? '', values.PAY_MERCHANT_ID ?? '', values.PAY_MERCHANT_KEY ?? ''),
      });
    }

    if (req.method === 'POST') {
      if (url.searchParams.get('action') !== 'test') throw new HttpError(405, '不支持的操作');
      const pid = await getSecret('PAY_MERCHANT_ID');
      const mapi = await getSecret('PAY_MAPI_URL');
      const key = await getSecret('PAY_MERCHANT_KEY');
      const probe = await probeGateway(mapi, pid, key);
      return json({ ok: true, probe });
    }

    if (req.method === 'PATCH') {
      const body = await req.json().catch(() => ({}));
      const updates: Partial<Record<ConfigKey, string>> = {};

      for (const k of KEYS) {
        const raw = body[k];
        if (typeof raw !== 'string') continue;
        const v = raw.trim();
        // 密钥留空表示「保持原值」——避免脱敏值被回写成 ****
        if (SECRET_KEYS.has(k) && (v === '' || v.includes('****'))) continue;
        updates[k] = v;
      }

      if (Object.keys(updates).length === 0) throw new HttpError(400, '没有需要更新的配置');

      for (const [k, v] of Object.entries(updates)) {
        const { error } = await sup.from('app_secrets').upsert({ key: k, value: v }, { onConflict: 'key' });
        if (error) throw new HttpError(500, `保存 ${k} 失败: ${error.message}`);
        clearSecretCache(k);
      }

      const pid = updates.PAY_MERCHANT_ID ?? (await getSecret('PAY_MERCHANT_ID'));
      const mapi = updates.PAY_MAPI_URL ?? (await getSecret('PAY_MAPI_URL'));
      const key = updates.PAY_MERCHANT_KEY ?? (await getSecret('PAY_MERCHANT_KEY'));

      return json({
        ok: true,
        updated: Object.keys(updates),
        probe: await probeGateway(mapi, pid, key),
      });
    }

    throw new HttpError(405, '不支持的方法');
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return json({ ok: false, error: (e as Error).message }, status);
  }
});
