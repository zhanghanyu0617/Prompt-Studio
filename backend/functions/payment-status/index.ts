import { json, preflight } from '../_shared/cors.ts';
import { sb } from '../_shared/supabase.ts';
import { requireUser, HttpError } from '../_shared/auth.ts';

// 查询订单支付状态。前端在用户从支付页返回后轮询此接口，
// 以便异步通知稍有延迟时也能及时刷新权益。

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    const user = await requireUser(req);
    const url = new URL(req.url);
    const orderId = url.searchParams.get('orderId') ?? '';
    if (!orderId) throw new HttpError(400, '缺少订单号');

    const { data } = await sb(true)
      .from('orders')
      .select('id, plan_id, plan_name, amount, status, paid_at')
      .eq('id', orderId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!data) throw new HttpError(404, '订单不存在');
    const o = data as { id: string; plan_id: string; plan_name: string; amount: number; status: string; paid_at: string | null };

    return json({
      ok: true,
      orderId: o.id,
      planId: o.plan_id,
      planName: o.plan_name,
      amount: o.amount,
      status: o.status,
      paidAt: o.paid_at,
      paid: o.status === 'paid' || o.status === 'completed',
    });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return json({ ok: false, error: (e as Error).message }, status);
  }
});
