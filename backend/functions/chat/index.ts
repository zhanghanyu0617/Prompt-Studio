import { json, preflight } from '../_shared/cors.ts';
import { sb } from '../_shared/supabase.ts';
import { requireUser, HttpError } from '../_shared/auth.ts';
import { withQuota } from '../_shared/quota.ts';
import { chatText } from '../_shared/agnes.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => ({}));
    const prompt = String(body.prompt ?? '').trim();
    if (!prompt) throw new HttpError(400, '请输入提示词');
    const model = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined;

    const sup = sb(true);
    const text = await withQuota(sup, user.id, { text: 1 }, () => chatText(prompt, model));

    await sup.from('generation_records').insert({
      user_id: user.id,
      type: 'text',
      prompt,
      result_text: text,
      result_url: null,
      storage_path: null,
      status: 'completed',
      credits_used: 1,
      completed_at: new Date().toISOString(),
    });
    return json({ ok: true, text });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return json({ ok: false, error: (e as Error).message }, status);
  }
});
