import { sb } from './supabase.ts';

const cache = new Map<string, string>();

/** 读取密钥：先看环境变量，再回落到 app_secrets 表。带进程内缓存。 */
export async function getSecret(key: string): Promise<string> {
  if (cache.has(key)) return cache.get(key)!;
  const env = Deno.env.get(key);
  if (env) {
    cache.set(key, env);
    return env;
  }
  const { data, error } = await sb(true).from('app_secrets').select('value').eq('key', key).maybeSingle();
  if (!error && data && typeof data.value === 'string') {
    cache.set(key, data.value);
    return data.value;
  }
  return '';
}

/** 后台更新密钥后清缓存。 */
export function clearSecretCache(key?: string) {
  if (key) cache.delete(key);
  else cache.clear();
}
