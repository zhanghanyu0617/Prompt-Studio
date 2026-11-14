import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  MessageSquare,
  Image as ImageIcon,
  Clapperboard,
  Crown,
  RefreshCw,
  Sparkles,
  ArrowUpRight,
  Zap,
  Hand,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { UserProfile, UserQuota, VideoPool } from '../lib/types'
import NumberTicker from '../components/ui/NumberTicker'
import BorderBeam from '../components/ui/BorderBeam'
import Skeleton from '../components/ui/Skeleton'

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

const EASE = [0.22, 1, 0.36, 1] as const

function greeting() {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 11) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

function Donut({ used, limit }: { used: number; limit: number }) {
  const size = 180
  const stroke = 14
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = limit > 0 ? Math.min(1, used / limit) : 0
  const reduce = useReducedMotion()
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-auto w-full max-w-[168px]" aria-hidden>
      <defs>
        <linearGradient id="donutGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#18181b" />
          <stop offset="100%" stopColor="#71717a" />
        </linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f4f4f5" strokeWidth={stroke} />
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
        initial={reduce ? false : { strokeDashoffset: c }}
        animate={{ strokeDashoffset: c * (1 - pct) }}
        transition={{ duration: 1.1, ease: EASE }}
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
  const reduce = useReducedMotion()

  async function load() {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const uid = session?.user?.id
    if (!uid) return

    const [p, q, poolRes] = await Promise.all([
      supabase.from('users').select('id, email, nickname, role, vip_expires_at').eq('id', uid).maybeSingle(),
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

  const rows = useMemo(
    () => [
      { label: '文本对话', value: quota?.text_remaining ?? 0, total: total.text, to: '/chat', icon: MessageSquare },
      { label: '图片生成', value: quota?.image_remaining ?? 0, total: total.image, to: '/image', icon: ImageIcon },
      { label: '视频生成', value: quota?.video_remaining ?? 0, total: total.video, to: '/video', icon: Clapperboard },
    ],
    [quota, total],
  )

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-8 w-56" />
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-12">
          <Skeleton className="h-64 md:col-span-2 xl:col-span-7" rounded="rounded-[20px]" />
          <Skeleton className="h-64 xl:col-span-5" rounded="rounded-[20px]" />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-24" rounded="rounded-[20px]" />
          <Skeleton className="h-24" rounded="rounded-[20px]" />
          <Skeleton className="h-24" rounded="rounded-[20px]" />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* ── 问候 ── */}
      <motion.header
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: EASE }}
        className="flex items-end justify-between gap-4"
      >
        <div className="min-w-0">
          <p className="eyebrow">
            {new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}
          </p>
          <h1 className="mt-1.5 text-[26px] font-bold leading-tight tracking-[-0.02em] text-zinc-900 sm:text-[32px]">
            {greeting()}，<span className="text-gradient">{nickname}</span>
            <Hand className="mb-1 ml-1 inline-block h-[0.8em] w-[0.8em] origin-[70%_70%] rotate-12 text-amber-400 animate-float motion-reduce:animate-none" />
          </h1>
          <p className="mt-1 text-[13px] text-zinc-500">今天想做点什么？三个入口都在下面。</p>
        </div>
        <button
          onClick={refresh}
          className="btn-ghost shrink-0 !rounded-full !px-3 !py-2 sm:!px-4"
          title="刷新额度"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">刷新</span>
        </button>
      </motion.header>

      {/* ── Bento 第一行 ── */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-12">
        {/* 额度 */}
        <motion.section
          initial={reduce ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.05, ease: EASE }}
          className="surface relative overflow-hidden p-5 md:col-span-2 sm:p-6 lg:col-span-7"
        >
          <BorderBeam />
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight text-zinc-900">我的额度</h2>
              <p className="mt-0.5 text-[12px] text-zinc-400">剩余次数，点任意一行直达对应功能</p>
            </div>
            <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-semibold text-zinc-600">
              {PLAN_LABEL[plan] ?? plan}
            </span>
          </div>

          <div className="mt-4 divide-y divide-zinc-100">
            {rows.map(({ label, value, total: t, to, icon: Icon }, i) => {
              const pct = t > 0 ? Math.min(100, (value / t) * 100) : 0
              return (
                <Link
                  key={label}
                  to={to}
                  className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-zinc-50/80"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100/90 text-zinc-500 transition-colors group-hover:bg-zinc-900 group-hover:text-white">
                    <Icon className="h-[18px] w-[18px]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[13px] font-medium text-zinc-800">{label}</span>
                      <span className="shrink-0 text-[15px] font-semibold tabular-nums text-zinc-900">
                        <NumberTicker value={value} />
                        <span className="ml-1 text-[11px] font-normal text-zinc-400">/ {t}</span>
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2.5">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100">
                        <motion.div
                          className="bar-fill h-full rounded-full bg-gradient-to-r from-zinc-900 to-zinc-500"
                          initial={reduce ? false : { scaleX: 0 }}
                          animate={{ scaleX: pct / 100 }}
                          transition={{ duration: 0.9, delay: 0.15 + i * 0.08, ease: EASE }}
                          style={{ transformOrigin: 'left center' }}
                        />
                      </div>
                      <span className="w-8 shrink-0 text-right text-[10px] tabular-nums text-zinc-400">
                        {Math.round(pct)}%
                      </span>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-zinc-300 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:text-zinc-500 group-hover:opacity-100" />
                </Link>
              )
            })}
          </div>

          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-400">
            <Zap className="h-3 w-3" />
            {rows.every((r) => r.value === 0)
              ? '额度已用完，可在「我的」页开通套餐'
              : '额度按套餐发放，到期不累积'}
          </p>
        </motion.section>

        {/* 视频共享池 */}
        <motion.section
          initial={reduce ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1, ease: EASE }}
          className="surface flex flex-col p-5 sm:p-6 md:col-span-2 lg:col-span-5"
        >
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight text-zinc-900">今日视频共享池</h2>
              <p className="mt-0.5 text-[12px] text-zinc-400">全站共用，每天 0 点重置</p>
            </div>
            <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-600">实时</span>
          </div>

          <div className="flex flex-1 flex-col items-center gap-4 py-4 sm:flex-row sm:items-center sm:justify-center sm:gap-8 sm:py-4 lg:justify-start lg:gap-4">
            <div className="relative w-[168px] max-w-full shrink-0 lg:w-[132px] [&>svg]:w-full">
              <Donut used={pool.used} limit={pool.limit} />
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <NumberTicker value={pool.remaining} className="text-[28px] font-bold tabular-nums leading-none text-zinc-900" />
                <span className="mt-1 text-[10px] text-zinc-400">剩余秒数</span>
              </div>
            </div>
            <div className="w-full min-w-0 space-y-3 sm:max-w-[300px] sm:flex-1">
              <div>
                <div className="text-[11px] text-zinc-400">已使用</div>
                <div className="text-[17px] font-semibold tabular-nums text-zinc-900">
                  {pool.used}
                  <span className="ml-1 text-[11px] font-normal text-zinc-400">/ {pool.limit} 秒</span>
                </div>
              </div>
              <div className="h-px bg-zinc-100" />
              <p className="max-w-xs text-[11px] leading-relaxed text-amber-600/90">
                池耗尽后，即使个人还有额度也无法生成视频。
              </p>
            </div>
          </div>

          {/* 宽屏时用一条通栏进度把卡片撑满，避免右侧大片留白 */}
          <div className="mt-1 border-t border-zinc-100 pt-3">
            <div className="mb-1.5 flex items-center justify-between text-[10px] text-zinc-400">
              <span>今日消耗</span>
              <span className="tabular-nums">{Math.round((pool.used / (pool.limit || 1)) * 100)}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100">
              <motion.div
                className="bar-fill h-full rounded-full bg-gradient-to-r from-zinc-900 to-zinc-500"
                initial={reduce ? false : { scaleX: 0 }}
                animate={{ scaleX: Math.min(1, pool.used / (pool.limit || 1)) }}
                transition={{ duration: 0.9, delay: 0.2, ease: EASE }}
                style={{ transformOrigin: 'left center' }}
              />
            </div>
          </div>
        </motion.section>
      </div>

      {/* ── 快捷入口 ── */}
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { to: '/chat', title: '文本对话', desc: '写作、答疑、理思路', icon: MessageSquare },
          { to: '/image', title: '图片生成', desc: '一句话出高清图', icon: ImageIcon },
          { to: '/video', title: '视频生成', desc: '让画面动起来', icon: Clapperboard },
        ].map(({ to, title, desc, icon: Icon }, i) => (
          <motion.div
            key={to}
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.15 + i * 0.06, ease: EASE }}
          >
            <Link
              to={to}
              className="surface surface-hover group flex h-full items-center gap-3.5 overflow-hidden p-4"
            >
              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-zinc-900 text-white shadow-[0_8px_20px_-12px_rgba(9,9,11,0.6)]">
                <Icon className="h-5 w-5" />
                <span className="absolute inset-0 rounded-[14px] bg-gradient-to-tr from-white/0 via-white/10 to-white/25" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold text-zinc-900">{title}</div>
                <div className="mt-0.5 text-[11.5px] leading-snug text-zinc-400">{desc}</div>
              </div>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-zinc-300 transition-all duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-zinc-700" />
            </Link>
          </motion.div>
        ))}
      </div>

      {/* ── 套餐状态 ── */}
      <motion.section
        initial={reduce ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.32, ease: EASE }}
        className="surface flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6"
      >
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-gradient-to-br from-amber-400 to-orange-500 shadow-[0_10px_24px_-14px_rgba(245,158,11,0.9)]">
            <Crown className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-semibold text-zinc-900">{PLAN_LABEL[plan] ?? plan}</span>
              {plan !== 'free' && (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-600 ring-1 ring-inset ring-amber-100">
                  生效中
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[12px] text-zinc-400">
              {plan === 'free'
                ? '注册赠送额度 · 可随时升级'
                : profile?.vip_expires_at
                  ? `有效期至 ${new Date(profile.vip_expires_at).toLocaleDateString('zh-CN')}`
                  : '长期有效'}
            </p>
          </div>
        </div>
        <Link to="/profile" className="btn-primary w-full sm:w-auto sm:shrink-0">
          <Crown className="h-4 w-4" />
          {plan === 'free' ? '升级套餐' : '管理套餐'}
        </Link>
      </motion.section>

      {/* ── 提示 ── */}
      <motion.p
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5, delay: 0.4 }}
        className="flex items-start gap-2 px-1 text-[11.5px] leading-relaxed text-zinc-400"
      >
        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        图片与视频提示词会自动检测英文；非英文内容会先翻译再生成（翻译扣 5 次文本额度）。
      </motion.p>
    </div>
  )
}
