import { useEffect, useRef, useState } from 'react'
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

/** 全站统一风格的下拉选择器，替代浏览器原生 select。受控组件，契约与原生一致。 */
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
  const rootRef = useRef<HTMLDivElement>(null)

  const flat: SelectOption[] = groups ? groups.flatMap((g) => g.options) : (options ?? [])
  const current = flat.find((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    function onDocDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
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

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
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

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            role="listbox"
            className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-64 overflow-y-auto rounded-2xl border border-gray-200/80 bg-white/95 p-1.5 shadow-xl shadow-black/10 backdrop-blur-xl"
          >
            {groups
              ? groups.map((g) => (
                  <div key={g.label} className="mb-1 last:mb-0">
                    <div className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                      {g.label}
                    </div>
                    {g.options.map((o) => (
                      <button
                        key={o.value}
                        type="button"
                        role="option"
                        aria-selected={o.value === value}
                        onClick={() => pick(o.value)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition ${
                          o.value === value ? 'bg-gray-100 font-medium text-gray-900' : 'text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        <span className="truncate">{o.label}</span>
                        {o.value === value && <Check className="h-3.5 w-3.5 shrink-0 text-gray-900" />}
                      </button>
                    ))}
                  </div>
                ))
              : (options ?? []).map((o) => (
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
                ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
