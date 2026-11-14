import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { X } from 'lucide-react'

interface Props {
  open: boolean
  onClose: () => void
  title?: React.ReactNode
  children: React.ReactNode
  /** 尾部内容（按钮区），与正文留出固定间距 */
  footer?: React.ReactNode
  className?: string
  /** 是否允许关闭（支付下单中可临时禁用） */
  dismissable?: boolean
  /** 标题下方的一句说明 */
  description?: string
}

/**
 * 全站统一弹窗。
 *
 * - Portal 到 body，避免被父级 transform / overflow 裁切
 * - 打开时锁滚动、监听 Esc
 * - 只动画 opacity / transform，关闭后立即卸载
 */
export default function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  className = 'max-w-sm',
  dismissable = true,
  description,
}: Props) {
  const reduce = useReducedMotion()

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissable) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      document.removeEventListener('keydown', onKey)
    }
  }, [open, dismissable, onClose])

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[70] flex items-end justify-center p-3 sm:items-center sm:p-5"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div
            className="absolute inset-0 bg-zinc-950/45 backdrop-blur-[3px]"
            onClick={() => dismissable && onClose()}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : undefined}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className={`surface relative w-full ${className} max-h-[90dvh] overflow-y-auto p-5 sm:p-6`}
          >
            {dismissable && (
              <button
                onClick={onClose}
                aria-label="关闭"
                className="absolute right-4 top-4 z-10 rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            {(title || description) && (
              <div className="mb-4 pr-8">
                {title && <h3 className="text-[17px] font-semibold tracking-tight text-zinc-900">{title}</h3>}
                {description && <p className="mt-1 text-[12px] leading-relaxed text-zinc-400">{description}</p>}
              </div>
            )}
            {children}
            {footer && <div className="mt-5">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
