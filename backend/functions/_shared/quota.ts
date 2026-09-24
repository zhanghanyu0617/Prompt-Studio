import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { HttpError } from './auth.ts';

export type QuotaAmount = { text?: number; image?: number; video?: number };

export async function deduct(supabase: SupabaseClient, userId: string, amt: QuotaAmount) {
  const { data, error } = await supabase.rpc('deduct_quota', {
    p_user: userId,
    p_text: amt.text ?? 0,
    p_image: amt.image ?? 0,
    p_video: amt.video ?? 0,
  });
  if (error) throw new HttpError(500, '扣减额度失败: ' + error.message);
  if (!data) throw new HttpError(402, '额度不足');
  return true;
}

export async function refund(supabase: SupabaseClient, userId: string, amt: QuotaAmount) {
  const { error } = await supabase.rpc('refund_quota', {
    p_user: userId,
    p_text: amt.text ?? 0,
    p_image: amt.image ?? 0,
    p_video: amt.video ?? 0,
  });
  if (error) {
    console.error(`退还额度失败（需人工核对）user=${userId} amt=${JSON.stringify(amt)}: ${error.message}`);
  }
}

export async function withQuota<T>(
  supabase: SupabaseClient,
  userId: string,
  amt: QuotaAmount,
  fn: () => Promise<T>,
): Promise<T> {
  await deduct(supabase, userId, amt);
  try {
    return await fn();
  } catch (e) {
    await refund(supabase, userId, amt);
    throw e;
  }
}
