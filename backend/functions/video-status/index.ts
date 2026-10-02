/**
 * video-status —— 查询视频生成进度
 *
 * 重要：Agnes 官方要求必须用 video_id（不要用 task_id）查询，
 * 并且要带上 model_name，否则排队时间会异常延长。
 * 前端会从 video-create 的返回值里拿到 model 并回传。
 */
import { json, preflight } from '../_shared/cors.ts';
import { sb } from '../_shared/supabase.ts';
import { requireUser, HttpError } from '../_shared/auth.ts';
import { getVideo } from '../_shared/agnes.ts';
import { classifyUpstreamError } from '../_shared/upstream-error.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    const user = await requireUser(req);
    const url = new URL(req.url);
    const videoId = url.searchParams.get('video_id') ?? url.searchParams.get('id') ?? '';
    const modelName = url.searchParams.get('model_name') ?? undefined;
    if (!videoId) throw new HttpError(400, '缺少 video_id');

    const r = await getVideo(videoId, modelName);

    // 落库终态：完成后写回 result_url，失败则记录原因。
    // 只更新仍处于 processing 的记录，且限定本人，避免重复写与越权。
    if (r.status === 'completed' && r.url) {
      const { error } = await sb(true)
        .from('generation_records')
        .update({ status: 'completed', result_url: r.url, completed_at: new Date().toISOString() })
        .eq('task_id', videoId)
        .eq('user_id', user.id)
        .eq('status', 'processing');
      if (error) console.error(`更新视频记录失败 task=${videoId}: ${error.message}`);
    }

    // 上游返回的任务级失败原因通常是英文/技术文案，翻译后再给前端。
    if (r.status === 'failed' && r.error) {
      const info = classifyUpstreamError(0, r.error);
      const { error } = await sb(true)
        .from('generation_records')
        .update({ status: 'failed', error_message: info.friendly, completed_at: new Date().toISOString() })
        .eq('task_id', videoId)
        .eq('user_id', user.id)
        .eq('status', 'processing');
      if (error) console.error(`更新视频失败状态出错 task=${videoId}: ${error.message}`);
      return json({ ok: true, ...r, error: info.friendly, error_kind: info.kind });
    }

    return json({ ok: true, ...r });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    // 查询阶段的临时故障（限流/过载）不算任务失败，让前端继续轮询而不是直接报错
    const info = classifyUpstreamError(status, (e as Error).message);
    return json(
      {
        ok: false,
        error: info.friendly,
        kind: info.kind,
        transient: info.retryable,
      },
      info.retryable ? 200 : status,
    );
  }
});
