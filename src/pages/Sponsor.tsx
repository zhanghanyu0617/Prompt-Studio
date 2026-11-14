import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, Check, Coffee, AudioLines, Presentation, ArrowUpRight } from 'lucide-react'
import { invoke } from '../lib/api'
import ContactAdminModal from '../components/ContactAdminModal'
import Modal from '../components/ui/Modal'
import BorderBeam from '../components/ui/BorderBeam'

const FALLBACK_CONTACT = '3766253251@qq.com'
const EASE = [0.22, 1, 0.36, 1] as const

export default function Sponsor() {
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState('')
  const [qrInfo, setQrInfo] = useState<{ qrcode: string; name: string; money: number; orderId: string } | null>(null)
  const [site, setSite] = useState<{ payments_enabled: boolean; contact_email: string; contact_qq: string | null }>({
    payments_enabled: false,
    contact_email: FALLBACK_CONTACT,
    contact_qq: null,
  })
  const [contactOpen, setContactOpen] = useState(false)
  const reduce = useReducedMotion()

  useEffect(() => {
    invoke<{ payments_enabled?: boolean; contact_email?: string; contact_qq?: string | null }>('site-config')
      .then((r) =>
        setSite({
          payments_enabled: !!r.payments_enabled,
          contact_email: r.contact_email || FALLBACK_CONTACT,
          contact_qq: r.contact_qq ?? null,
        }),
      )
      .catch(() => {
        /* 读不到就用默认值：关闭支付 + 兜底邮箱 */
      })
  }, [])

  async function upgrade(plan: string) {
    if (paying) return
    setError('')
    setPaying(true)
    try {
      const device = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'mobile' : 'pc'
      const res = await invoke<{ qrcode: string; payurl: string; money: number; name: string; orderId: string }>(
        'payment-create',
        { plan, device },
      )
      if (res.qrcode) {
        if (device === 'mobile') {
          const scheme = `alipayqr://platformapi/startapp?saId=10000007&qrcode=${encodeURIComponent(res.qrcode)}`
          window.location.href = scheme
        } else {
          setQrInfo({ qrcode: res.qrcode, name: res.name, money: res.money, orderId: res.orderId })
        }
      } else if (res.payurl) {
        window.location.href = res.payurl
      } else {
        setError('支付下单成功但未返回支付链接')
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPaying(false)
    }
  }

  const accelerate = [
    { icon: AudioLines, title: '音频生成', desc: '把文字一键变成语音 / 播客，开口即所得。' },
    { icon: Presentation, title: 'PPT 生成', desc: '一句话生成精美演示，告别熬夜排版。' },
  ]

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: EASE }}
      className="space-y-5 sm:space-y-6"
    >
      <header>
        <a
          href="/app"
          className="inline-flex items-center gap-1.5 text-[12px] text-zinc-400 transition hover:text-zinc-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回工作台
        </a>
        <p className="eyebrow mt-3">支持作者</p>
        <h1 className="mt-1.5 text-[26px] font-bold tracking-[-0.02em] text-zinc-900 sm:text-[32px]">
          请作者喝杯奶茶
        </h1>
        <p className="mt-1 text-[13px] text-zinc-500">想催更「音频生成」「PPT 生成」？这杯奶茶就是进度条。</p>
      </header>

      <section className="surface relative overflow-hidden">
        <BorderBeam />
        <div className="grid lg:grid-cols-[1.05fr_0.95fr]">
          {/* 左：价格与行动 */}
          <div className="flex flex-col items-center px-5 py-8 text-center sm:px-8 lg:items-start lg:py-10 lg:text-left">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-50 to-rose-50 text-amber-500 ring-1 ring-inset ring-amber-100">
              <Coffee className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-[19px] font-semibold tracking-tight text-zinc-900">加速开发 · 一杯奶茶</h2>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-[15px] font-semibold text-zinc-400">¥</span>
              <span className="text-[40px] font-bold leading-none tracking-tight text-zinc-900">199</span>
              <span className="text-[12px] text-zinc-400">/ 杯</span>
            </div>
            <p className="mt-3 max-w-sm text-[13px] leading-relaxed text-zinc-500">
              每一杯奶茶都是一行代码。喝得越多，音频和 PPT 来得越快 —— 作者喝上奶茶，你早日用上新功能。
            </p>

            <button
              onClick={() => (site.payments_enabled ? upgrade('sponsor') : setContactOpen(true))}
              disabled={paying}
              className="btn-primary mt-6 w-full sm:w-auto sm:px-8"
            >
              {paying ? '处理中…' : site.payments_enabled ? '请作者喝一杯' : '联系管理员请一杯'}
              <ArrowUpRight className="h-4 w-4" />
            </button>

            <p className="mt-3 text-[11px] text-zinc-400">
              {site.payments_enabled ? (
                '支付由第三方平台处理 · 付款后作者会收到你的心意'
              ) : (
                <>
                  在线支付暂未开放 · 请联系{' '}
                  <a
                    href={`mailto:${site.contact_email}`}
                    className="font-medium text-zinc-600 underline decoration-zinc-300 underline-offset-2 transition hover:text-zinc-900"
                  >
                    {site.contact_email}
                  </a>
                </>
              )}
            </p>
          </div>

          {/* 右：正在解锁的功能 */}
          <div className="border-t border-zinc-100 bg-zinc-50/60 p-5 sm:p-7 lg:border-l lg:border-t-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">正在加速</p>
            <div className="mt-3 space-y-2.5">
              {accelerate.map(({ icon: Icon, title, desc }) => (
                <div
                  key={title}
                  className="flex items-start gap-3 rounded-xl border border-zinc-200/70 bg-white p-3"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-white">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-zinc-900">{title}</span>
                      <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 ring-1 ring-inset ring-amber-100">
                        开发中
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-zinc-500">{desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <ul className="mt-5 space-y-2 border-t border-zinc-200/70 pt-4">
              {['优先开发你点名的功能', '开发进度同步给你', '作者奶茶自由 +10 杯'].map((t) => (
                <li key={t} className="flex items-center gap-2 text-[12px] text-zinc-500">
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-600">{error}</p>
      )}

      <Modal open={!!qrInfo} onClose={() => setQrInfo(null)} title="支付宝扫码支付">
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
            <p className="mt-1 text-[11.5px] text-zinc-400">请使用支付宝「扫一扫」完成支付</p>
            <p className="mt-2.5 text-[11px] text-zinc-400">支付成功后作者会收到你的心意</p>
          </div>
        )}
      </Modal>

      <ContactAdminModal
        open={contactOpen}
        planName="请作者喝杯奶茶"
        price={199}
        email={site.contact_email}
        qq={site.contact_qq}
        onClose={() => setContactOpen(false)}
      />
    </motion.div>
  )
}
