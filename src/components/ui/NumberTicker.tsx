import { useEffect, useRef } from 'react'
import { animate, useReducedMotion } from 'framer-motion'

interface Props {
  value: number
  duration?: number
  className?: string
  prefix?: string
  suffix?: string
  /** 小数位，默认 0 */
  decimals?: number
}

/**
 * 数字滚动（Magic UI NumberTicker 的思路）。
 *
 * 与旧 CountUp 的差别：
 * - 首次渲染不写死 0 再跳到目标，而是直接到位，避免刷新时「先 0 后数字」的闪烁
 * - 用 document fragment 级文本更新，不触发 React 重渲染
 * - 尊重 prefers-reduced-motion
 */
export default function NumberTicker({
  value,
  duration = 0.9,
  className = '',
  prefix = '',
  suffix = '',
  decimals = 0,
}: Props) {
  const ref = useRef<HTMLSpanElement>(null)
  const prev = useRef(value)
  const reduce = useReducedMotion()

  const format = (v: number) =>
    `${prefix}${v.toLocaleString('zh-CN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}${suffix}`

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (reduce) {
      el.textContent = format(value)
      prev.current = value
      return
    }
    const controls = animate(prev.current, value, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        el.textContent = format(v)
      },
    })
    prev.current = value
    return () => controls.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration, prefix, suffix, decimals, reduce])

  return (
    <span ref={ref} className={className}>
      {format(value)}
    </span>
  )
}
