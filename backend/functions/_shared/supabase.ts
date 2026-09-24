import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL') ?? '';

function key(service: boolean): string {
  return service
    ? (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
    : (Deno.env.get('SUPABASE_ANON_KEY') ?? '');
}

/** service = true 时返回绕过 RLS 的 service_role 客户端。 */
export function sb(service = false): SupabaseClient {
  return createClient(URL, key(service), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
