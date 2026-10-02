// ============================================================================
//  上游供应商解析 —— 各模态从自己的 API Key 取凭证
//
//  【号池】一个模态可以配多把 Key（primary + 备份）。免费档 RPM 极紧
//  （视频仅 1），单账号很快撞限流；多把 Key 轮换可直接翻倍可用容量。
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

/** 后台改完 key 后调用，让本进程缓存立刻失效。 */
export function invalidateProviderCache(type?: Modality) {
  if (type) cache.delete(type);
  else cache.clear();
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
