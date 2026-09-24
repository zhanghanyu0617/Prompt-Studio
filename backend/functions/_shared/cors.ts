// ============================================================================
//  Supabase Edge Function 共享模块
//  部署时把 _shared/ 目录一并上传（Supabase CLI 会自动处理下划线前缀目录）
// ============================================================================

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS, PUT, DELETE, PATCH',
};

export function json(data: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extra },
  });
}

export function preflight() {
  return new Response('ok', { headers: corsHeaders });
}
