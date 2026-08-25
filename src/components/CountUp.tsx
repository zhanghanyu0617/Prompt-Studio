import { useEffect, useRef } from 'react'
import { animate } from 'framer-motion'

interface Props {
  value: number
  duration?: number
  className?: string
  prefix?: string
  suffix?: string
}

/** 数字滚动动画，值变化时从当前值平滑过渡到目标值。 */
export default function CountUp({ value, duration = 0.9, className = '', prefix = '', suffix = '' }: Props) {
  const ref = useRef<HTMLSpanElement>(null)
  const prev = useRef(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const controls = animate(prev.current, value, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        el.textContent = `${prefix}${Math.round(v).toLocaleString()}${suffix}`
      },
    })
    prev.current = value
    return () => controls.stop()
  }, [value, duration, prefix, suffix])

  return (
    <span ref={ref} className={className}>
      {prefix}
      {Math.round(prev.current).toLocaleString()}
      {suffix}
    </span>
  )
}
