/**
 * admin-providers —— 后台管理各模态（文本 / 图片 / 视频）的 API Key 号池
 *
 *   GET    /admin-providers              列出全部 provider（key 脱敏，含号池状态）
 *   POST   /admin-providers              新增或更新某模态的 key，并自动拉取模型列表
 *        ?action=add                     强制新增一条（不覆盖已有），用于加备用号
 *   PATCH  /admin-providers              改激活状态 / 改名 / 改 base / 调优先级 / 解冷却
 *   DELETE /admin-providers?id=<uuid>    删除一条 provider
 *   POST   /admin-providers?action=sync  重新拉取某模态的模型列表
 *
 * 【号池】同一模态可配多把 Key，按 priority 升序轮换（越小越先用）。
 *   运行期 agnes.ts 的 poolFetch 会用「主号」发请求，撞限流立刻切下一把，
 *   不等待；全部撞限流才进入指数退避排队。
 *   因此这里**不再**强制「同一模态只能有一条 is_active=true」——
 *   多把同时启用正是号池的前提。
 *
 * 关键点：类型严格隔离。POST 保存 key 后会把上游 /v1/models 返回的模型
 * 按实际模态写入 model_catalog，因此文本模型绝不会出现在图片列表里。
 */
import { json, preflight } from '../_shared/cors.ts';
import { sb } from '../_shared/supabase.ts';
import { HttpError, requireAdmin } from '../_shared/auth.ts';
import {
  inferModalityOrNull,
  isNonGenerationModel,
  isAgnesBase,
  prettyName,
  isModality,
  isFreeModel,
  DEFAULT_API_BASE,
  MODALITIES,
  MODALITY_LABEL,
  type Modality,
} from '../_shared/modality.ts';
import { invalidateProviderCache } from '../_shared/providers.ts';
import { probeModels, type ProbeResult } from '../_shared/agnes.ts';

interface ProviderRow {
  id: string;
  type: Modality;
  name: string;
  api_base: string;
  api_key: string;
  is_active: boolean;
  is_available?: boolean | null;
  limited_until?: string | null;
  last_used_at?: string | null;
  label?: string | null;
  priority?: number | null;
  last_checked_at: string | null;
  last_error: string | null;
  created_at: string;
}

const PROVIDER_COLS =
  'id, type, name, api_base, api_key, is_active, is_available, limited_until, last_used_at, label, priority, last_checked_at, last_error, created_at';

/** 号池里是否正处于「限流冷却」中。 */
function isCooling(r: ProviderRow): boolean {
  if (!r.limited_until) return false;
  return new Date(r.limited_until).getTime() > Date.now();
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
        // 是否强制新增一条（号池里加备用号）。默认：带 id 改这条，不带 id 且该模态已有则改第一条。
        const forceAdd = url.searchParams.get('action') === 'add' || body.mode === 'add';

        let targetId: string | null = typeof body.id === 'string' && body.id ? body.id : null;
        if (!targetId && !forceAdd) {
          const { data: existing } = await sup
            .from('api_providers')
            .select('id')
            .eq('type', type)
            .order('priority', { ascending: true })
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();
          targetId = existing?.id ?? null;
        }

        const payload: Record<string, unknown> = { type, name, api_base: apiBase, api_key: apiKey, last_error: null };
        // 号池字段：label（显示名）、priority（越小越优先）
        if (typeof body.label === 'string' && body.label.trim()) payload.label = body.label.trim();
        if (typeof body.priority === 'number' && Number.isFinite(body.priority)) payload.priority = body.priority;

        if (targetId) {
          const { error } = await sup.from('api_providers').update(payload).eq('id', targetId);
          if (error) throw new HttpError(500, '保存失败: ' + error.message);
        } else {
          // 新增：priority 未指定则排在队尾（现有最大 +10）
          if (payload.priority === undefined) {
            const { data: maxRow } = await sup
              .from('api_providers')
              .select('priority')
              .eq('type', type)
              .order('priority', { ascending: false })
              .limit(1)
              .maybeSingle();
            payload.priority = (Number(maxRow?.priority ?? 0) || 0) + 10;
          }
          if (!payload.label) {
            const { count } = await sup
              .from('api_providers')
              .select('id', { count: 'exact', head: true })
              .eq('type', type);
            payload.label = (count ?? 0) === 0 ? '主号' : `备用号${count}`;
          }
          const { data, error } = await sup
            .from('api_providers')
            .insert({ ...payload, is_active: true, is_available: true })
            .select('id')
            .single();
          if (error) throw new HttpError(500, '保存失败: ' + error.message);
          targetId = data.id;
        }

        invalidateProviderCache(type);

        // 保存后立即探测上游模型列表，实现「填 key → 自动识别模型」
        // verify 默认关闭（省上游额度），传 verify=true 才做逐个能力探测
        const verify = body.verify === true;
        let result: Awaited<ReturnType<typeof discoverAndStore>> | null = null;
        let discoverError: string | null = null;
        try {
          result = await discoverAndStore(sup, targetId!, type, apiBase, apiKey, verify);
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
          discovered: result?.kept ?? null,
          upstream_total: result?.total ?? null,
          verified: result?.verified ?? 0,
          skipped: result?.skipped ?? [],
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
        // 号池字段
        if (typeof body.label === 'string' && body.label.trim()) patch.label = body.label.trim();
        if (typeof body.priority === 'number' && Number.isFinite(body.priority)) patch.priority = body.priority;
        // 手动解除限流冷却，让这把 Key 立刻重新进入号池
        if (body.reset_limit === true) {
          patch.limited_until = null;
          patch.is_available = true;
          patch.last_error = null;
        }

        if (patch.is_active === true && !current.api_key && !patch.api_key) {
          throw new HttpError(400, '该 Key 还没有内容，无法启用');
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
    .select(PROVIDER_COLS)
    .order('type', { ascending: true })
    .order('priority', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw new HttpError(500, '读取失败: ' + error.message);

  const rows = (data ?? []) as unknown as ProviderRow[];

  // 计算每个 provider 下已发现的模型数量
  const counts = new Map<string, number>();
  const { data: models } = await sup.from('model_catalog').select('provider_id');
  for (const m of models ?? []) {
    counts.set(m.provider_id, (counts.get(m.provider_id) ?? 0) + 1);
  }

  // 把「启用中的」按模态分组，算出该模态里每把 Key 在号池中的实际顺序
  const orderInPool = new Map<string, number>();
  const poolGroups = new Map<string, ProviderRow[]>();
  for (const r of rows) {
    if (!r.is_active || !String(r.api_key ?? '').trim()) continue;
    const arr = poolGroups.get(r.type) ?? [];
    arr.push(r);
    poolGroups.set(r.type, arr);
  }
  for (const arr of poolGroups.values()) {
    arr.forEach((r, i) => orderInPool.set(r.id, i + 1));
  }

  return rows.map((r) => {
    const cooling = isCooling(r);
    const enabled = !!r.is_active && !!String(r.api_key ?? '').trim();
    return {
      id: r.id,
      type: r.type,
      name: r.name,
      api_base: r.api_base,
      // 脱敏：只保留前 6 位与后 4 位
      api_key_masked: maskKey(r.api_key),
      has_key: !!r.api_key,
      is_active: r.is_active,
      // —— 号池 ——
      label: r.label || null,
      priority: r.priority ?? 100,
      pool_index: orderInPool.get(r.id) ?? null,
      /** active 且不在冷却中 —— 真正能被请求命中的 Key */
      in_use: enabled && !cooling,
      cooling,
      /** 冷却剩余秒数（未冷却则为 0） */
      cooldown_sec: cooling
        ? Math.max(0, Math.round((new Date(r.limited_until!).getTime() - Date.now()) / 1000))
        : 0,
      limited_until: r.limited_until ?? null,
      last_used_at: r.last_used_at ?? null,
      is_available: r.is_available ?? null,
      last_checked_at: r.last_checked_at,
      last_error: r.last_error,
      created_at: r.created_at,
      model_count: counts.get(r.id) ?? 0,
    };
  });
}

function maskKey(k: string): string {
  const s = String(k ?? '');
  if (!s) return '';
  if (s.length <= 12) return s.slice(0, 3) + '****';
  return `${s.slice(0, 6)}****${s.slice(-4)}`;
}

/** 手动触发重新同步。verify=1 时额外做逐个能力探测（耗上游额度）。 */
async function syncModels(sup: ReturnType<typeof sb>, url: URL) {
  const type = url.searchParams.get('type');
  if (!isModality(type)) throw new HttpError(400, 'type 必须是 text / image / video');
  const verify = url.searchParams.get('verify') === '1';

  const { data: p, error } = await sup
    .from('api_providers')
    .select('id, api_base, api_key')
    .eq('type', type)
    .neq('api_key', '')
    .order('is_active', { ascending: false })
    .order('priority', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new HttpError(500, '读取 provider 失败: ' + error.message);
  if (!p) throw new HttpError(400, '该模态还没有配置 API Key');

  const r = await discoverAndStore(sup, p.id, type, p.api_base, p.api_key, verify);
  invalidateProviderCache(type);
  return json({
    ok: true,
    discovered: r.kept,
    upstream_total: r.total,
    verified: r.verified,
    skipped: r.skipped,
  });
}

/**
 * 调用上游 GET /v1/models，判定每个模型的真实模态，只保留与当前 modality
 * 相符的写入 model_catalog。
 *
 * 判定分两层，兼顾准确与省额度：
 *   1. 命名规则（inferModality）—— 免费、对当前 Agnes 模型集 100% 准确；
 *   2. 能力探测（probeModels）—— 权威但耗额度，仅在 verify=true 时启用。
 *
 * verify=true 会用「故意打错端点」的方式让上游自报类型，代价是每个模型一次
 * 请求。Agnes 免费档限流很紧，所以默认不开，由后台按钮显式触发。
 */
async function discoverAndStore(
  sup: ReturnType<typeof sb>,
  providerId: string,
  type: Modality,
  apiBase: string,
  apiKey: string,
  verify = false,
): Promise<{
  kept: number;
  skipped: { model_id: string; modality: Modality; source: string }[];
  total: number;
  verified: number;
}> {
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

  const listed = raw
    .map((item) => {
      if (typeof item === 'string') return { id: item, hint: undefined, raw: { id: item } };
      const o = item as Record<string, unknown>;
      const id = String(o.id ?? o.model ?? o.name ?? '').trim();
      // 上游若哪天补上类型字段，优先采信
      const hint = o.type ?? o.modality ?? o.model_type;
      return { id, hint, raw: o };
    })
    .filter((m) => m.id);

  if (listed.length === 0) throw new Error('上游返回的模型都缺少 id 字段');

  // 只有显式要求校验时才打探测，否则纯靠命名规则（省额度）
  const probes = verify
    ? await probeModels(listed.map((m) => m.id), base, apiKey)
    : new Map<string, ProbeResult>();

  let verified = 0;
  const useWhitelist = isAgnesBase(base);

  const judged = listed.map((m) => {
    const hint = isModality(m.hint) ? m.hint : undefined;
    const pr = probes.get(m.id);
    const usable = pr && pr.source === 'ability';
    if (usable) verified++;

    // 判定优先级：上游显式字段 > 能力探测（权威）> 命名规则 > 标签页兜底
    //
    // 最后那层「标签页兜底」是给第三方厂商准备的：OpenAI / DeepSeek 这类
    // 平台的模型名（gpt-4o、deepseek-chat）不符合 Agnes 命名习惯，
    // inferModalityOrNull 会返回 null。此时若照旧兜底成 text，用户在
    // 「图片」标签页下添加第三方 Key 就会被判成「没有图片模型」而整批拒绝。
    // 用户是在明确选定的标签页下加 Key 的，认不出来时信任这个选择更合理。
    // Agnes 侧仍走原来的 text 兜底，行为完全不变。
    const byName = inferModalityOrNull(m.id);
    const modality = hint ?? (usable ? pr!.modality : (byName ?? (useWhitelist ? 'text' : type)));

    return { ...m, modality, source: hint ? 'field' : usable ? 'ability' : byName ? 'name' : 'tab' };
  });

  // 服务型模型（embedding / whisper / rerank…）不能用于生成，直接丢弃，
  // 不放进「已跳过」提示里干扰阅读。
  const generative = judged.filter((m) => !isNonGenerationModel(m.id));

  // ★ 类型隔离闸门 + 免费白名单闸门（白名单只对 Agnes 生效）
  //   1. 先按模态筛：只有和当前 tab 同类的模型才留下；
  //   2. 再用免费白名单挡掉付费模型（如 agnes-2.5-pro 系列、agnes-video-2.5），
  //      避免把「能返回 200 但实际在烧代金券」的付费模型写进目录。
  //
  //   ⚠️ 白名单 / 黑名单里的模型 id 全部来自 Agnes 官方定价页，**只对 Agnes 成立**。
  //      接入第三方（OpenAI / DeepSeek / 中转平台）时若继续套用，第三方模型会
  //      被整体误判为「付费模型」而全部拦掉 —— 表现就是 Key 存进去了、
  //      却一个模型都识别不出来。所以这里先判断厂商，非 Agnes 不做白名单过滤。
  const isAllowed = (id: string, m: Modality) => !useWhitelist || isFreeModel(id, m);

  const rows = generative.filter((m) => m.modality === type && isAllowed(m.id, type));
  const skipped = generative
    .filter((m) => m.modality !== type || !isAllowed(m.id, m.modality))
    .map((m) => ({
      model_id: m.id,
      modality: m.modality,
      source: !isAllowed(m.id, m.modality) ? 'paid' : m.source,
    }));

  if (rows.length === 0) {
    const dist = summarize(generative.map((m) => m.modality));
    const paidCount = useWhitelist
      ? generative.filter((m) => m.modality === type && !isFreeModel(m.id, type)).length
      : 0;
    throw new Error(
      paidCount > 0
        ? `上游该模态的 ${paidCount} 个模型均为付费模型（不在免费白名单内），已全部排除。` +
            `当前免费白名单：${MODALITY_LABEL[type]} 无可用免费模型。`
        : `上游共 ${listed.length} 个模型，但没有属于「${MODALITY_LABEL[type]}」的（分布：${dist}）。` +
            `请确认这把 Key 是否有该能力的权限。`,
    );
  }

  const payload = rows.map((m) => ({
    provider_id: providerId,
    type,
    model_id: m.id,
    display_name: prettyName(m.id),
    raw: { ...m.raw, _modality_source: m.source },
    discovered_at: new Date().toISOString(),
  }));

  const { error } = await sup
    .from('model_catalog')
    .upsert(payload, { onConflict: 'provider_id,model_id', ignoreDuplicates: false });
  if (error) throw new Error('写入模型目录失败: ' + error.message);

  // 清理该 provider 下、该模态里已经不在上游列表中的陈旧模型
  const ids = rows.map((m) => m.id);
  await sup
    .from('model_catalog')
    .delete()
    .eq('provider_id', providerId)
    .eq('type', type)
    .not('model_id', 'in', `(${ids.map((i) => `"${i}"`).join(',')})`);

  await sup
    .from('api_providers')
    .update({ last_checked_at: new Date().toISOString(), last_error: null })
    .eq('id', providerId);

  return { kept: rows.length, skipped, total: listed.length, verified };
}

/** 统计各模态数量，用于错误提示。 */
function summarize(mods: Modality[]): string {
  const c = new Map<Modality, number>();
  for (const m of mods) c.set(m, (c.get(m) ?? 0) + 1);
  return MODALITIES.filter((m) => c.has(m))
    .map((m) => `${MODALITY_LABEL[m]} ${c.get(m)}`)
    .join('、');
}
