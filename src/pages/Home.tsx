import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MessageSquare, Image as ImageIcon, Clapperboard, Crown, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { UserProfile, UserQuota, VideoPool } from '../lib/types'

const PLAN_TOTAL: Record<string, { text: number; image: number; video: number }> = {
  free: { text: 10, image: 3, video: 10 },
  vip: { text: 100, image: 10, video: 60 },
  svip: { text: 300, image: 20, video: 300 },
}

const PLAN_LABEL: Record<string, string> = {
  free: '免费版',
  vip: 'VIP',
  svip: 'SVIP',
}

function Donut({ used, limit }: { used: number; limit: number }) {
  const size = 176
  const stroke = 16
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = limit > 0 ? Math.min(1, used / limit) : 0
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <defs>
        <linearGradient id="donutGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#2dd4bf" />
        </linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1e293b" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="url(#donutGrad)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${c * pct} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dasharray .5s ease' }}
      />
    </svg>
  )
}

export default function Home() {
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [quota, setQuota] = useState<UserQuota | null>(null)
  const [pool, setPool] = useState<VideoPool>({ used: 0, limit: 500, remaining: 500 })
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  async function load() {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const uid = session?.user?.id
    if (!uid) return

    const [p, q, poolRes] = await Promise.all([
      supabase
        .from('users')
        .select('id, email, nickname, role, vip_expires_at')
        .eq('id', uid)
        .maybeSingle(),
      supabase
        .from('user_quotas')
        .select('text_remaining, image_remaining, video_remaining')
        .eq('user_id', uid)
        .maybeSingle(),
      supabase.rpc('get_video_pool'),
    ])

    setProfile((p.data as UserProfile) ?? null)
    setQuota((q.data as UserQuota) ?? null)
    if (poolRes.error) {
      const today = new Date().toISOString().slice(0, 10)
      const { data } = await supabase
        .from('daily_video_pool')
        .select('used_seconds, limit_seconds')
        .eq('date', today)
        .maybeSingle()
      const lim = data?.limit_seconds ?? 500
      const used = data?.used_seconds ?? 0
      setPool({ used, limit: lim, remaining: Math.max(0, lim - used) })
    } else if (poolRes.data) {
      setPool(poolRes.data as VideoPool)
    }
    setLoading(false)
  }

  useEffect(() => {
    load()
  }, [])

  const refresh = async () => {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }

  const nickname = profile?.nickname || profile?.email?.split('@')[0] || '朋友'
  const plan = profile?.role === 'user' ? 'free' : (profile?.role ?? 'free')
  const total = PLAN_TOTAL[plan] ?? PLAN_TOTAL.free

  const quotaRows = [
    { label: '文本对话', value: quota?.text_remaining ?? 0, total: total.text, to: '/chat', icon: MessageSquare },
    { label: '图片生成', value: quota?.image_remaining ?? 0, total: total.image, to: '/image', icon: ImageIcon },
    { label: '视频生成', value: quota?.video_remaining ?? 0, total: total.video, to: '/video', icon: Clapperboard },
  ]

  if (loading) {
    return <div className="flex h-64 items-center justify-center text-gray-400">加载中…</div>
  }

  return (
    <div className="space-y-6">
      {/* 顶部问候 */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">你好，{nickname} 👋</h1>
          <p className="mt-1 text-sm text-gray-500">欢迎回到 Prompt Studio</p>
        </div>
        <button onClick={refresh} className="btn-ghost" title="刷新">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          刷新
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* 个人额度 */}
        <div className="card p-6">
          <h2 className="text-sm font-semibold text-gray-700">我的额度</h2>
          <div className="mt-5 space-y-5">
            {quotaRows.map(({ label, value, total: t, to, icon: Icon }) => {
              const pct = t > 0 ? Math.min(100, (value / t) * 100) : 0
              return (
                <Link key={label} to={to} className="block group">
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-gray-500">
                      <Icon className="h-4 w-4" />
                      {label}
                    </span>
                    <span className="font-medium text-gray-800">
                      {value} <span className="text-xs text-gray-400">/ {t}</span>
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-100">
                    <div
                      className="h-full rounded-full bg-emerald-400 transition-all group-hover:opacity-90"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </Link>
              )
            })}
          </div>
        </div>

        {/* 今日视频共享池环形图 */}
        <div className="card flex flex-col items-center justify-center p-6">
          <h2 className="self-start text-sm font-semibold text-gray-700">今日视频共享池</h2>
          <div className="relative mt-2">
            <Donut used={pool.used} limit={pool.limit} />
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl font-bold text-gray-900">{pool.remaining}</span>
              <span className="text-xs text-gray-400">剩余秒数</span>
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-gray-400">
            全站共用 · 已用 {pool.used} / {pool.limit} 秒
          </p>
          <p className="mt-1 text-center text-[11px] text-amber-500/80">
            池耗尽后，即使有个人额度也无法生成视频
          </p>
        </div>

        {/* 套餐状态 */}
        <div className="card p-6">
          <h2 className="text-sm font-semibold text-gray-700">套餐状态</h2>
          <div className="mt-5 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gray-100">
              <Crown className="h-6 w-6 text-amber-500" />
            </div>
            <div>
              <div className="text-lg font-bold text-gray-900">{PLAN_LABEL[plan] ?? plan}</div>
              <div className="text-xs text-gray-400">
                {plan === 'free'
                  ? '注册赠送额度'
                  : profile?.vip_expires_at
                    ? `到期 ${new Date(profile.vip_expires_at).toLocaleDateString('zh-CN')}`
                    : '长期有效'}
              </div>
            </div>
          </div>
          <Link to="/profile" className="btn-primary mt-6 w-full">
            <Crown className="h-4 w-4" />
            {plan === 'free' ? '升级套餐' : '管理套餐'}
          </Link>
        </div>
      </div>

      {/* 快捷入口 */}
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { to: '/chat', title: '文本对话', desc: '与 AI 自由畅聊', icon: MessageSquare },
          { to: '/image', title: '图片生成', desc: '一句话生成高质量图片', icon: ImageIcon },
          { to: '/video', title: '视频生成', desc: '生成动态视频片段', icon: Clapperboard },
        ].map(({ to, title, desc, icon: Icon }) => (
          <Link key={to} to={to} className="card group p-5 transition hover:border-gray-300">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100 group-hover:bg-gray-100">
                <Icon className="h-5 w-5 text-gray-900" />
              </div>
              <div>
                <div className="text-sm font-semibold text-gray-900">{title}</div>
                <div className="text-xs text-gray-400">{desc}</div>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
