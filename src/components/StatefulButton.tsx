import { AnimatePresence, motion } from 'framer-motion'
import { Check, Loader2 } from 'lucide-react'

export type ButtonStatus = 'idle' | 'loading' | 'success'

interface Props {
  status: ButtonStatus
  onClick?: () => void
  disabled?: boolean
  idleText?: string
  loadingText?: string
  successText?: string
}

/** 状态按钮：点击后「生成中…」→ 完成后「完成」，再回到初始态。 */
export default function StatefulButton({
  status,
  onClick,
  disabled,
  idleText = '生成',
  loadingText = '生成中…',
  successText = '完成',
}: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || status !== 'idle'}
      className="relative inline-flex h-11 min-w-36 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 px-5 text-sm font-semibold text-white shadow-lg shadow-violet-500/30 transition hover:shadow-xl hover:shadow-violet-500/40 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
    >
      <AnimatePresence mode="wait" initial={false}>
        {status === 'idle' && (
          <motion.span
            key="idle"
            initial={{ y: -14, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 14, opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            {idleText}
          </motion.span>
        )}
        {status === 'loading' && (
          <motion.span
            key="loading"
            initial={{ y: -14, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 14, opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="flex items-center gap-2"
          >
            <Loader2 className="h-4 w-4 animate-spin" />
            {loadingText}
          </motion.span>
        )}
        {status === 'success' && (
          <motion.span
            key="success"
            initial={{ y: -14, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 14, opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="flex items-center gap-2"
          >
            <Check className="h-4 w-4" />
            {successText}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  )
}
