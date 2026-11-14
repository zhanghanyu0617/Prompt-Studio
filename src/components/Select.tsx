import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown } from 'lucide-react'

export interface SelectOption {
  value: string
  label: string
  desc?: string
}

export interface SelectGroup {
  label: string
  options: SelectOption[]
}

interface Props {
  value: string
  onChange: (value: string) => void
  options?: SelectOption[]
  groups?: SelectGroup[]
  disabled?: boolean
  placeholder?: string
  className?: string
}

const MENU_MAX = 340
const EDGE = 12
const GAP = 8

type Placement = {
  left: number
  width: number
  top?: number
  bottom?: number
  maxHeight: number
  up: boolean
}

/**
 * 全站统一风格的下拉选择器，替代浏览器原生 select。受控组件，契约与原生一致。
 * 面板挂在 body 上并按可视空间自动向上/向下展开 —— 底部输入框上方的选择器不会再被视口裁掉。
 */
export default function Select({
  value,
  onChange,
  options,
  groups,
  disabled = false,
  placeholder = '请选择',
  className = '',
}: Props) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<Placement | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const flat: SelectOption[] = groups ? groups.flatMap((g) => g.options) : (options ?? [])
  const current = flat.find((o) => o.value === value)

  const place = useCallback(() => {
    const btn = btnRef.current
    if (!btn) return
    const r = btn.getBoundingClientRect()
    const roomBelow = window.innerHeight - r.bottom - GAP - EDGE
    const roomAbove = r.top - GAP - EDGE
    const up = roomBelow < 200 && roomAbove > roomBelow
    const maxHeight = Math.min(MENU_MAX, Math.max(96, up ? roomAbove : roomBelow))
    const width = Math.min(Math.max(r.width, 208), window.innerWidth - EDGE * 2)
    const left = Math.min(Math.max(EDGE, r.left), Math.max(EDGE, window.innerWidth - width - EDGE))
    setPos(
      up
        ? { left, width, bottom: window.innerHeight - r.top + GAP, maxHeight, up }
        : { left, width, top: r.bottom + GAP, maxHeight, up },
    )
  }, [])

  useLayoutEffect(() => {
    if (open) place()
  }, [open, place])

  useEffect(() => {
    if (!open) return
    // 滚动（含内层滚动容器）/ 尺寸变化时重新定位，避免面板与按钮脱位
    const onShift = () => place()
    window.addEventListener('scroll', onShift, true)
    window.addEventListener('resize', onShift)
    return () => {
      window.removeEventListener('scroll', onShift, true)
      window.removeEventListener('resize', onShift)
    }
  }, [open, place])

  useEffect(() => {
    if (!open) return
    function onDocDown(e: MouseEvent) {
      const t = e.target as Node
      if (rootRef.current?.contains(t) || menuRef.current?.contains(t)) return
      setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDocDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const pick = (v: string) => {
    onChange(v)
    setOpen(false)
  }

  const optionButton = (o: SelectOption) => (
    <button
      key={o.value}
      type="button"
      role="option"
      aria-selected={o.value === value}
      onClick={() => pick(o.value)}
      className={`flex w-full items-start justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition ${
        o.value === value ? 'bg-gray-100 font-medium text-gray-900' : 'text-gray-600 hover:bg-gray-50'
      }`}
    >
      <span className="min-w-0">
        <span className="block truncate">{o.label}</span>
        {o.desc && <span className="mt-0.5 block text-[11px] text-gray-400">{o.desc}</span>}
      </span>
      {o.value === value && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-900" />}
    </button>
  )

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${
          open
            ? 'border-gray-300 bg-white shadow-[0_0_0_4px_rgba(0,0,0,0.05)]'
            : 'border-gray-200/80 bg-white/80 hover:border-gray-300'
        }`}
      >
        <span className={`truncate ${current ? 'font-medium text-gray-900' : 'text-gray-400'}`}>
          {current ? current.label : placeholder}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-gray-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {createPortal(
        <AnimatePresence>
          {open && pos && (
            <motion.div
              ref={menuRef}
              role="listbox"
              initial={{ opacity: 0, y: pos.up ? 4 : -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: pos.up ? 4 : -4, scale: 0.98 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              style={{
                position: 'fixed',
                left: pos.left,
                width: pos.width,
                top: pos.top,
                bottom: pos.bottom,
                maxHeight: pos.maxHeight,
                transformOrigin: pos.up ? 'bottom center' : 'top center',
              }}
              className="z-[80] overscroll-contain overflow-y-auto rounded-2xl border border-gray-200/80 bg-white/95 p-1.5 shadow-[0_18px_48px_-18px_rgba(9,9,11,0.3)] backdrop-blur-xl"
            >
              {groups
                ? groups.map((g) => (
                    <div key={g.label} className="mb-1 last:mb-0">
                      <div className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                        {g.label}
                      </div>
                      {g.options.map(optionButton)}
                    </div>
                  ))
                : flat.map(optionButton)}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  )
}
