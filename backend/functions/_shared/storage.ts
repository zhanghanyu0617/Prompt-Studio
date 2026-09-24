import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

/**
 * 把上游返回的临时资源地址下载后转存到 Supabase Storage，
 * 避免上游链接过期导致历史记录失效。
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
  const { data } = supabase.storage.from('generations').getPublicUrl(path);
  return { resultUrl: data.publicUrl, storagePath: path };
}
