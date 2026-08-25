import { useEffect, useState } from 'react'
import { Crown, Check } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { invoke } from '../lib/api'
import type { UserProfile, UserQuota } from '../lib/types'

const PLANS = [
  {
    key: 'free',
    name: '免费版',
    price: 0,
    desc: '注册即送',
    features: ['文本对话 10 次', '图片生成 3 张', '视频生成 10 秒'],
    highlight: false,
  },
  {
    key: 'vip',
    name: 'VIP',
    price: 30,
    desc: '每月',
    features: ['文本对话 100 次', '图片额度 10', '视频额度 60 秒'],
    highlight: true,
  },
  {
    key: 'svip',
    name: 'SVIP',
    price: 70,
    desc: '每月',
    features: ['文本对话 300 次', '图片额度 20', '视频额度 300 秒'],
    highlight: false,
  },
]

const PLAN_LABEL: Record<string, string> = { free: '免费版', vip: 'VIP', svip: 'SVIP' }

export default function Profile() {
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [quota, setQuota] = useState<UserQuota | null>(null)
  const [paying, setPaying] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    load()
  }, [])

  async function load() {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const uid = session?.user?.id
    if (!uid) return
    const [p, q] = await Promise.all([
      supabase.from('users').select('id, email, nickname, role, vip_expires_at').eq('id', uid).maybeSingle(),
      supabase.from('user_quotas').select('text_remaining, image_remaining, video_remaining').eq('user_id', uid).maybeSingle(),
    ])
    setProfile((p.data as UserProfile) ?? null)
    setQuota((q.data as UserQuota) ?? null)
  }

  async function upgrade(plan: string) {
    if (plan === 'free' || paying) return
    setError('')
    setPaying(plan)
    try {
      const res = await invoke<{ payUrl: string }>('payment-create', { plan })
      window.location.href = res.payUrl
    } catch (e) {
      setError((e as Error).message)
      setPaying(null)
    }
  }

  const currentPlan = profile?.role === 'user' ? 'free' : (profile?.role ?? 'free')

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">我的</h1>
        <p className="mt-1 text-sm text-gray-500">个人信息与套餐管理</p>
      </div>

      {/* 个人信息 */}
      <div className="card p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-100 text-xl font-bold text-gray-900">
            {(profile?.nickname || profile?.email || '?').slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-lg font-semibold text-gray-900">{profile?.nickname || '未设置昵称'}</div>
            <div className="truncate text-sm text-gray-500">{profile?.email}</div>
          </div>
          <span
            className={`rounded-lg px-3 py-1 text-xs font-semibold ${
              currentPlan === 'free' ? 'bg-gray-100 text-gray-700' : 'bg-amber-50 text-amber-600'
            }`}
          >
            {PLAN_LABEL[currentPlan] ?? currentPlan}
          </span>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-4 border-t border-gray-200 pt-5">
          {[
            { label: '文本剩余', value: quota?.text_remaining ?? 0 },
            { label: '图片剩余', value: quota?.image_remaining ?? 0 },
            { label: '视频剩余', value: quota?.video_remaining ?? 0 },
          ].map((x) => (
            <div key={x.label} className="text-center">
              <div className="text-2xl font-bold text-gray-900">{x.value}</div>
              <div className="mt-1 text-xs text-gray-400">{x.label}</div>
            </div>
          ))}
        </div>

        {currentPlan !== 'free' && profile?.vip_expires_at && (
          <p className="mt-4 text-xs text-gray-400">
            套餐到期时间：{new Date(profile.vip_expires_at).toLocaleString('zh-CN')}
          </p>
        )}
      </div>

      {/* 套餐选择 */}
      <div className="grid gap-5 lg:grid-cols-3">
        {PLANS.map((p) => (
          <div
            key={p.key}
            className={`card relative p-6 ${p.highlight ? 'border-gray-300 ring-1 ring-gray-200' : ''}`}
          >
            {p.highlight && (
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-gray-900 px-3 py-1 text-[11px] font-semibold text-white">
                推荐
              </span>
            )}
            <div className="flex items-center gap-2">
              <Crown className={`h-5 w-5 ${p.key === 'free' ? 'text-gray-400' : 'text-amber-500'}`} />
              <span className="text-lg font-bold text-gray-900">{p.name}</span>
            </div>
            <div className="mt-3 flex items-baseline gap-1">
              <span className="text-3xl font-bold text-gray-900">¥{p.price}</span>
              <span className="text-xs text-gray-400">/ {p.desc}</span>
            </div>
            <ul className="mt-4 space-y-2">
              {p.features.map((f) => (
                <li key={f} className="flex items-center gap-2 text-sm text-gray-500">
                  <Check className="h-4 w-4 text-emerald-600" />
                  {f}
                </li>
              ))}
            </ul>
            <button
              onClick={() => upgrade(p.key)}
              disabled={p.key === currentPlan || p.key === 'free' || !!paying}
              className={`mt-6 w-full ${
                p.key === currentPlan || p.key === 'free'
                  ? 'cursor-default rounded-xl border border-gray-300 px-5 py-2.5 text-sm font-semibold text-gray-400'
                  : 'btn-primary'
              }`}
            >
              {p.key === currentPlan
                ? '当前套餐'
                : p.key === 'free'
                  ? '基础套餐'
                  : paying === p.key
                    ? '跳转中…'
                    : `升级 ${p.name}`}
            </button>
          </div>
        ))}
      </div>

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>
      )}
      <p className="text-center text-[11px] text-gray-400">
        支付由易支付平台处理 · 付款成功后自动开通套餐并发放额度
      </p>
    </div>
  )
}
