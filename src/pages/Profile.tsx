import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Crown, Check, X, Info, Lock } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { invoke, invokeGet } from '../lib/api'
import type { UserProfile, UserQuota } from '../lib/types'
import CountUp from '../components/CountUp'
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

/** 后台读不到时的兜底联系方式，保证用户永远能找到人。 */
const FALLBACK_CONTACT = '3766253251@qq.com'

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
  const [qrInfo, setQrInfo] = useState<{ qrcode: string; name: string; money: number; orderId: string; channel: 'alipay' | 'wxpay' } | null>(null)
  const [upgradeBlocked, setUpgradeBlocked] = useState<string | null>(null)
  const [paidOk, setPaidOk] = useState(false)
  // 待支付的套餐（点按钮后先弹支付方式选择，再下单）
  const [pendingPlan, setPendingPlan] = useState<{ key: string; name: string; price: number } | null>(null)
  // 在线支付是否开放 —— 由后台开关控制，关闭时点升级改为引导联系管理员
  const [site, setSite] = useState<SiteConfig>({
    payments_enabled: false,
    contact_email: FALLBACK_CONTACT,
    contact_qq: null,
  })
  const [contactPlan, setContactPlan] = useState<{ name: string; price: number } | null>(null)

  useEffect(() => {
    load()
    loadSiteConfig()
    const params = new URLSearchParams(window.location.search)
    if (params.get('ref') === 'sponsor') setFromSponsor(true)
  }, [])

  /**
   * 读取支付开关。
   *
   * 请求失败时保持默认值（关闭支付 + 兜底邮箱）—— 宁可让用户去找管理员，
   * 也不要在他不知情的情况下把他丢进一个必然失败的下单流程。
   */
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

  // 展示二维码后轮询订单状态：异步回调可能稍有延迟，轮询能让权益尽快刷新。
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
      supabase.from('user_quotas').select('text_remaining, image_remaining, video_remaining').eq('user_id', uid).maybeSingle(),
    ])
    setProfile((p.data as UserProfile) ?? null)
    setQuota((q.data as UserQuota) ?? null)
  }

  /** 手机端：把网关返回的二维码链接转成对应 App 的 scheme 直接跳起。 */
  function jumpToApp(qrcode: string, channel: 'alipay' | 'wxpay') {
    // 已是原生 scheme（如微信 wxp://）→ 直接跳
    if (/^(wxp|weixin|alipay|alipays|alipayqr):\/\//i.test(qrcode)) {
      window.location.href = qrcode
      return
    }
    if (channel === 'wxpay') {
      // 微信二维码页 → 拉起微信扫一扫
      window.location.href = `weixin://scanqrcode`
      return
    }
    // 支付宝：把 qr.alipay.com/xxx 里的 code 交给支付宝 App 唤起收银台
    const code = qrcode.replace(/^https?:\/\/qr\.alipay\.com\//i, '')
    window.location.href = `alipayqr://platformapi/startapp?saId=10000007&qrcode=${encodeURIComponent(code)}`
  }

  /** 真正下单。channel 显式传入，避免依赖 state 更新的时序。 */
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
        // 网关直接给了可跳转的收银台地址，优先用它
        window.location.href = res.payurl
      } else if (res.qrcode) {
        if (device === 'mobile') {
          jumpToApp(res.qrcode, channel)
          // 跳转后仍展示二维码作为兜底（用户返回页面时可继续扫码）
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

  // 在线支付关闭时，所有「付钱」入口统一改为引导联系管理员；
  // 已订阅有效付费套餐时仍然禁止中途切换（与支付是否开放无关）。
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

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6"
    >
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-gray-900">我的</h1>
        <p className="mt-1 text-sm text-gray-500">个人信息与套餐管理</p>
      </div>

      {/* 个人信息 */}
      <div className="card overflow-hidden p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-gray-900 to-gray-700 text-xl font-bold text-white shadow-lg shadow-black/20">
            {(profile?.nickname || profile?.email || '?').slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-lg font-bold text-gray-900">{profile?.nickname || '未设置昵称'}</div>
            <div className="truncate text-sm text-gray-500">{profile?.email}</div>
          </div>
          <span
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              currentPlan === 'free'
                ? 'bg-gray-100 text-gray-700'
                : 'bg-gradient-to-r from-amber-400 to-orange-500 text-white shadow-sm'
            }`}
          >
            {PLAN_LABEL[currentPlan] ?? currentPlan}
          </span>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-4 border-t border-gray-200 pt-5">
          {[
            { label: '文本剩余', value: quota?.text_remaining ?? 0, grad: 'from-gray-900 to-gray-700' },
            { label: '图片剩余', value: quota?.image_remaining ?? 0, grad: 'from-gray-900 to-gray-700' },
            { label: '视频剩余', value: quota?.video_remaining ?? 0, grad: 'from-gray-800 to-gray-600' },
          ].map((x) => (
            <div key={x.label} className="text-center">
              <div className={`bg-gradient-to-r ${x.grad} bg-clip-text text-2xl font-bold text-transparent`}>
                <CountUp value={x.value} />
              </div>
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

      {/* 订阅提示 */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-gray-200 bg-gray-50/60 px-4 py-3 text-sm text-gray-500">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
        <span>
          {site.payments_enabled ? (
            <>
              订阅后，在<strong className="font-semibold text-gray-700">当前套餐有效期内不可中途变更或升级</strong>；到期后可在本页重新选择套餐。
            </>
          ) : (
            <>
              在线支付暂未开放。需要开通套餐请联系管理员{' '}
              <strong className="font-semibold text-gray-700">{site.contact_email}</strong>
              ，核对后为你手动开通。
            </>
          )}
        </span>
      </div>

      {/* 套餐选择 */}
      <div className="grid gap-5 lg:grid-cols-3">
        {PLANS.map((p, i) => (
          <motion.div
            key={p.key}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: i * 0.1, ease: [0.22, 1, 0.36, 1] }}
            className={
              p.highlight
                ? 'relative rounded-[26px] bg-gradient-to-br from-gray-900 to-gray-700 p-[1.5px] shadow-xl shadow-black/10'
                : 'card card-hover relative'
            }
          >
            {p.highlight && (
              <span className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-gray-900 shadow-sm ring-1 ring-gray-200">
                推荐
              </span>
            )}
            <div className={`h-full rounded-[24px] ${p.highlight ? 'bg-white p-6' : 'p-6'}`}>
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                    p.key === 'free'
                      ? 'bg-gray-100'
                      : 'bg-gradient-to-br from-amber-400 to-orange-500 shadow-md shadow-amber-500/25'
                  }`}
                >
                  <Crown className={`h-4 w-4 ${p.key === 'free' ? 'text-gray-400' : 'text-white'}`} />
                </div>
                <span className="text-lg font-bold text-gray-900">{p.name}</span>
                {p.positioning && (
                  <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-500">{p.positioning}</span>
                )}
              </div>
              <div className="mt-3 flex items-baseline gap-1">
                <span className="text-3xl font-bold text-gray-900">¥{p.price}</span>
                <span className="whitespace-nowrap text-xs text-gray-400">/ {p.desc}</span>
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
                onClick={() => handlePlanClick(p)}
                disabled={p.key === currentPlan || p.key === 'free' || !!paying}
                className={`mt-6 w-full ${
                  p.key === currentPlan || p.key === 'free'
                    ? 'cursor-default rounded-xl border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-400'
                    : 'btn-primary shine'
                }`}
              >
                {p.key === currentPlan
                  ? '当前套餐'
                  : p.key === 'free'
                    ? '基础套餐'
                    : paying === p.key
                      ? '跳转中…'
                      : site.payments_enabled
                        ? `升级 ${p.name}`
                        : '联系管理员开通'}
              </button>
            </div>
          </motion.div>
        ))}
      </div>

      {/* 给作者回血 */}
      <div className="card overflow-hidden p-6">
        {fromSponsor && (
          <p className="mb-4 rounded-xl bg-gradient-to-r from-gray-900 to-gray-700 px-3 py-2 text-center text-xs font-medium text-white">
            你是从引导页来的吧？给作者回口血，它就能喝上奶茶了 🥤
          </p>
        )}
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="text-3xl">🩸</div>
          <h3 className="text-lg font-bold text-gray-900">给作者回口血</h3>
          <p className="max-w-md text-sm text-gray-500">
            这个网站是穷鬼用 200 块零钱堆出来的。要是觉得好笑，就帮作者回口血吧 —— ¥199，够喝好几杯奶茶了。
          </p>
          <button
            onClick={() =>
              site.payments_enabled
                ? setPendingPlan({ key: 'sponsor', name: '帮作者回血', price: 199 })
                : setContactPlan({ name: '帮作者回血', price: 199 })
            }
            disabled={!!paying}
            className="btn-primary shine mt-1 px-8"
          >
            {paying === 'sponsor' ? '跳转中…' : site.payments_enabled ? '帮作者回血 ¥199' : '联系管理员回血 ¥199'}
          </button>
        </div>
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>
      )}
      {paidOk && (
        <motion.p
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700"
        >
          ✓ 支付成功，套餐已开通，额度已发放
        </motion.p>
      )}
      <p className="text-center text-[11px] text-gray-400">
        {site.payments_enabled ? (
          '支付由易支付平台处理 · 付款成功后自动开通套餐并发放额度'
        ) : (
          <>
            在线支付暂未开放 · 开通请联系管理员{' '}
            <a
              href={`mailto:${site.contact_email}`}
              className="font-medium text-gray-600 underline decoration-gray-300 underline-offset-2 transition hover:text-gray-900"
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

      {/* 支付方式选择弹窗 */}
      {pendingPlan && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => !paying && setPendingPlan(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="card w-full max-w-sm p-6"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 标题居中：X 按钮绝对定位，避免把标题挤偏 */}
            <div className="relative flex h-8 items-center justify-center">
              <h3 className="text-lg font-bold text-gray-900">选择支付方式</h3>
              <button
                onClick={() => !paying && setPendingPlan(null)}
                className="absolute right-0 rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-2xl bg-gray-50 px-4 py-3 text-center">
              <div className="text-sm text-gray-500">{pendingPlan.name}</div>
              <div className="mt-0.5 text-2xl font-bold text-gray-900">¥{pendingPlan.price}</div>
            </div>

            <div className="mt-4 space-y-3">
              {([
                { key: 'wechat', label: '微信支付', channel: 'wxpay', color: 'bg-[#07C160]' },
                { key: 'alipay', label: '支付宝', channel: 'alipay', color: 'bg-[#1677FF]' },
              ] as const).map((c) => (
                <button
                  key={c.key}
                  onClick={() => upgrade(pendingPlan.key, c.channel)}
                  disabled={!!paying}
                  className="flex w-full items-center gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3.5 text-left transition hover:border-gray-300 hover:bg-gray-50 disabled:opacity-60"
                >
                  <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${c.color} text-white`}>
                    <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5">
                      <path d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 3.2a6.8 6.8 0 110 13.6 6.8 6.8 0 010-13.6z" />
                    </svg>
                  </span>
                  <span className="flex-1 text-sm font-semibold text-gray-900">{c.label}</span>
                  {paying === pendingPlan.key ? (
                    <span className="text-xs text-gray-400">下单中…</span>
                  ) : (
                    <span className="text-xs text-gray-400">›</span>
                  )}
                </button>
              ))}
            </div>

            <p className="mt-4 text-center text-[11px] text-gray-400">
              手机端将自动跳转对应 App；电脑端展示二维码扫码支付
            </p>
          </motion.div>
        </motion.div>
      )}

      {/* 扫码支付弹窗 */}
      {qrInfo && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setQrInfo(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="card w-full max-w-sm p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative flex h-8 items-center justify-center">
              <h3 className="text-lg font-bold text-gray-900">
                {qrInfo.channel === 'wxpay' ? '微信扫码支付' : '支付宝扫码支付'}
              </h3>
              <button
                onClick={() => setQrInfo(null)}
                className="absolute right-0 rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 flex flex-col items-center">
              <div className="rounded-2xl border border-gray-200 p-3 shadow-sm">
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(qrInfo.qrcode)}`}
                  alt="支付二维码"
                  className="h-56 w-56"
                />
              </div>
              <p className="mt-4 text-sm font-medium text-gray-900">
                {qrInfo.name} · ¥{qrInfo.money}
              </p>
              <p className="mt-1 text-xs text-gray-400">
                请使用{qrInfo.channel === 'wxpay' ? '微信' : '支付宝'}「扫一扫」完成支付
              </p>
              <p className="mt-3 text-[11px] text-gray-400">支付成功后自动开通套餐，页面会自动刷新</p>
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* 不能中途升级提示卡片 */}
      {upgradeBlocked && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setUpgradeBlocked(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="card w-full max-w-sm p-6 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
              <Lock className="h-5 w-5 text-gray-600" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-gray-900">当前套餐有效期内不可中途升级</h3>
            <p className="mt-2 text-sm text-gray-500">
              你已订阅「{PLAN_LABEL[currentPlan] ?? currentPlan}」，在本期到期前无法切换到「{upgradeBlocked}」。
            </p>
            <p className="mt-3 text-xs text-gray-400">到期后可在「我的」页面重新选择更高档次套餐。</p>
            <button
              onClick={() => setUpgradeBlocked(null)}
              className="btn-primary shine mt-5 w-full"
            >
              我知道了
            </button>
          </motion.div>
        </motion.div>
      )}
    </motion.div>
  )
}
