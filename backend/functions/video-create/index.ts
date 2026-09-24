/**
 * video-create —— 创建视频生成任务
 * 把前端选中的 video 模型透传给 Agnes，并回传实际使用的模型名，
 * 便于后续 video-status 带 model_name 轮询。
 */
import { json, preflight } from '../_shared/cors.ts';
import { sb } from '../_shared/supabase.ts';
import { requireUser, HttpError } from '../_shared/auth.ts';
import { withQuota } from '../_shared/quota.ts';
import { createVideo } from '../_shared/agnes.ts';

const RES_RATE: Record<string, number> = {
  '480p': 1,
  '720p': 2,
  '720P': 2,
  '1080p': 4,
  '1080P': 4,
  '1K': 6,
  '2K': 10,
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => ({}));

    const prompt = String(body.prompt ?? '').trim();
    if (!prompt) throw new HttpError(400, '请输入提示词');

    const model = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined;
    const resolution = String(body.resolution ?? '720P');
    const duration = Math.min(60, Math.max(1, Number(body.duration) || 5));
    const negative = typeof body.negative === 'string' ? body.negative.trim() : '';

    const cost = (RES_RATE[resolution] ?? 2) * duration;
    const sup = sb(true);

    const created = await withQuota(sup, user.id, { video: cost }, () =>
      createVideo({ model, prompt, resolution, duration, negative }),
    );

    await sup.from('generation_records').insert({
      user_id: user.id,
      type: 'video',
      prompt,
      result_text: null,
      result_url: null,
      storage_path: null,
      status: 'processing',
      credits_used: cost,
      provider_task_id: created.id,
    });

    return json({ ok: true, video_id: created.id, model: created.model });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return json({ ok: false, error: (e as Error).message }, status);
  }
});
