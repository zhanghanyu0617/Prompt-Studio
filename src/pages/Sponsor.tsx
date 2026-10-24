import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { X, Check, ArrowLeft } from 'lucide-react'
import { invoke } from '../lib/api'
import ContactAdminModal from '../components/ContactAdminModal'

const FALLBACK_CONTACT = '3766253251@qq.com'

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
    { icon: '🎙️', title: '音频生成', desc: '把文字一键变成语音 / 播客，开口即所得。' },
    { icon: '📊', title: 'PPT 生成', desc: '一句话生成精美演示，告别熬夜排版。' },
  ]

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6"
    >
      <div>
        <a href="/app" className="inline-flex items-center gap-1.5 text-sm text-gray-400 transition hover:text-gray-700">
          <ArrowLeft className="h-4 w-4" />
          返回工作台
        </a>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-gray-900">请作者喝杯奶茶 🧋</h1>
        <p className="mt-1 text-sm text-gray-500">想催更体验「音频生成」「PPT 生成」？请作者喝杯奶茶，开发进度直接拉满。</p>
      </div>

      {/* 加速通道主卡 */}
      <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-gray-900 to-gray-700 p-[1.5px] shadow-xl shadow-black/10">
        <div className="rounded-[24px] bg-white p-7">
          <div className="flex flex-col items-center text-center">
            <div className="text-5xl">🧋</div>
            <h3 className="mt-3 text-xl font-bold text-gray-900">加速开发 · 请作者喝杯奶茶</h3>
            <div className="mt-2 inline-flex items-baseline gap-1">
              <span className="text-4xl font-bold text-gray-900">¥199</span>
              <span className="text-sm text-gray-400">/ 杯</span>
            </div>
            <p className="mt-3 max-w-md text-sm text-gray-500">
              每一杯奶茶都是一行代码。喝得越多，音频和 PPT 来得越快 —— 作者喝上奶茶，你早日用上新功能。
            </p>

            <button
              onClick={() => (site.payments_enabled ? upgrade('sponsor') : setContactOpen(true))}
              disabled={paying}
              className="btn-primary shine mt-6 px-10"
            >
              {paying ? '跳转中…' : site.payments_enabled ? '请作者喝杯奶茶 ¥199' : '联系管理员请奶茶 ¥199'}
            </button>

            <p className="mt-3 text-[11px] text-gray-400">
              {site.payments_enabled ? (
                '支付由易支付平台处理 · 付款成功后作者会收到你的心意 🥤'
              ) : (
                <>
                  在线支付暂未开放 · 请联系{' '}
                  <a
                    href={`mailto:${site.contact_email}`}
                    className="font-medium text-gray-600 underline decoration-gray-300 underline-offset-2 transition hover:text-gray-900"
                  >
                    {site.contact_email}
                  </a>
                </>
              )}
            </p>
          </div>

          <div className="mt-7 grid gap-4 border-t border-gray-200 pt-6 sm:grid-cols-2">
            {accelerate.map((f) => (
              <div key={f.title} className="rounded-2xl bg-gray-50 p-4">
                <div className="flex items-center gap-2">
                  <span className="text-xl">{f.icon}</span>
                  <span className="font-semibold text-gray-900">{f.title}</span>
                  <span className="ml-auto rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700">加速中</span>
                </div>
                <p className="mt-2 text-sm text-gray-500">{f.desc}</p>
              </div>
            ))}
          </div>

          <ul className="mt-6 space-y-2">
            {['优先开发你点名的功能', '开发进度同步给你', '作者奶茶自由 +10 杯'].map((t) => (
              <li key={t} className="flex items-center gap-2 text-sm text-gray-500">
                <Check className="h-4 w-4 text-emerald-600" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>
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
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-gray-900">支付宝扫码支付</h3>
              <button
                onClick={() => setQrInfo(null)}
                className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-900"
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
              <p className="mt-1 text-xs text-gray-400">请使用支付宝「扫一扫」完成支付</p>
              <p className="mt-3 text-[11px] text-gray-400">支付成功后作者会收到你的心意，感谢支持 🧋</p>
            </div>
          </motion.div>
        </motion.div>
      )}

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
