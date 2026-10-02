/**
 * 前端页面（对话 / 图片 / 视频）在生产环境通过公共只读接口读模型列表。
 * 该函数从 public_model_options 视图读取，只返回 model_id / display_name / is_default，
 * 绝不包含 api_key。
 *
 * 缓存策略：60 秒内存缓存，避免每次进页面都查库。
 */
import { json, preflight } from '../_shared/cors.ts';
import { sb } from '../_shared/supabase.ts';
import { HttpError } from '../_shared/auth.ts';
import { isFreeModel } from '../_shared/modality.ts';

const TTL = 60_000;
const cache = new Map<string, { at: number; data: unknown }>();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    const url = new URL(req.url);
    const type = url.searchParams.get('type');

    // 三条模态各自独立缓存；不传 type 则一次返回全部（供后台概览用）
    const cacheKey = type ?? '__all__';
    const hit = cache.get(cacheKey);
    if (hit && Date.now() - hit.at < TTL) return json({ ok: true, ...(hit.data as object) });

    const sup = sb(true);
    let q = sup
      .from('public_model_options')
      .select('type, model_id, display_name, is_enabled, is_default')
      .eq('is_enabled', true)
      .order('model_id', { ascending: true });
    if (type) q = q.eq('type', type);

    const { data, error } = await q;
    if (error) throw new HttpError(500, '读取模型列表失败: ' + error.message);

    // 免费白名单过滤：付费模型（pro 系列、agnes-video-2.5）即使库里 is_enabled=true 也不返回
    const rows = (data ?? [])
      .map((r) => ({
        type: r.type as 'text' | 'image' | 'video',
        model_id: r.model_id as string,
        display_name: (r.display_name as string) || (r.model_id as string),
        is_default: !!r.is_default,
      }))
      .filter((r) => isFreeModel(r.model_id, r.type));

    const payload = {
      models: rows,
      default_model: rows.find((r) => r.is_default)?.model_id ?? rows[0]?.model_id ?? null,
    };
    cache.set(cacheKey, { at: Date.now(), data: payload });
    return json({ ok: true, ...payload });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return json({ ok: false, error: (e as Error).message }, status);
  }
});
