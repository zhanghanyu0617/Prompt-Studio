// ============================================================================
//  上游供应商解析 —— 各模态从自己的 API Key 取凭证
//
//  查找顺序（前者优先）：
//    1. api_providers 表中该 type 且 is_active = true 的记录
//    2. api_providers 表中该 type 的任意一条有 key 的记录（便于灰度）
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
}

const cache = new Map<Modality, { at: number; data: ResolvedProvider }>();
const TTL = 30_000;

export async function resolveProvider(type: Modality): Promise<ResolvedProvider> {
  const hit = cache.get(type);
  if (hit && Date.now() - hit.at < TTL) return hit.data;

  const data = await loadProvider(type);
  cache.set(type, { at: Date.now(), data });
  return data;
}

/** 后台改完 key 后调用，让本进程缓存立刻失效。 */
export function invalidateProviderCache(type?: Modality) {
  if (type) cache.delete(type);
  else cache.clear();
}

async function loadProvider(type: Modality): Promise<ResolvedProvider> {
  const sup = sb(true);

  // 1) 优先取该模态已激活的那条
  const { data: active } = await sup
    .from('api_providers')
    .select('id, name, api_base, api_key')
    .eq('type', type)
    .eq('is_active', true)
    .maybeSingle();

  if (active?.api_key) {
    return {
      name: active.name ?? 'Agnes AI',
      apiBase: trimSlash(active.api_base || DEFAULT_API_BASE),
      apiKey: active.api_key,
      source: 'table',
      providerId: active.id,
    };
  }

  // 2) 没有激活的，取该模态任意一条已填 key 的
  const { data: anyRow } = await sup
    .from('api_providers')
    .select('id, name, api_base, api_key')
    .eq('type', type)
    .neq('api_key', '')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (anyRow?.api_key) {
    return {
      name: anyRow.name ?? 'Agnes AI',
      apiBase: trimSlash(anyRow.api_base || DEFAULT_API_BASE),
      apiKey: anyRow.api_key,
      source: 'table',
      providerId: anyRow.id,
    };
  }

  // 3) 向后兼容：旧的全局环境变量 / app_secrets
  //    AGNES_API_BASE 如果配了就用它，否则用平台默认地址
  const envKey = await getSecret('AGNES_API_KEY');
  const envBase = (await getSecret('AGNES_API_BASE')) || DEFAULT_API_BASE;

  return {
    name: 'Agnes AI (env)',
    apiBase: trimSlash(envBase),
    apiKey: envKey,
    source: 'env',
  };
}

function trimSlash(u: string): string {
  return String(u ?? '').replace(/\/+$/, '');
}
