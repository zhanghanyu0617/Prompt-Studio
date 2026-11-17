import { createClient } from '@supabase/supabase-js'

const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

/**
 * 后端（Supabase）的对外地址。
 *
 * ⚠️ 为什么不直接用 https://<project>.supabase.co
 *    该域名在部分网络（尤其国内移动网络）下无法直连，前端表现就是登录时
 *    直接报 "Failed to fetch" —— 请求还没发出去就失败了，连 HTTP 状态码
 *    都拿不到，用户完全无从判断是网断了还是密码错了。
 *
 * 因此生产构建改走**同域反向代理**：
 *
 *     https://<本站域名>/sb/*  →  Cloudflare Pages Function  →  supabase.co/*
 *
 * 同域请求不会被网络层拦截，也免掉跨域预检。代理实现见
 * functions/sb/[[path]].ts；健康检查端点 /sb/__health。
 *
 * 用 location.origin 而不是写死域名：将来绑自定义域名时无需改代码。
 */
function resolveSupabaseUrl(): string {
  const raw = String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')
  // 本地开发（vite dev / preview）没有 Pages Function，直连上游
  if (!import.meta.env.PROD) return raw
  if (typeof window === 'undefined') return raw
  return `${window.location.origin}/sb`
}

/** 全站统一的 Supabase 基地址。所有手工拼 URL 的地方都必须用它。 */
export const SUPABASE_URL = resolveSupabaseUrl()

/** 公开的匿名 key（本来就会打进前端包），手工 fetch 时用来补 apikey 头 */
export const SUPABASE_ANON_KEY = anonKey

export const supabase = createClient(SUPABASE_URL, anonKey, {
  auth: { persistSession: true, autoRefreshToken: true },
})
