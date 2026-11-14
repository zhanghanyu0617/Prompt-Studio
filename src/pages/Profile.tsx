import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Crown,
  Check,
  Info,
  Lock,
  MessageSquare,
  Image as ImageIcon,
  Clapperboard,
  Mail,
  Sparkles,
  ArrowUpRight,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { invoke, invokeGet } from '../lib/api'
import type { UserProfile, UserQuota } from '../lib/types'
import NumberTicker from '../components/ui/NumberTicker'
import BorderBeam from '../components/ui/BorderBeam'
import Modal from '../components/ui/Modal'
import ContactAdminModal from '../components/ContactAdminModal'

const PLANS = [
  {
    key: 'free',
    name: '免费版',
    price: 0,
    desc: '注册即送',
    positioning: '基础体验',
    features: ['文本对话 10 次', '图片生成 3 张', '视频生成 10 秒'],
    highlight: false,
  },
  {
    key: 'personal',
    name: '个人版',
    price: 19.9,
    desc: '每月',
    positioning: '尝鲜体验',
    features: ['文本对话 50 次', '图片生成 15 张', '视频生成 30 秒'],
    highlight: false,
  },
  {
    key: 'creator',
    name: '创作者版',
    price: 49,
    desc: '每月',
    positioning: '主力进阶',
    features: ['文本对话 200 次', '图片生成 50 张', '视频生成 120 秒'],
    highlight: true,
  },
  {
    key: 'studio',
    name: '工作室版',
    price: 79,
    desc: '每月',
    positioning: '重度 / 团队',
    features: ['文本对话 1000 次', '图片生成 300 张', '视频生成 480 秒'],
    highlight: false,
  },
]

const PLAN_LABEL: Record<string, string> = { free: '免费版', personal: '个人版', creator: '创作者版', studio: '工作室版' }
const PAID_PLANS = new Set(['personal', 'creator', 'studio'])
const FALLBACK_CONTACT = '3766253251@qq.com'
const EASE = [0.22, 1, 0.36, 1] as const

interface SiteConfig {
  payments_enabled: boolean
  contact_email: string
  contact_qq: string | null
}

export default function Profile() {
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [quota, setQuota] = useState<UserQuota | null>(null)
  const [paying, setPaying] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [fromSponsor, setFromSponsor] = useState(false)
  const [qrInfo, setQrInfo] = useState<{
    qrcode: string
    name: string
    money: number
    orderId: string
    channel: 'alipay' | 'wxpay'
  } | null>(null)
  const [upgradeBlocked, setUpgradeBlocked] = useState<string | null>(null)
  const [paidOk, setPaidOk] = useState(false)
  const [pendingPlan, setPendingPlan] = useState<{ key: string; name: string; price: number } | null>(null)
  const [site, setSite] = useState<SiteConfig>({
    payments_enabled: false,
    contact_email: FALLBACK_CONTACT,
    contact_qq: null,
  })
  const [contactPlan, setContactPlan] = useState<{ name: string; price: number } | null>(null)
  const reduce = useReducedMotion()

  useEffect(() => {
    load()
    loadSiteConfig()
    const params = new URLSearchParams(window.location.search)
    if (params.get('ref') === 'sponsor') setFromSponsor(true)
  }, [])

  async function loadSiteConfig() {
    try {
      const r = await invoke<{ payments_enabled?: boolean; contact_email?: string; contact_qq?: string | null }>(
        'site-config',
      )
      setSite({
        payments_enabled: !!r.payments_enabled,
        contact_email: r.contact_email || FALLBACK_CONTACT,
        contact_qq: r.contact_qq ?? null,
      })
    } catch {
      /* 静默：用默认值 */
    }
  }

  useEffect(() => {
    if (!qrInfo) return
    let alive = true
    const timer = setInterval(async () => {
      try {
        const r = await invokeGet<{ paid: boolean }>('payment-status', { orderId: qrInfo.orderId })
        if (alive && r.paid) {
          setQrInfo(null)
          setPaidOk(true)
          load()
        }
      } catch {
        /* 轮询失败静默忽略 */
      }
    }, 4000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [qrInfo])

  async function load() {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const uid = session?.user?.id
    if (!uid) return
    const [p, q] = await Promise.all([
      supabase.from('users').select('id, email, nickname, role, vip_expires_at').eq('id', uid).maybeSingle(),
      supabase
        .from('user_quotas')
        .select('text_remaining, image_remaining, video_remaining')
        .eq('user_id', uid)
        .maybeSingle(),
    ])
    setProfile((p.data as UserProfile) ?? null)
    setQuota((q.data as UserQuota) ?? null)
  }

  function jumpToApp(qrcode: string, channel: 'alipay' | 'wxpay') {
    if (/^(wxp|weixin|alipay|alipays|alipayqr):\/\//i.test(qrcode)) {
      window.location.href = qrcode
      return
    }
    if (channel === 'wxpay') {
      window.location.href = `weixin://scanqrcode`
      return
    }
    const code = qrcode.replace(/^https?:\/\/qr\.alipay\.com\//i, '')
    window.location.href = `alipayqr://platformapi/startapp?saId=10000007&qrcode=${encodeURIComponent(code)}`
  }

  async function upgrade(plan: string, channel: 'alipay' | 'wxpay') {
    if (plan === 'free' || paying) return
    setError('')
    setPaying(plan)
    setPendingPlan(null)
    try {
      const device = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'mobile' : 'pc'
      const res = await invoke<{ qrcode: string; payurl: string; money: number; name: string; orderId: string }>(
        'payment-create',
        { plan, device, pay_type: channel },
      )
      if (res.payurl) {
        window.location.href = res.payurl
      } else if (res.qrcode) {
        if (device === 'mobile') {
          jumpToApp(res.qrcode, channel)
          setQrInfo({ qrcode: res.qrcode, name: res.name, money: res.money, orderId: res.orderId, channel })
        } else {
          setQrInfo({ qrcode: res.qrcode, name: res.name, money: res.money, orderId: res.orderId, channel })
        }
      } else {
        setError('支付下单成功但未返回支付链接')
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPaying(null)
    }
  }

  const currentPlan = profile?.role === 'user' ? 'free' : (profile?.role ?? 'free')

  function handlePlanClick(p: { key: string; name: string; price: number }) {
    if (!site.payments_enabled) {
      if (p.key === 'free' || p.key === currentPlan) return
      setContactPlan({ name: p.name, price: p.price })
      return
    }
    if (PAID_PLANS.has(currentPlan) && p.key !== currentPlan && PAID_PLANS.has(p.key)) {
      setUpgradeBlocked(p.name)
      return
    }
    setPendingPlan({ key: p.key, name: p.name, price: p.price })
  }

  const quotaTiles = [
    { label: '文本剩余', value: quota?.text_remaining ?? 0, icon: MessageSquare },
    { label: '图片剩余', value: quota?.image_remaining ?? 0, icon: ImageIcon },
    { label: '视频剩余', value: quota?.video_remaining ?? 0, icon: Clapperboard },
  ]

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: EASE }}
      className="space-y-5 sm:space-y-6"
    >
      <header>
        <p className="eyebrow">账户</p>
        <h1 className="mt-1.5 text-[26px] font-bold tracking-[-0.02em] text-zinc-900 sm:text-[32px]">我的</h1>
        <p className="mt-1 text-[13px] text-zinc-500">个人信息、额度与套餐管理</p>
      </header>

      {/* ── 个人信息 ── */}
      <section className="surface overflow-hidden">
        {/* 浅色封面：深色头像压在浅色底上才有对比，深色封面会把头像「吃」掉 */}
        <div className="relative h-20 overflow-hidden bg-gradient-to-br from-zinc-200/70 via-zinc-100 to-white sm:h-24">
          <div className="absolute inset-0 [background-image:linear-gradient(to_right,rgba(9,9,11,0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgba(9,9,11,0.05)_1px,transparent_1px)] [background-size:28px_28px] [mask-image:linear-gradient(to_right,#000,transparent_75%)]" />
          <div className="absolute -left-10 -top-16 h-44 w-44 rounded-full bg-white/80 blur-2xl" />
          <div className="absolute -right-6 top-0 h-24 w-56 rotate-12 bg-gradient-to-l from-white/80 to-transparent" />
          <div className="absolute bottom-3 right-4 z-10 flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
            <Sparkles className="h-3.5 w-3.5" />
            Prompt Studio
          </div>
        </div>

        <div className="relative px-4 pb-5 sm:px-6 sm:pb-6">
          <div className="-mt-9 flex items-end gap-3.5 sm:gap-4">
            <div className="relative z-10 flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-zinc-900 to-zinc-600 text-xl font-bold text-white ring-4 ring-white sm:h-[72px] sm:w-[72px]">
              {(profile?.nickname || profile?.email || '?').slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1 pb-1">
              <h2 className="truncate text-[17px] font-semibold tracking-tight text-zinc-900">
                {profile?.nickname || '未设置昵称'}
              </h2>
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] text-zinc-400">
                <Mail className="h-3.5 w-3.5 shrink-0" />
                {profile?.email ?? '—'}
              </p>
            </div>
            <span
              className={`mb-1 inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold sm:px-3 sm:py-1.5 sm:text-[11px] ${
                currentPlan === 'free'
                  ? 'bg-zinc-100 text-zinc-600'
                  : 'bg-gradient-to-r from-amber-400 to-orange-500 text-white shadow-sm shadow-amber-500/25'
              }`}
            >
              {currentPlan !== 'free' && <Crown className="h-3 w-3" />}
              {PLAN_LABEL[currentPlan] ?? currentPlan}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-3">
            {quotaTiles.map(({ label, value, icon: Icon }) => (
              <div
                key={label}
                className="surface-quiet flex flex-col items-center justify-center gap-1 px-2 py-3 text-center"
              >
                <Icon className="mb-0.5 h-3.5 w-3.5 text-zinc-400" />
                <NumberTicker value={value} className="text-[20px] font-bold tabular-nums leading-none text-zinc-900 sm:text-[22px]" />
                <span className="text-[10.5px] text-zinc-400">{label}</span>
              </div>
            ))}
          </div>

          {currentPlan !== 'free' && profile?.vip_expires_at && (
            <p className="mt-3 text-[11px] text-zinc-400">
              套餐到期时间：{new Date(profile.vip_expires_at).toLocaleString('zh-CN')}
            </p>
          )}
        </div>
      </section>

      {/* ── 说明 ── */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-zinc-200/80 bg-white/70 px-4 py-3 text-[12.5px] leading-relaxed text-zinc-500">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
        <span>
          {site.payments_enabled ? (
            <>
              订阅后，在<strong className="font-semibold text-zinc-700">当前套餐有效期内不可中途变更或升级</strong>
              ；到期后可在本页重新选择套餐。
            </>
          ) : (
            <>
              在线支付暂未开放。需要开通套餐请联系管理员{' '}
              <a
                href={`mailto:${site.contact_email}`}
                className="font-semibold text-zinc-700 underline decoration-zinc-300 underline-offset-2 hover:text-zinc-900"
              >
                {site.contact_email}
              </a>
              ，核对后为你手动开通。
            </>
          )}
        </span>
      </div>

      {/* ── 套餐 ── */}
      <section>
        <div className="mb-3 flex items-end justify-between px-0.5">
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight text-zinc-900">选择套餐</h2>
            <p className="mt-0.5 text-[12px] text-zinc-400">
              {site.payments_enabled ? '付款成功后自动开通并发放额度' : '联系管理员，转账后手动开通'}
            </p>
          </div>
          <span className="hidden text-[11px] text-zinc-400 sm:block">随时可升级</span>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((p, i) => {
            const isCurrent = p.key === currentPlan
            const disabled = isCurrent || p.key === 'free' || !!paying
            return (
              <motion.div
                key={p.key}
                initial={reduce ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: i * 0.06, ease: EASE }}
                className={
                  p.highlight
                    ? 'relative rounded-[20px] bg-gradient-to-b from-zinc-900 via-zinc-700 to-zinc-400 p-[1.5px] shadow-[0_18px_40px_-24px_rgba(9,9,11,0.45)]'
                    : 'surface surface-hover overflow-hidden'
                }
              >
                {p.highlight && <BorderBeam />}
                <div
                  className={`flex h-full flex-col rounded-[18.5px] p-4 sm:p-5 ${
                    p.highlight ? 'bg-white' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div
                        className={`flex h-8 w-8 items-center justify-center rounded-[10px] ${
                          p.highlight || p.key !== 'free'
                            ? 'bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-[0_8px_18px_-10px_rgba(245,158,11,0.9)]'
                            : 'bg-zinc-100 text-zinc-400'
                        }`}
                      >
                        <Crown className="h-4 w-4" />
                      </div>
                      <span className="text-[14px] font-semibold text-zinc-900">{p.name}</span>
                    </div>
                    {p.highlight && (
                      <span className="rounded-full bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                        推荐
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 text-[11px] text-zinc-400">{p.positioning}</p>

                  <div className="mt-3 flex items-baseline gap-1">
                    {p.price === 0 ? (
                      <span className="text-[26px] font-bold tracking-tight text-zinc-900">免费</span>
                    ) : (
                      <>
                        <span className="text-[15px] font-semibold text-zinc-400">¥</span>
                        <span className="text-[28px] font-bold leading-none tracking-tight text-zinc-900">{p.price}</span>
                        <span className="whitespace-nowrap text-[11px] text-zinc-400">/ {p.desc}</span>
                      </>
                    )}
                  </div>

                  <ul className="mt-3.5 flex-1 space-y-1.5 border-t border-zinc-100 pt-3.5">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-start gap-1.5 text-[12px] leading-relaxed text-zinc-500">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                        {f}
                      </li>
                    ))}
                  </ul>

                  <button
                    onClick={() => handlePlanClick(p)}
                    disabled={disabled}
                    className={`mt-4 w-full !py-2.5 text-[13px] ${
                      disabled
                        ? 'cursor-default rounded-xl border border-zinc-200 bg-zinc-50 px-4 font-semibold text-zinc-400'
                        : p.highlight
                          ? 'btn-primary'
                          : 'btn-ghost !rounded-xl font-semibold'
                    }`}
                  >
                    {isCurrent ? '当前套餐' : p.key === 'free' ? '基础套餐' : paying === p.key ? '处理中…' : site.payments_enabled ? `升级 ${p.name}` : '联系管理员开通'}
                  </button>
                </div>
              </motion.div>
            )
          })}
        </div>
      </section>

      {/* ── 给作者回血 ── */}
      <section className="surface relative overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gradient-to-br from-rose-100 to-amber-100 opacity-70 blur-2xl" />
        {fromSponsor && (
          <p className="mb-4 rounded-xl bg-zinc-900 px-3 py-2 text-center text-[11.5px] font-medium text-white">
            你是从引导页来的吧？给作者回口血，它就能喝上奶茶了 🥤
          </p>
        )}
        <div className="relative flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-50 to-amber-50 text-2xl ring-1 ring-inset ring-rose-100">
            🩸
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-semibold tracking-tight text-zinc-900">给作者回口血</h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
              这个网站是穷鬼用 200 块零钱堆出来的。要是觉得好笑，就帮作者回口血吧 —— ¥199，够喝好几杯奶茶了。
            </p>
          </div>
          <button
            onClick={() =>
              site.payments_enabled
                ? setPendingPlan({ key: 'sponsor', name: '帮作者回血', price: 199 })
                : setContactPlan({ name: '帮作者回血', price: 199 })
            }
            disabled={!!paying}
            className="btn-primary w-full shrink-0 sm:w-auto"
          >
            {paying === 'sponsor' ? '处理中…' : site.payments_enabled ? '回血 ¥199' : '联系管理员 ¥199'}
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-600">{error}</p>
      )}
      {paidOk && (
        <motion.p
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-700"
        >
          ✓ 支付成功，套餐已开通，额度已发放
        </motion.p>
      )}

      <p className="pb-1 text-center text-[11px] text-zinc-400">
        {site.payments_enabled ? (
          '支付由第三方平台处理 · 付款成功后自动开通套餐并发放额度'
        ) : (
          <>
            在线支付暂未开放 · 开通请联系管理员{' '}
            <a
              href={`mailto:${site.contact_email}`}
              className="font-medium text-zinc-600 underline decoration-zinc-300 underline-offset-2 transition hover:text-zinc-900"
            >
              {site.contact_email}
            </a>
          </>
        )}
      </p>

      <ContactAdminModal
        open={!!contactPlan}
        planName={contactPlan?.name ?? ''}
        price={contactPlan?.price}
        email={site.contact_email}
        qq={site.contact_qq}
        userEmail={profile?.email ?? undefined}
        onClose={() => setContactPlan(null)}
      />

      {/* 支付方式选择 */}
      <Modal
        open={!!pendingPlan}
        onClose={() => setPendingPlan(null)}
        dismissable={!paying}
        title="选择支付方式"
        description={pendingPlan ? `${pendingPlan.name} · ¥${pendingPlan.price}` : undefined}
      >
        {pendingPlan && (
          <div className="space-y-2.5">
            {(
              [
                { key: 'wechat', label: '微信支付', channel: 'wxpay', color: 'bg-[#07C160]' },
                { key: 'alipay', label: '支付宝', channel: 'alipay', color: 'bg-[#1677FF]' },
              ] as const
            ).map((c) => (
              <button
                key={c.key}
                onClick={() => upgrade(pendingPlan.key, c.channel)}
                disabled={!!paying}
                className="flex w-full items-center gap-3 rounded-xl border border-zinc-200 bg-white px-3.5 py-3 text-left transition hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-60"
              >
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${c.color} text-white`}>
                  <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5">
                    <path d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 3.2a6.8 6.8 0 110 13.6 6.8 6.8 0 010-13.6z" />
                  </svg>
                </span>
                <span className="flex-1 text-[13.5px] font-semibold text-zinc-900">{c.label}</span>
                {paying === pendingPlan.key ? (
                  <span className="text-[11px] text-zinc-400">下单中…</span>
                ) : (
                  <span className="text-zinc-300">›</span>
                )}
              </button>
            ))}
            <p className="pt-1 text-center text-[11px] text-zinc-400">
              手机端会自动跳转对应 App；电脑端展示二维码扫码支付
            </p>
          </div>
        )}
      </Modal>

      {/* 扫码支付 */}
      <Modal open={!!qrInfo} onClose={() => setQrInfo(null)} title={qrInfo?.channel === 'wxpay' ? '微信扫码支付' : '支付宝扫码支付'}>
        {qrInfo && (
          <div className="flex flex-col items-center">
            <div className="rounded-2xl border border-zinc-200 p-3 shadow-sm">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(qrInfo.qrcode)}`}
                alt="支付二维码"
                className="h-52 w-52 sm:h-56 sm:w-56"
              />
            </div>
            <p className="mt-4 text-[13px] font-semibold text-zinc-900">
              {qrInfo.name} · ¥{qrInfo.money}
            </p>
            <p className="mt-1 text-[11.5px] text-zinc-400">
              请使用{qrInfo.channel === 'wxpay' ? '微信' : '支付宝'}「扫一扫」完成支付
            </p>
            <p className="mt-2.5 text-[11px] text-zinc-400">支付成功后自动开通，页面会刷新</p>
          </div>
        )}
      </Modal>

      {/* 不能中途升级 */}
      <Modal open={!!upgradeBlocked} onClose={() => setUpgradeBlocked(null)}>
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100">
            <Lock className="h-5 w-5 text-zinc-500" />
          </div>
          <h3 className="mt-4 text-[16px] font-semibold tracking-tight text-zinc-900">当前套餐有效期内不可中途升级</h3>
          <p className="mt-2 text-[12.5px] leading-relaxed text-zinc-500">
            你已订阅「{PLAN_LABEL[currentPlan] ?? currentPlan}」，本期到期前无法切换到「{upgradeBlocked}」。
          </p>
          <p className="mt-2 text-[11px] text-zinc-400">到期后可重新选择更高档次套餐。</p>
          <button onClick={() => setUpgradeBlocked(null)} className="btn-primary mt-5 w-full">
            我知道了
          </button>
        </div>
      </Modal>
    </motion.div>
  )
}
