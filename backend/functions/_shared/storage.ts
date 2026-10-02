import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

/**
 * 把上游返回的临时资源地址下载后转存到 Supabase Storage，
 * 避免上游链接过期导致历史记录失效。
 *
 * ─── 关于返回值的地址形态（重要）──────────────────────────────────
 * 这里**刻意返回相对路径**，而不是 supabase.storage.getPublicUrl()
 * 给出的绝对地址。
 *
 * 原因：Supabase 域名（*.supabase.co）在部分网络环境下无法访问，
 * 线上走的是 Cloudflare Worker 反向代理（自有域名）。
 * 一旦把绝对地址存进数据库，以后换代理域名、换项目，历史记录里的
 * 链接就全部失效。改用相对路径后，域名只在前端一处定义。
 *
 * 前端用 src/lib/api.ts 的 publicStorageUrl() 拼接完整地址。
 */
export async function uploadAndRecord(
  supabase: SupabaseClient,
  userId: string,
  url: string,
  type: 'image' | 'video',
): Promise<{ resultUrl: string; storagePath: string }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('拉取生成结果失败: ' + res.status);
  const blob = await res.blob();
  const ext = type === 'video' ? 'mp4' : 'png';
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('generations').upload(path, blob, {
    contentType: blob.type || (type === 'video' ? 'video/mp4' : 'image/png'),
    upsert: false,
  });
  if (error) throw new Error('上传存储失败: ' + error.message);

  // 相对路径，不含域名。形如：
  //   /storage/v1/object/public/generations/<userId>/<uuid>.png
  const resultUrl = `/storage/v1/object/public/generations/${path}`;
  return { resultUrl, storagePath: path };
}
