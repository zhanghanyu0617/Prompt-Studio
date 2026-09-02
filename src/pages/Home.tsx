import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { MessageSquare, Image as ImageIcon, Clapperboard, Crown, RefreshCw, Sparkles } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { UserProfile, UserQuota, VideoPool } from '../lib/types'
import CountUp from '../components/CountUp'
import SpotlightCard from '../components/SpotlightCard'

const PLAN_TOTAL: Record<string, { text: number; image: number; video: number }> = {
  free: { text: 10, image: 3, video: 10 },
  personal: { text: 50, image: 15, video: 30 },
  creator: { text: 200, image: 50, video: 120 },
  studio: { text: 1000, image: 300, video: 480 },
}

const PLAN_LABEL: Record<string, string> = {
  free: '免费版',
  personal: '个人版',
  creator: '创作者版',
  studio: '工作室版',
}

function Donut({ used, limit }: { used: number; limit: number }) {
  const size = 176
  const stroke = 16
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = limit > 0 ? Math.min(1, used / limit) : 0
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="drop-shadow-[0_0_16px_rgba(0,0,0,0.18)]">
      <defs>
        <linearGradient id="donutGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0a0a0a" />
          <stop offset="50%" stopColor="#3f3f46" />
          <stop offset="100%" stopColor="#71717a" />
        </linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f1f0f6" strokeWidth={stroke} />
      <motion.circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="url(#donutGrad)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        initial={{ strokeDashoffset: c }}
        animate={{ strokeDashoffset: c * (1 - pct) }}
        transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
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
    {
      label: '文本对话',
      value: quota?.text_remaining ?? 0,
      total: total.text,
      to: '/chat',
      icon: MessageSquare,
      grad: 'from-indigo-500 to-indigo-400',
      track: 'bg-indigo-50',
      tint: 'text-indigo-500',
    },
    {
      label: '图片生成',
      value: quota?.image_remaining ?? 0,
      total: total.image,
      to: '/image',
      icon: ImageIcon,
      grad: 'from-violet-500 to-violet-400',
      track: 'bg-violet-50',
      tint: 'text-violet-500',
    },
    {
      label: '视频生成',
      value: quota?.video_remaining ?? 0,
      total: total.video,
      to: '/video',
      icon: Clapperboard,
      grad: 'from-teal-500 to-teal-400',
      track: 'bg-teal-50',
      tint: 'text-teal-500',
    },
  ]

  if (loading) {
    return <div className="flex h-64 items-center justify-center text-gray-400">加载中…</div>
  }

  return (
    <div className="space-y-6">
      {/* 顶部问候 */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="flex items-start justify-between"
      >
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900">
            你好，{nickname} <span className="inline-block animate-float">👋</span>
          </h1>
          <p className="mt-1.5 text-sm text-gray-500">欢迎回到 Prompt Studio</p>
        </div>
        <button onClick={refresh} className="btn-ghost" title="刷新">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          刷新
        </button>
      </motion.div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* 个人额度 */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
        >
          <SpotlightCard className="card p-6">
          <h2 className="text-base font-semibold tracking-tight text-gray-900">我的额度</h2>
          <div className="mt-5 space-y-5">
            {quotaRows.map(({ label, value, total: t, to, icon: Icon, grad, track, tint }) => {
              const pct = t > 0 ? Math.min(100, (value / t) * 100) : 0
              return (
                <Link key={label} to={to} className="block group">
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-gray-500 transition-colors group-hover:text-gray-900">
                      <Icon className={`h-4 w-4 ${tint}`} />
                      {label}
                    </span>
                    <span className="font-medium text-gray-800">
                      <CountUp value={value} />{' '}
                      <span className="text-xs text-gray-400">/ {t}</span>
                    </span>
                  </div>
                  <div className={`mt-2 h-2 overflow-hidden rounded-full ${track}`}>
                    <motion.div
                      className={`h-full rounded-full bg-gradient-to-r ${grad}`}
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 1, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </div>
                </Link>
              )
            })}
          </div>
          </SpotlightCard>
        </motion.div>

        {/* 今日视频共享池环形图 */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          <SpotlightCard className="card flex flex-col items-center justify-center p-6">
          <h2 className="self-start text-base font-semibold tracking-tight text-gray-900">今日视频共享池</h2>
          <div className="relative mt-2">
            <Donut used={pool.used} limit={pool.limit} />
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <CountUp value={pool.remaining} className="text-3xl font-bold text-gray-900" />
              <span className="text-xs text-gray-400">剩余秒数</span>
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-gray-400">
            全站共用 · 已用 {pool.used} / {pool.limit} 秒
          </p>
          <p className="mt-1 text-center text-[11px] text-amber-500/80">
            池耗尽后，即使有个人额度也无法生成视频
          </p>
          </SpotlightCard>
        </motion.div>

        {/* 套餐状态 */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
        >
          <SpotlightCard className="card overflow-hidden p-6">
          <h2 className="text-base font-semibold tracking-tight text-gray-900">套餐状态</h2>
          <div className="mt-5 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-md shadow-amber-500/30">
              <Crown className="h-6 w-6 text-white" />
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
          <Link to="/profile" className="btn-primary shine mt-6 w-full">
            <Crown className="h-4 w-4" />
            {plan === 'free' ? '升级套餐' : '管理套餐'}
          </Link>
          </SpotlightCard>
        </motion.div>
      </div>

      {/* 快捷入口 */}
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { to: '/chat', title: '文本对话', desc: '与 AI 自由畅聊', icon: MessageSquare, grad: 'from-indigo-500 to-indigo-600', ring: 'shadow-indigo-500/30' },
          { to: '/image', title: '图片生成', desc: '一句话生成高质量图片', icon: ImageIcon, grad: 'from-violet-500 to-violet-600', ring: 'shadow-violet-500/30' },
          { to: '/video', title: '视频生成', desc: '生成动态视频片段', icon: Clapperboard, grad: 'from-teal-500 to-teal-600', ring: 'shadow-teal-500/30' },
        ].map(({ to, title, desc, icon: Icon, grad, ring }, i) => (
          <motion.div
            key={to}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.4 + i * 0.1, ease: [0.22, 1, 0.36, 1] }}
          >
            <SpotlightCard className="card card-hover">
              <Link to={to} className="group flex items-center gap-3 p-5">
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${grad} shadow-md ${ring} transition group-hover:scale-110`}>
                  <Icon className="h-5 w-5 text-white" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-gray-900">{title}</div>
                  <div className="text-xs text-gray-400">{desc}</div>
                </div>
              </Link>
            </SpotlightCard>
          </motion.div>
        ))}
      </div>

      {/* 提示条 */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.6, delay: 0.8 }}
        className="card flex items-center gap-3 border-gray-200 bg-gradient-to-r from-gray-50 via-gray-50 to-gray-50 p-4"
      >
        <Sparkles className="h-4 w-4 shrink-0 text-gray-500" />
        <p className="text-xs text-gray-500">
          图片与视频提示词会自动检测英文，非英文内容将自动翻译为英文后再生成（翻译扣 5 次文本额度）。
        </p>
      </motion.div>
    </div>
  )
}
