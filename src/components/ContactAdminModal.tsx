import { useEffect, useState } from 'react'
import { Check, Copy, Mail, MessageCircle } from 'lucide-react'
import Modal from './ui/Modal'

interface Props {
  open: boolean
  /** 想开通的套餐名，如「创作者版」 */
  planName: string
  /** 需要支付的金额；不传表示免费/无需金额 */
  price?: number
  /** 管理员联系方式（由 site-config 下发，后台可改） */
  email: string
  /** QQ 号（邮箱是 QQ 邮箱时下发），方便用户直接加好友 */
  qq?: string | null
  /** 用户自己的注册邮箱，写进申请正文里，省得管理员再问一遍 */
  userEmail?: string
  onClose: () => void
}

/** 剪贴板在 http 或旧浏览器里可能不可用，用 execCommand 兜底。 */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return ok
    } catch {
      return false
    }
  }
}

/**
 * 开通引导弹窗。
 *
 * 在线支付通道暂时关闭，用户点「升级」不应该看到下单失败的报错，
 * 而应该明确知道下一步该做什么：加管理员 → 转账 → 报邮箱 → 人工开通。
 * 三件事都做成可一键复制/一键发信，尽量少让用户手打。
 */
export default function ContactAdminModal({ open, planName, price, email, qq, userEmail, onClose }: Props) {
  const [copied, setCopied] = useState<'email' | 'apply' | null>(null)

  useEffect(() => {
    if (!open) setCopied(null)
  }, [open])

  const amount = typeof price === 'number' && price > 0 ? `¥${price}` : ''
  const subject = `申请开通「${planName}」`
  const body = [
    `你好，我想开通 Prompt Studio 的「${planName}」${amount ? `（${amount}）` : ''}。`,
    userEmail ? `我的注册邮箱：${userEmail}` : '',
    '付款方式请告诉我，我转账后把凭证发给你。',
  ]
    .filter(Boolean)
    .join('\n')

  const mailto = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  const applyText = `${subject}\n${body}`

  async function doCopy(what: 'email' | 'apply') {
    const ok = await copyText(what === 'email' ? email : applyText)
    if (ok) {
      setCopied(what)
      setTimeout(() => setCopied(null), 1800)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="开通请联系管理员"
      description="在线支付暂未开放，核对付款后管理员会手动为你开通"
    >
      <div className="rounded-xl border border-zinc-100 bg-zinc-50/80 px-4 py-3 text-center">
        <div className="text-[12px] text-zinc-500">{planName}</div>
        {amount && <div className="mt-0.5 text-[24px] font-bold tracking-tight text-zinc-900">{amount}</div>}
      </div>

      <div className="mt-3 flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2.5">
        <Mail className="h-4 w-4 shrink-0 text-zinc-400" />
        <span className="min-w-0 flex-1 select-all truncate font-mono text-[12.5px] text-zinc-900">{email}</span>
        <button
          onClick={() => doCopy('email')}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
        >
          {copied === 'email' ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" /> 已复制
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" /> 复制
            </>
          )}
        </button>
      </div>

      <div className="mt-3 flex gap-2">
        <a href={mailto} className="btn-primary flex-1 !py-2.5 text-[13px]">
          发邮件申请
        </a>
        <button
          onClick={() => doCopy('apply')}
          className="btn-ghost !rounded-xl !py-2.5 text-[13px] font-medium"
        >
          {copied === 'apply' ? (
            <>
              <Check className="h-4 w-4 text-emerald-600" /> 已复制
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" /> 复制申请
            </>
          )}
        </button>
      </div>

      <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[11px] leading-relaxed text-zinc-400">
        {qq ? (
          <>
            <MessageCircle className="h-3.5 w-3.5" />
            也可在 QQ 搜索 <span className="font-mono text-zinc-600">{qq}</span> 添加好友
          </>
        ) : (
          '建议在邮件里写明你的注册邮箱，方便管理员核对账号'
        )}
      </p>
    </Modal>
  )
}
