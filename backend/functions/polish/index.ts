import { json, preflight } from '../_shared/cors.ts';
import { sb } from '../_shared/supabase.ts';
import { requireUser, HttpError } from '../_shared/auth.ts';
import { withQuota } from '../_shared/quota.ts';
import { polishText } from '../_shared/agnes.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => ({}));
    const text = String(body.text ?? '').trim();
    if (!text) throw new HttpError(400, '请输入要润色的内容');
    const polished = await withQuota(sb(true), user.id, { text: 5 }, () => polishText(text));
    return json({ ok: true, polished });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return json({ ok: false, error: (e as Error).message }, status);
  }
});
