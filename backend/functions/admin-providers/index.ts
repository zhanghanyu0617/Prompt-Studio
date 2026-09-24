/**
 * admin-providers —— 后台管理各模态（文本 / 图片 / 视频）的 API Key
 *
 *   GET    /admin-providers              列出全部 provider（key 脱敏）
 *   POST   /admin-providers              新增或更新某模态的 key，并自动拉取模型列表
 *   PATCH  /admin-providers              切换某模态的激活状态 / 改名 / 改 base
 *   DELETE /admin-providers?id=<uuid>    删除一条 provider
 *   POST   /admin-providers?action=sync  重新拉取某模态的模型列表
 *
 * 关键点：类型严格隔离。POST 保存 key 后会把上游 /v1/models 返回的模型
 * 按实际模态写入 model_catalog，因此文本模型绝不会出现在图片列表里。
 */
import { json, preflight } from '../_shared/cors.ts';
import { sb } from '../_shared/supabase.ts';
import { HttpError, requireAdmin } from '../_shared/auth.ts';
import { inferModality, prettyName, isModality, DEFAULT_API_BASE, type Modality } from '../_shared/modality.ts';
import { invalidateProviderCache } from '../_shared/providers.ts';

interface ProviderRow {
  id: string;
  type: Modality;
  name: string;
  api_base: string;
  api_key: string;
  is_active: boolean;
  last_checked_at: string | null;
  last_error: string | null;
  created_at: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    await requireAdmin(req);
    const sup = sb(true);
    const url = new URL(req.url);

    switch (req.method) {
      case 'GET':
        return json({ ok: true, providers: await listProviders(sup) });

      case 'POST': {
        if (url.searchParams.get('action') === 'sync') return await syncModels(sup, url);

        const body = await req.json().catch(() => ({}));
        const type = body.type;
        if (!isModality(type)) throw new HttpError(400, 'type 必须是 text / image / video');

        const apiKey = String(body.api_key ?? '').trim();
        if (!apiKey) throw new HttpError(400, '请填写 API Key');
        const apiBase = String(body.api_base || DEFAULT_API_BASE).trim().replace(/\/+$/, '');
        const name = String(body.name || 'Agnes AI').trim() || 'Agnes AI';

        // 新增还是更新：带 id 则更新指定那条，否则更新该模态已有的第一条
        let targetId: string | null = typeof body.id === 'string' && body.id ? body.id : null;
        if (!targetId) {
          const { data: existing } = await sup
            .from('api_providers')
            .select('id')
            .eq('type', type)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();
          targetId = existing?.id ?? null;
        }

        const payload = { type, name, api_base: apiBase, api_key: apiKey, last_error: null };
        if (targetId) {
          const { error } = await sup.from('api_providers').update(payload).eq('id', targetId);
          if (error) throw new HttpError(500, '保存失败: ' + error.message);
        } else {
          const { data, error } = await sup.from('api_providers').insert({ ...payload, is_active: true }).select('id').single();
          if (error) throw new HttpError(500, '保存失败: ' + error.message);
          targetId = data.id;
        }

        invalidateProviderCache(type);

        // 保存后立即探测上游模型列表，实现「填 key → 自动识别模型」
        let discovered: number | null = null;
        let discoverError: string | null = null;
        try {
          discovered = await discoverAndStore(sup, targetId!, type, apiBase, apiKey);
        } catch (e) {
          discoverError = (e as Error).message;
          await sup
            .from('api_providers')
            .update({ last_checked_at: new Date().toISOString(), last_error: discoverError })
            .eq('id', targetId!);
        }

        return json({
          ok: true,
          provider_id: targetId,
          discovered,
          discover_error: discoverError,
          providers: await listProviders(sup),
        });
      }

      case 'PATCH': {
        const body = await req.json().catch(() => ({}));
        const id = String(body.id ?? '');
        if (!id) throw new HttpError(400, '缺少 id');

        const { data: current, error: findErr } = await sup
          .from('api_providers')
          .select('id, type, api_key')
          .eq('id', id)
          .maybeSingle();
        if (findErr) throw new HttpError(500, `id 无效: ${findErr.message}（请确认 id 是 uuid 格式）`);
        if (!current) throw new HttpError(404, '记录不存在');

        const patch: Record<string, unknown> = {};
        if (typeof body.is_active === 'boolean') patch.is_active = body.is_active;
        if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();
        if (typeof body.api_base === 'string' && body.api_base.trim()) patch.api_base = body.api_base.trim().replace(/\/+$/, '');
        if (typeof body.api_key === 'string' && body.api_key.trim()) patch.api_key = body.api_key.trim();

        if (patch.is_active === true) {
          if (!current.api_key && !patch.api_key) throw new HttpError(400, '该模态还没有填写 API Key，无法启用');
          // 同一模态只能有一条激活
          await sup.from('api_providers').update({ is_active: false }).eq('type', current.type).neq('id', id);
        }
        if (Object.keys(patch).length === 0) throw new HttpError(400, '没有需要更新的字段');

        const { error } = await sup.from('api_providers').update(patch).eq('id', id);
        if (error) throw new HttpError(500, '更新失败: ' + error.message);

        invalidateProviderCache(current.type as Modality);
        return json({ ok: true, providers: await listProviders(sup) });
      }

      case 'DELETE': {
        const id = url.searchParams.get('id');
        if (!id) throw new HttpError(400, '缺少 id 参数');
        const { data: current } = await sup.from('api_providers').select('type').eq('id', id).maybeSingle();
        const { error } = await sup.from('api_providers').delete().eq('id', id);
        if (error) throw new HttpError(500, '删除失败: ' + error.message);
        if (current?.type) invalidateProviderCache(current.type as Modality);
        return json({ ok: true, providers: await listProviders(sup) });
      }

      default:
        throw new HttpError(405, '不支持的方法');
    }
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return json({ ok: false, error: (e as Error).message }, status);
  }
});

// ---------------------------------------------------------------------------

async function listProviders(sup: ReturnType<typeof sb>) {
  const { data, error } = await sup
    .from('api_providers')
    .select('id, type, name, api_base, api_key, is_active, last_checked_at, last_error, created_at')
    .order('type', { ascending: true });
  if (error) throw new HttpError(500, '读取失败: ' + error.message);

  // 计算每个 provider 下已发现的模型数量
  const counts = new Map<string, number>();
  const { data: models } = await sup.from('model_catalog').select('provider_id');
  for (const m of models ?? []) {
    counts.set(m.provider_id, (counts.get(m.provider_id) ?? 0) + 1);
  }

  return (data ?? []).map((r: ProviderRow) => ({
    id: r.id,
    type: r.type,
    name: r.name,
    api_base: r.api_base,
    // 脱敏：只保留前 6 位与后 4 位
    api_key_masked: maskKey(r.api_key),
    has_key: !!r.api_key,
    is_active: r.is_active,
    last_checked_at: r.last_checked_at,
    last_error: r.last_error,
    created_at: r.created_at,
    model_count: counts.get(r.id) ?? 0,
  }));
}

function maskKey(k: string): string {
  const s = String(k ?? '');
  if (!s) return '';
  if (s.length <= 12) return s.slice(0, 3) + '****';
  return `${s.slice(0, 6)}****${s.slice(-4)}`;
}

/** 手动触发重新同步。 */
async function syncModels(sup: ReturnType<typeof sb>, url: URL) {
  const type = url.searchParams.get('type');
  if (!isModality(type)) throw new HttpError(400, 'type 必须是 text / image / video');

  const { data: p, error } = await sup
    .from('api_providers')
    .select('id, api_base, api_key')
    .eq('type', type)
    .neq('api_key', '')
    .order('is_active', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new HttpError(500, '读取 provider 失败: ' + error.message);
  if (!p) throw new HttpError(400, '该模态还没有配置 API Key');

  const count = await discoverAndStore(sup, p.id, type, p.api_base, p.api_key);
  invalidateProviderCache(type);
  return json({ ok: true, discovered: count });
}

/**
 * 调用上游 GET /v1/models，按模态过滤后写入 model_catalog。
 * 只保留与当前 modality 相符的模型 —— 这是类型隔离的关键闸门。
 */
async function discoverAndStore(
  sup: ReturnType<typeof sb>,
  providerId: string,
  type: Modality,
  apiBase: string,
  apiKey: string,
): Promise<number> {
  const base = String(apiBase || DEFAULT_API_BASE).replace(/\/+$/, '');
  const res = await fetch(`${base}/models`, {
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
  }).catch((e) => {
    throw new Error(`无法连接上游 ${base}/models：${(e as Error).message}`);
  });

  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`上游返回 ${res.status}：${t.slice(0, 200) || '请检查 API Key 是否有效'}`);
  }

  const body = await res.json().catch(() => null);
  // 兼容 { data: [...] } 与直接 [...]
  const raw: unknown[] = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : [];
  if (raw.length === 0) throw new Error('上游未返回任何模型');

  const rows = raw
    .map((item) => {
      if (typeof item === 'string') return { id: item, hint: undefined, raw: { id: item } };
      const o = item as Record<string, unknown>;
      const id = String(o.id ?? o.model ?? o.name ?? '').trim();
      return { id, hint: o.type ?? o.modality ?? o.object, raw: o };
    })
    .filter((m) => m.id)
    // ★ 类型隔离闸门：只保留与目标模态一致的模型
    .filter((m) => inferModality(m.id, m.hint) === type);

  if (rows.length === 0) {
    throw new Error(`上游返回了 ${raw.length} 个模型，但其中没有属于「${type}」类型的模型`);
  }

  const payload = rows.map((m) => ({
    provider_id: providerId,
    type,
    model_id: m.id,
    display_name: prettyName(m.id),
    raw: m.raw,
    discovered_at: new Date().toISOString(),
  }));

  const { error } = await sup
    .from('model_catalog')
    .upsert(payload, { onConflict: 'provider_id,model_id', ignoreDuplicates: false });
  if (error) throw new Error('写入模型目录失败: ' + error.message);

  // 清理该 provider 下已经不在上游列表里的陈旧模型
  const ids = rows.map((m) => m.id);
  await sup.from('model_catalog').delete().eq('provider_id', providerId).not('model_id', 'in', `(${ids.map((i) => `"${i}"`).join(',')})`);

  await sup
    .from('api_providers')
    .update({ last_checked_at: new Date().toISOString(), last_error: null })
    .eq('id', providerId);

  return rows.length;
}
