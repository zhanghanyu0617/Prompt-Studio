import { json, preflight } from '../_shared/cors.ts';
import { sb } from '../_shared/supabase.ts';
import { requireUser, HttpError } from '../_shared/auth.ts';
import { deduct, refund, withQuota } from '../_shared/quota.ts';
import { generateImage, translateText } from '../_shared/agnes.ts';
import { uploadAndRecord } from '../_shared/storage.ts';

const UNIT: Record<string, number> = { '1K': 1, '2K': 2, '3K': 4, '4K': 8 };
const CJK_RE = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => ({}));
    const model = String(body.model ?? '');
    const prompt = String(body.prompt ?? '').trim();
    const ratio = String(body.ratio ?? '1:1');
    const resolution = String(body.resolution ?? '1K');
    const count = Math.min(Math.max(parseInt(body.count, 10) || 1, 1), 4);
    if (!prompt) throw new HttpError(400, '请输入提示词');
    const unit = UNIT[resolution] ?? 1;
    const cost = unit * count;
    const sup = sb(true);

    const englishPrompt = CJK_RE.test(prompt)
      ? await withQuota(sup, user.id, { text: 5 }, () => translateText(prompt))
      : prompt;

    await deduct(sup, user.id, { image: cost });

    let urls: string[];
    try {
      urls = await generateImage({ model, prompt: englishPrompt, ratio, resolution, count });
    } catch (e) {
      await refund(sup, user.id, { image: cost });
      throw new HttpError(502, '图片生成服务调用失败：' + (e as Error).message);
    }

    const out: { id?: string; url: string }[] = [];
    for (const u of urls) {
      try {
        const { resultUrl, storagePath } = await uploadAndRecord(sup, user.id, u, 'image');
        const { data } = await sup.from('generation_records').insert({
          user_id: user.id, type: 'image', prompt: englishPrompt, result_url: resultUrl, storage_path: storagePath,
          status: 'completed', credits_used: unit, completed_at: new Date().toISOString(),
        }).select('id').single();
        out.push({ id: data?.id, url: resultUrl });
      } catch (e) { console.error('图片保存失败:', (e as Error).message); }
    }
    const missing = count - out.length;
    if (missing > 0) await refund(sup, user.id, { image: unit * missing });
    if (out.length === 0) throw new HttpError(502, '图片生成结果保存失败，额度已退还');
    return json({ ok: true, items: out, translated_prompt: englishPrompt });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return json({ ok: false, error: (e as Error).message }, status);
  }
});
