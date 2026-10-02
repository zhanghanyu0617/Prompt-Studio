/**
 * video-create —— 创建视频生成任务
 *
 * 【排队重试】
 * Agnes 免费档速率限制极紧（实测连续请求第 2 次即返回 429
 * `rate_limit_exceeded`）。createVideo 内部已包一层自动重试：
 * 撞限流时后台静默重发，不把原始英文错误甩给用户。
 *
 * 若「排队后仍然成功」，这里把 retry 统计一并返回，前端可提示
 * 「已为你排队 N 次后成功」，让用户知道发生了什么而不是莫名等待。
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

    // ⚠️ 重试放在 withQuota 内部：进入时扣额度、失败时退还。
    //    重试期间若前端断开，withQuota 的 catch 仍能退还额度，
    //    不会出现「扣了额度但没出视频」。
    //    退避参数不再硬编码 —— 由 createVideo 按 video 模态取
    //    defaultRetryOptions('video')（RPM=1，基数 6s 起，覆盖 60s 窗口）。
    const created = await withQuota(sup, user.id, { video: cost }, () =>
      createVideo({ model, prompt, resolution, duration, negative }),
    );

    // ⚠️ 列名是 task_id，不是 provider_task_id —— 写错的字段会让整条 insert
    //    静默失败（Supabase 不抛异常，只返回 error 字段），导致视频不出现在
    //    「生成记录」里、额度扣减也失去审计线索。这里显式检查并打印。
    const { error: recErr } = await sup.from('generation_records').insert({
      user_id: user.id,
      type: 'video',
      prompt,
      negative_prompt: negative || null,
      params: { model: created.model, resolution, duration },
      result_text: null,
      result_url: null,
      storage_path: null,
      status: 'processing',
      credits_used: cost,
      task_id: created.id,
    });
    if (recErr) console.error(`写入生成记录失败 user=${user.id} task=${created.id}: ${recErr.message}`);

    return json({
      ok: true,
      video_id: created.id,
      model: created.model,
      // 排队统计：前端据此显示「已为你排队 N 次」，让等待可解释
      queue: created.queue,
    });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    // 上游排队/限流类错误对用户表现为「稍后重试」更合适，用 429 传达
    const kind = (e as { kind?: string }).kind;
    const httpStatus = kind === 'rate_limit' || kind === 'busy' || kind === 'overload' ? 429 : status;
    return json(
      {
        ok: false,
        error: (e as Error).message,
        kind: kind ?? undefined,
      },
      httpStatus,
    );
  }
});
