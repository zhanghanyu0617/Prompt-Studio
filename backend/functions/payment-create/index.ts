import { json, preflight } from '../_shared/cors.ts';
import { sb } from '../_shared/supabase.ts';
import { requireUser, HttpError } from '../_shared/auth.ts';
import { epaySign } from '../_shared/util.ts';
import { getSecret } from '../_shared/secrets.ts';

const PLANS: Record<string, { name: string; amount: number }> = {
  personal: { name: '个人版', amount: 19.9 },
  creator: { name: '创作者版', amount: 49 },
  studio: { name: '工作室版', amount: 79 },
  sponsor: { name: '帮作者回血', amount: 199 },
};

const PAID = new Set(['personal', 'creator', 'studio']);

// 下单阶段支付网关的最长等待时间。网关挂掉时若不加超时，请求会一直悬挂，
// 前端按钮会永远停留在「跳转中…」。
const GATEWAY_TIMEOUT_MS = 15_000;

/**
 * 把网关返回的状态码翻译成「用户能看懂 + 管理员能照着修」的话。
 *
 * 之前统一报「支付网关异常（HTTP 405）」，用户不知道发生了什么，
 * 管理员也不知道该改哪里 —— 实际上 405 几乎总是「接口地址填错」。
 */
function gatewayErrorMessage(status: number): string {
  if (status === 405) return '支付网关该地址不接受下单请求（HTTP 405），请管理员在后台「订单与支付」中核对接口地址';
  if (status === 404) return '支付网关接口不存在（HTTP 404），请管理员核对接口地址的路径';
  if (status === 403) return '支付网关拒绝了请求（HTTP 403），可能设置了 IP 白名单，请联系网关方';
  if (status === 401) return '支付网关认证失败（HTTP 401），请管理员核对商户号与密钥';
  if (status >= 500) return `支付网关暂时故障（HTTP ${status}），请稍后再试`;
  return `支付网关异常（HTTP ${status}），请稍后再试`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => ({}));
    const plan = String(body.plan ?? '');
    const conf = PLANS[plan];
    if (!conf) throw new HttpError(400, '套餐不存在');
    const device = String(body.device ?? 'pc') === 'mobile' ? 'mobile' : 'pc';

    // 已订阅有效付费套餐时，禁止中途切换/升级（sponsor 赞助不受限）
    if (PAID.has(plan)) {
      const { data: me } = await sb(true)
        .from('users')
        .select('role, vip_expires_at')
        .eq('id', user.id)
        .maybeSingle();
      const m = me as { role: string; vip_expires_at: string | null } | null;
      const active =
        !!m && PAID.has(m.role) && !!m.vip_expires_at && new Date(m.vip_expires_at).getTime() > Date.now();
      if (active && m!.role !== plan) {
        throw new HttpError(400, '当前套餐有效期内不可中途变更或升级，请于到期后在本页切换');
      }
    }

    const sup = sb(true);
    const { data: order, error } = await sup.from('orders').insert({
      user_id: user.id, plan_id: plan, plan_name: conf.name, amount: conf.amount, credits: 0, status: 'pending',
    }).select('id').single();
    if (error || !order) throw new HttpError(500, '创建订单失败');

    await sup.from('payment_transactions').insert({
      order_id: order.id, user_id: user.id, amount: conf.amount, payment_gateway: 'flwi', status: 'pending',
    });

    const pid = await getSecret('PAY_MERCHANT_ID');
    const key = await getSecret('PAY_MERCHANT_KEY');
    // 不再兜底到某个固定网关：网关会换，写死的地址一旦停运，用户只会看到
    // 一个莫名其妙的 405。没配就明确让管理员去填。
    const mapi = await getSecret('PAY_MAPI_URL');
    const siteUrl = (await getSecret('PUBLIC_SITE_URL')) || '';
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    if (!pid || !key) throw new HttpError(500, '支付商户号或密钥未配置，请管理员在后台「订单与支付」中填写');
    if (!mapi) throw new HttpError(500, '支付接口地址未配置，请管理员在后台「订单与支付」中填写');

    const clientip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || '127.0.0.1';

    // 支付通道：alipay（支付宝）/ wxpay（微信）。易支付网关通过 type 参数区分。
    const payType = String(body.pay_type ?? 'alipay') === 'wxpay' ? 'wxpay' : 'alipay';

    const params: Record<string, string> = {
      pid, type: payType, out_trade_no: order.id,
      notify_url: `${supabaseUrl}/functions/v1/payment-notify`,
      return_url: `${siteUrl}/`,
      name: conf.name, money: conf.amount.toFixed(2),
      clientip, device,
    };
    params.sign = epaySign(params, key);
    params.sign_type = 'MD5';

    // 支付网关探测：加超时 + 捕获网络错误，网关挂掉时给用户可读的提示而不是一直转圈。
    const res = await fetch(mapi, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
    }).catch((e) => {
      const msg = String((e as Error).message ?? '');
      if (/timeout|abort/i.test(msg)) {
        throw new HttpError(504, '支付网关无响应，请稍后再试');
      }
      throw new HttpError(502, '无法连接支付网关，请稍后再试');
    });

    if (!res.ok) {
      throw new HttpError(502, gatewayErrorMessage(res.status));
    }

    // 先取文本再解析：网关「假通」时（状态码 200 但返回一张 HTML 页面）
    // 直接 res.json() 会静默失败成空对象，最后只报一句「支付下单失败」，
    // 完全看不出是地址填错了。
    const rawText = await res.text().catch(() => '');
    let j: Record<string, unknown> = {};
    try {
      j = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      /* 非 JSON，走下面的兜底 */
    }

    if (!j || typeof j !== 'object' || Object.keys(j).length === 0) {
      const head = rawText.replace(/\s+/g, ' ').trim().slice(0, 120);
      throw new HttpError(
        502,
        '支付网关返回的不是接口数据（可能地址指向了网页），请管理员在后台「订单与支付」中检查接口地址' +
          (head ? `｜原文：${head}` : ''),
      );
    }

    if (j.code !== 1) throw new HttpError(502, String(j.msg ?? '支付下单失败'));

    return json({
      ok: true,
      orderId: order.id,
      trade_no: j.trade_no ?? '',
      qrcode: j.qrcode ?? '',
      payurl: j.payurl ?? '',
      urlscheme: j.urlscheme ?? '',
      money: conf.amount,
      name: conf.name,
    });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return json({ ok: false, error: (e as Error).message }, status);
  }
});
