// ============================================================================
//  上游供应商解析 —— 各模态从自己的 API Key 取凭证
//
//  【号池】一个模态可以配多把 Key（primary + 备份）。免费档 RPM 极紧
//  （视频仅 1），单账号很快撞限流；多把 Key 轮换可直接翻倍可用容量。
//
//  【厂商边界：为什么轮换必须限定在同一厂商内】
//  号池轮换的前提是「换一把 Key，请求还能被理解」—— 也就是两把 Key 背后
//  必须认识同一个模型名。这在**同一个厂商**（同一个 api_base）内天然成立，
//  因为同一家账号体系下模型 id 是通用的；但跨厂商绝不成立：
//
//      Agnes 的模型名 agnes-3.0-flash 发给第三方平台 → 400/404
//      第三方的 deepseek-chat 发给 Agnes         → 400/404
//
//  而 400/404 在错误分类里属于「不可重试」，poolFetch 会直接抛错、不会
//  继续往下切。所以一旦把不同厂商的 Key 混进同一个换血链，轻则白白浪费
//  一次请求，重则整个模态直接失败。
//
//  因此这里以 api_base 作为**厂商标识**做分组：
//    - 同 api_base 的 Key 互为备份，正常轮换；
//    - 不同 api_base 的 Key 互不切换，各管各的；
//    - 请求用哪个厂商，由「模型归属」决定（见 vendorOfModel）。
//
//  查找顺序（前者优先）：
//    1. api_providers 表中该 type 且 is_active = true 的记录，按 priority 升序
//    2. api_providers 表中该 type 的任意有 key 的记录（便于灰度）
//    3. 环境变量 AGNES_API_KEY / app_secrets 表（向后兼容旧部署）
//
//  api_base 同理，最终回退到 DEFAULT_API_BASE。
// ============================================================================
import { sb } from './supabase.ts';
import { getSecret } from './secrets.ts';
import { DEFAULT_API_BASE, type Modality } from './modality.ts';

export interface ResolvedProvider {
  name: string;
  apiBase: string;
  apiKey: string;
  source: 'table' | 'env';
  providerId?: string;
  /** 号池中的显示名，如「主号」「备用号」 */
  label?: string;
  /** 越小越优先 */
  priority?: number;
}

const cache = new Map<Modality, { at: number; data: ResolvedProvider[] }>();
const TTL = 30_000;

/** 模型 → 厂商(api_base) 的映射缓存，见文件末尾的 vendorOfModel。 */
let vendorCache: { at: number; map: Map<string, string> } | null = null;
const VENDOR_TTL = 60_000;

/**
 * 取该模态的**全部**可用 Key（号池），按 priority 升序。
 *
 * 调用方（agnes.ts）负责轮换：先用第一个，撞限流再切下一个，
 * 全部用尽才进入排队重试。
 */
export async function resolveProviderPool(type: Modality): Promise<ResolvedProvider[]> {
  const hit = cache.get(type);
  if (hit && Date.now() - hit.at < TTL) return hit.data;

  const data = await loadProviderPool(type);
  cache.set(type, { at: Date.now(), data });
  return data;
}

/** 兼容旧调用：取号池里的第一把（最优）Key。 */
export async function resolveProvider(type: Modality): Promise<ResolvedProvider> {
  const pool = await resolveProviderPool(type);
  return (
    pool[0] ?? {
      name: 'Agnes AI',
      apiBase: DEFAULT_API_BASE,
      apiKey: '',
      source: 'env',
    }
  );
}

/**
 * 从整个号池里挑出**指定厂商**的 Key 组（保持池内原有顺序）。
 *
 * @param pool     resolveProviderPool 返回的整池（已做过「冷却排后」处理）
 * @param apiBase  目标厂商地址；不传 / 为空表示「不限定厂商」，直接返回整池
 *
 * 兜底策略：若指定厂商在池里一把 Key 都没有（例如模型目录里记的厂商后来被
 * 删干净了），则退回整池而不是抛「没配置 Key」—— 宁可多试一次，也不要让
 * 一个陈旧的目录条目把功能彻底打死。
 */
export function pickVendorPool(pool: ResolvedProvider[], apiBase?: string | null): ResolvedProvider[] {
  const want = String(apiBase ?? '').trim();
  if (!want) return pool;
  const key = trimSlash(want);
  const hit = pool.filter((p) => trimSlash(p.apiBase) === key);
  return hit.length ? hit : pool;
}

/** 池子里出现的全部厂商（按首次出现顺序），供后台分组展示。 */
export function vendorList(pool: ResolvedProvider[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of pool) {
    const b = trimSlash(p.apiBase);
    if (!seen.has(b)) {
      seen.add(b);
      out.push(b);
    }
  }
  return out;
}

/** 后台改完 key 后调用，让本进程缓存立刻失效。 */
export function invalidateProviderCache(type?: Modality) {
  if (type) cache.delete(type);
  else cache.clear();
  // 模型→厂商的映射同样依赖 provider 表，一并失效，避免刚改完 base 还走旧厂商
  vendorCache = null;
}

// ---------------------------------------------------------------------------
// 模型 → 厂商 反查
//
// 用户在前端只选「模型」，不选厂商。模型名本身并不携带厂商信息
// （两个平台都可能有个叫 `gpt-4o` 的模型），所以要回到库里查：
//
//     model_catalog.model_id  →  provider_id  →  api_providers.api_base
//
// 拿到厂商后，poolFetch 才知道该去哪一组 Key 里轮换。
// 查不到时返回 null，调用方按「不限定厂商」处理（即沿用旧行为）。
// ---------------------------------------------------------------------------

async function loadVendorMap(): Promise<Map<string, string>> {
  if (vendorCache && Date.now() - vendorCache.at < VENDOR_TTL) return vendorCache.map;

  const sup = sb(true);
  const { data: provs } = await sup.from('api_providers').select('id, api_base');

  const baseById = new Map<string, string>();
  for (const p of (provs ?? []) as { id: string; api_base: string | null }[]) {
    baseById.set(p.id, trimSlash(p.api_base || DEFAULT_API_BASE));
  }

  const { data: models } = await sup.from('model_catalog').select('model_id, provider_id');

  const map = new Map<string, string>();
  for (const m of (models ?? []) as { model_id: string; provider_id: string }[]) {
    const base = baseById.get(m.provider_id);
    // 同名模型若被多家提供，保留先写入的那条（model_catalog 的扫描顺序即优先级）
    if (base && !map.has(m.model_id)) map.set(m.model_id, base);
  }

  vendorCache = { at: Date.now(), map };
  return map;
}

/**
 * 查某个模型由哪个厂商提供。
 * @returns api_base；查不到返回 null（调用方按不限定厂商处理）
 */
export async function vendorOfModel(modelId: string): Promise<string | null> {
  const id = String(modelId ?? '').trim();
  if (!id) return null;
  try {
    const map = await loadVendorMap();
    return map.get(id) ?? null;
  } catch (e) {
    // 查厂商失败不能影响生成主流程 —— 退化为不限定厂商
    console.warn('查询模型所属厂商失败:', (e as Error).message);
    return null;
  }
}

interface Row {
  id: string;
  name: string | null;
  api_base: string | null;
  api_key: string | null;
  label: string | null;
  priority: number | null;
  limited_until: string | null;
}

function toProvider(r: Row, index: number): ResolvedProvider {
  return {
    name: r.name ?? 'Agnes AI',
    apiBase: trimSlash(r.api_base || DEFAULT_API_BASE),
    apiKey: String(r.api_key ?? ''),
    source: 'table',
    providerId: r.id,
    label: r.label ?? (index === 0 ? '主号' : `备用${index}`),
    priority: r.priority ?? 100,
  };
}

/** 该记录是否正处于「限流冷却」中（冷却期内不应再被优先命中）。 */
function inCooldown(r: Row): boolean {
  if (!r.limited_until) return false;
  return new Date(r.limited_until).getTime() > Date.now();
}

async function loadProviderPool(type: Modality): Promise<ResolvedProvider[]> {
  const sup = sb(true);

  // 1) 该模态所有已激活记录，按 priority 升序 → 即号池顺序
  const { data: actives } = await sup
    .from('api_providers')
    .select('id, name, api_base, api_key, label, priority, limited_until')
    .eq('type', type)
    .eq('is_active', true)
    .order('priority', { ascending: true })
    .order('created_at', { ascending: true });

  const rows = ((actives ?? []) as Row[]).filter((r) => String(r.api_key ?? '').trim() !== '');

  /*
   * 冷却中的 Key 排到最后而不是直接剔除：
   *   - 排在队尾：优先用还健康的 Key，少一次「发出去被拒再切换」的往返；
   *   - 不剔除：万一池里所有 Key 都在冷却，仍然有 Key 可试，
   *     交给上层的 withUpstreamRetry 去排队重试，而不是直接报「没配置 Key」。
   */
  const healthy = rows.filter((r) => !inCooldown(r));
  const cooling = rows.filter((r) => inCooldown(r));
  const pool = [...healthy, ...cooling].map((r, i) => toProvider(r, i));

  if (pool.length) return pool;

  // 2) 没有激活的，取该模态任意一条已填 key 的
  const { data: anyRow } = await sup
    .from('api_providers')
    .select('id, name, api_base, api_key, label, priority, limited_until')
    .eq('type', type)
    .neq('api_key', '')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (anyRow?.api_key) return [toProvider(anyRow as Row, 0)];

  // 3) 向后兼容：旧的全局环境变量 / app_secrets
  const envKey = await getSecret('AGNES_API_KEY');
  const envBase = (await getSecret('AGNES_API_BASE')) || DEFAULT_API_BASE;

  if (envKey) {
    return [
      {
        name: 'Agnes AI (env)',
        apiBase: trimSlash(envBase),
        apiKey: envKey,
        source: 'env',
        label: '环境变量',
        priority: 100,
      },
    ];
  }

  return [];
}

function trimSlash(u: string): string {
  return String(u ?? '').replace(/\/+$/, '');
}
