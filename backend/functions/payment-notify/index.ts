import { json } from '../_shared/cors.ts';
import { sb } from '../_shared/supabase.ts';
import { epaySign } from '../_shared/util.ts';
import { getSecret } from '../_shared/secrets.ts';

// 易支付异步通知（服务端回调）。网关在用户支付成功后会 POST 到这里。
// 必须用商户密钥验签，防止伪造；验签通过且金额一致才发货（升级套餐 + 加额度）。
//
// 关于响应：易支付要求返回纯文本 "success" 表示处理成功，否则会重复通知。

/** 各套餐的额度（与前端 PLAN_TOTAL 保持一致）。 */
const PLAN_QUOTA: Record<string, { text: number; image: number; video: number }> = {
  personal: { text: 50, image: 15, video: 30 },
  creator: { text: 200, image: 50, video: 120 },
  studio: { text: 1000, image: 300, video: 480 },
};

/** 套餐有效期（天）。 */
const PLAN_DAYS = 30;

const PAID_ROLES = new Set(['personal', 'creator', 'studio']);

/** 从 x-www-form-urlencoded 或 JSON 请求体里取参数。 */
async function readParams(req: Request): Promise<Record<string, string>> {
  const ct = req.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) {
    const j = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(j).map(([k, v]) => [k, String(v ?? '')]));
  }
  const text = await req.text();
  return Object.fromEntries(new URLSearchParams(text).entries());
}

function ok() {
  return new Response('success', { status: 200, headers: { 'Content-Type': 'text/plain' } });
}

Deno.serve(async (req) => {
  try {
    const p = await readParams(req);

    const outTradeNo = p.out_trade_no ?? '';
    const tradeNo = p.trade_no ?? '';
    const tradeStatus = p.trade_status ?? '';
    const money = p.money ?? '';
    const sign = p.sign ?? '';

    if (!outTradeNo || !sign) return new Response('fail', { status: 400 });

    const key = await getSecret('PAY_MERCHANT_KEY');
    if (!key) return new Response('fail', { status: 500 });

    // 验签：剔除 sign / sign_type 后按 epay 规则重算
    const expect = epaySign(p, key);
    if (expect !== sign) {
      console.error('payment-notify 验签失败', { outTradeNo, got: sign, expect });
      return new Response('fail', { status: 400 });
    }

    const sup = sb(true);

    const { data: order } = await sup
      .from('orders')
      .select('id, user_id, plan_id, amount, status')
      .eq('id', outTradeNo)
      .maybeSingle();
    const o = order as { id: string; user_id: string; plan_id: string; amount: number; status: string } | null;
    if (!o) return new Response('fail', { status: 404 });

    // 幂等：已处理过的订单直接返回 success，避免重复发货
    if (o.status === 'paid' || o.status === 'completed') return ok();

    // 金额校验：网关回的金额必须与订单一致（防止篡改金额）
    if (Math.abs(Number(money) - Number(o.amount)) > 0.01) {
      console.error('payment-notify 金额不一致', { outTradeNo, money, orderAmount: o.amount });
      return new Response('fail', { status: 400 });
    }

    // 仅 TRADE_SUCCESS / TRADE_FINISHED 视为已支付
    if (tradeStatus && tradeStatus !== 'TRADE_SUCCESS' && tradeStatus !== 'TRADE_FINISHED') {
      return ok();
    }

    // 1) 订单置为已支付
    await sup
      .from('orders')
      .update({ status: 'paid', paid_at: new Date().toISOString(), payment_id: tradeNo, payment_method: p.type ?? null })
      .eq('id', o.id);

    // 2) 交易流水更新
    await sup
      .from('payment_transactions')
      .update({ status: 'success', gateway_txn_id: tradeNo, notify_data: p, updated_at: new Date().toISOString() })
      .eq('order_id', o.id);

    // 3) 发货：赞助（sponsor）不升级套餐；其余按套餐延长 VIP + 发放额度
    if (o.plan_id !== 'sponsor' && PAID_ROLES.has(o.plan_id)) {
      const { data: me } = await sup
        .from('users')
        .select('role, vip_expires_at')
        .eq('id', o.user_id)
        .maybeSingle();
      const m = me as { role: string; vip_expires_at: string | null } | null;

      // 续期：若当前 VIP 未过期则在原到期时间上叠加，否则从现在起算
      const now = Date.now();
      const base =
        m && m.vip_expires_at && new Date(m.vip_expires_at).getTime() > now
          ? new Date(m.vip_expires_at).getTime()
          : now;
      const expires = new Date(base + PLAN_DAYS * 24 * 60 * 60 * 1000).toISOString();

      await sup.from('users').update({ role: o.plan_id, vip_expires_at: expires }).eq('id', o.user_id);

      const q = PLAN_QUOTA[o.plan_id];
      if (q) {
        const { data: cur } = await sup
          .from('user_quotas')
          .select('text_remaining, image_remaining, video_remaining')
          .eq('user_id', o.user_id)
          .maybeSingle();
        const c = cur as { text_remaining: number; image_remaining: number; video_remaining: number } | null;
        const row = {
          user_id: o.user_id,
          text_remaining: (c?.text_remaining ?? 0) + q.text,
          image_remaining: (c?.image_remaining ?? 0) + q.image,
          video_remaining: (c?.video_remaining ?? 0) + q.video,
          updated_at: new Date().toISOString(),
        };
        if (c) {
          await sup.from('user_quotas').update(row).eq('user_id', o.user_id);
        } else {
          await sup.from('user_quotas').insert(row);
        }
      }
    }

    return ok();
  } catch (e) {
    console.error('payment-notify 异常', (e as Error).message);
    return new Response('fail', { status: 500 });
  }
});
