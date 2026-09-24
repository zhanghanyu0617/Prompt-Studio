-- ============================================================================
--  Prompt Studio · 多模态 API Key 与模型管理
--  在 Supabase Dashboard → SQL Editor 中整段执行即可（可重复执行，幂等）
-- ============================================================================

-- 1) 上游 API 供应商：每个模态（text / image / video）各一份激活配置
create table if not exists public.api_providers (
  id              uuid primary key default gen_random_uuid(),
  type            text not null check (type in ('text', 'image', 'video')),
  name            text not null default 'Agnes AI',
  api_base        text not null default 'https://apihub.agnes-ai.com/v1',
  api_key         text not null default '',
  is_active       boolean not null default false,
  last_checked_at timestamptz,
  last_error      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- 每个模态最多只能有一条 is_active = true
create unique index if not exists api_providers_one_active_per_type
  on public.api_providers (type) where is_active;

create index if not exists api_providers_type_idx on public.api_providers (type);

-- 2) 模型目录：从上游 GET /v1/models 自动发现后落库
create table if not exists public.model_catalog (
  id            uuid primary key default gen_random_uuid(),
  provider_id   uuid not null references public.api_providers(id) on delete cascade,
  type          text not null check (type in ('text', 'image', 'video')),
  model_id      text not null,
  display_name  text not null default '',
  is_enabled    boolean not null default true,
  discovered_at timestamptz not null default now(),
  raw           jsonb,
  unique (provider_id, model_id)
);

create index if not exists model_catalog_type_idx on public.model_catalog (type, is_enabled);

-- 3) 前端偏好：记录每个模态前端默认使用哪个模型
create table if not exists public.app_settings (
  key        text primary key,
  value      text not null default '',
  updated_at timestamptz not null default now()
);

-- 4) updated_at 自动维护
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_api_providers_touch on public.api_providers;
create trigger trg_api_providers_touch
  before update on public.api_providers
  for each row execute function public.touch_updated_at();

-- 5) RLS：两张表都只允许 service_role 访问（Edge Function 内部使用）
--    api_key 属于敏感信息，绝不下发到浏览器。
alter table public.api_providers enable row level security;
alter table public.model_catalog enable row level security;
alter table public.app_settings  enable row level security;

-- 显式不创建任何 anon / authenticated 的 policy，即默认全部拒绝。
-- service_role 会绕过 RLS，因此 Edge Functions 可正常读写。

-- 6) 安全视图：供前端只读，绝不含 api_key
create or replace view public.public_model_options
with (security_invoker = false) as
select
  m.type,
  m.model_id,
  m.display_name,
  m.is_enabled,
  (s.value = m.model_id) as is_default
from public.model_catalog m
left join public.app_settings s
  on s.key = 'default_model_' || m.type;

grant select on public.public_model_options to anon, authenticated;

-- 7) 预置三个模态的 provider 占位记录（api_key 留空，等你在后台填）
--    默认地址用国内站：线上这把 Key 属于国内站，国际站不认（两站 Key 不通用）
insert into public.api_providers (type, name, api_base, is_active)
values
  ('text',  'Agnes AI', 'https://api.agnes-ai.cn/v1', false),
  ('image', 'Agnes AI', 'https://api.agnes-ai.cn/v1', false),
  ('video', 'Agnes AI', 'https://api.agnes-ai.cn/v1', false)
on conflict do nothing;

-- 8) 默认模型预设（首次写入才生效，不覆盖你之后的选择）
--    这几个都是线上实测该 Key 可用的模型
insert into public.app_settings (key, value) values
  ('default_model_text',  'agnes-3.0-flash'),
  ('default_model_image', 'agnes-image-2.5-flash'),
  ('default_model_video', 'agnes-video-2.5-flash')
on conflict (key) do nothing;
