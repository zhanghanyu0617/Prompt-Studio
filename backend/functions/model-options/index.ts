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
import { isFreeModel, isAgnesBase } from '../_shared/modality.ts';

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

    // 免费白名单过滤：付费模型（pro 系列、agnes-video-2.5）即使库里 is_enabled=true 也不返回。
    //
    // ⚠️ 白名单里的模型 id 来自 Agnes 官方定价页，**只对 Agnes 成立**。
    //    若对第三方厂商也无差别套用，第三方模型（deepseek-chat、gpt-4o…）会
    //    被全部当成付费模型而无法出现在下拉框里 —— 用户在后台加完 Key 却
    //    选不到模型。因此这里先查出每个模型属于哪个厂商，只对 Agnes 过滤。
    //
    //    视图本身不含 api_base，所以补两张小表做 model_id → api_base 的映射。
    const [{ data: cat }, { data: provs }] = await Promise.all([
      sup.from('model_catalog').select('model_id, provider_id'),
      sup.from('api_providers').select('id, api_base'),
    ]);

    const baseById = new Map<string, string>();
    for (const p of (provs ?? []) as { id: string; api_base: string | null }[]) {
      baseById.set(p.id, String(p.api_base ?? ''));
    }
    const vendorByModel = new Map<string, string>();
    for (const m of (cat ?? []) as { model_id: string; provider_id: string }[]) {
      const base = baseById.get(m.provider_id);
      if (base && !vendorByModel.has(m.model_id)) vendorByModel.set(m.model_id, base);
    }

    const rows = (data ?? [])
      .map((r) => {
        const vendor = vendorByModel.get(r.model_id as string) || ''
        return {
          type: r.type as 'text' | 'image' | 'video',
          model_id: r.model_id as string,
          display_name: (r.display_name as string) || (r.model_id as string),
          is_default: !!r.is_default,
          // 供前端判断是否套用免费白名单（白名单是 Agnes 专属的）。
          // 查不到厂商信息的按 Agnes 处理，保证历史数据行为不变。
          is_agnes: !vendor || isAgnesBase(vendor),
        }
      })
      .filter((r) => !r.is_agnes || isFreeModel(r.model_id, r.type));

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
