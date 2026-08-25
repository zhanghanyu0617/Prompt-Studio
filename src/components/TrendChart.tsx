import { useState } from 'react'
import { motion } from 'framer-motion'

interface Point {
  label: string
  registrations: number
  revenue: number
}

/** 黑白灰极简趋势面积图：注册数（面积）+ 付费金额（虚线），带 hover 提示。 */
export default function TrendChart({ data }: { data: Point[] }) {
  const [hover, setHover] = useState<number | null>(null)

  const w = 640
  const h = 220
  const padX = 14
  const padTop = 18
  const padBottom = 30

  const n = Math.max(1, data.length - 1)
  const maxReg = Math.max(1, ...data.map((d) => d.registrations))
  const maxRev = Math.max(1, ...data.map((d) => d.revenue))

  const x = (i: number) => padX + (i / n) * (w - padX * 2)
  const yReg = (v: number) => h - padBottom - (v / maxReg) * (h - padTop - padBottom)
  const yRev = (v: number) => h - padBottom - (v / maxRev) * (h - padTop - padBottom)

  const regPts = data.map((d, i) => ({ x: x(i), y: yReg(d.registrations) }))
  const revPts = data.map((d, i) => ({ x: x(i), y: yRev(d.revenue) }))

  const line = (pts: { x: number; y: number }[]) => pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const area = `${line(regPts)} L${regPts[regPts.length - 1].x.toFixed(1)},${h - padBottom} L${regPts[0].x.toFixed(1)},${h - padBottom} Z`

  const gridLines = [0.25, 0.5, 0.75, 1]

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="trendArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0a0a0a" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#0a0a0a" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* 横向网格 */}
        {gridLines.map((g) => (
          <line
            key={g}
            x1={padX}
            x2={w - padX}
            y1={padTop + (h - padTop - padBottom) * g}
            y2={padTop + (h - padTop - padBottom) * g}
            stroke="rgba(0,0,0,0.05)"
            strokeDasharray="3 5"
          />
        ))}

        {/* 注册面积 */}
        <motion.path
          d={area}
          fill="url(#trendArea)"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1, delay: 0.3 }}
        />
        {/* 注册折线 */}
        <motion.path
          d={line(regPts)}
          fill="none"
          stroke="#0a0a0a"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.1, ease: 'easeInOut' }}
        />
        {/* 付费虚线 */}
        <motion.path
          d={line(revPts)}
          fill="none"
          stroke="#a1a1aa"
          strokeWidth="1.5"
          strokeDasharray="4 5"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.1, delay: 0.2, ease: 'easeInOut' }}
        />

        {/* 数据点 */}
        {regPts.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={hover === i ? 4 : 2.5}
            fill="#fff"
            stroke="#0a0a0a"
            strokeWidth="2"
            className="cursor-pointer transition-all"
            onMouseEnter={() => setHover(i)}
          />
        ))}

        {/* 透明 hover 捕获条 */}
        {data.map((_, i) => (
          <rect
            key={i}
            x={i === 0 ? 0 : x(i) - (w - padX * 2) / n / 2}
            y={0}
            width={i === 0 ? x(0) + (w - padX * 2) / n / 2 : (w - padX * 2) / n}
            height={h}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
          />
        ))}

        {/* hover 竖线 */}
        {hover !== null && (
          <line
            x1={x(hover)}
            x2={x(hover)}
            y1={padTop}
            y2={h - padBottom}
            stroke="rgba(0,0,0,0.25)"
            strokeWidth="1"
          />
        )}
      </svg>

      {/* x 轴标签 */}
      <div className="mt-1 flex justify-between px-1 text-[10px] text-gray-400">
        {data.map((d, i) => (
          <span key={i} className={i % 2 === 0 ? '' : 'hidden sm:inline'}>
            {d.label}
          </span>
        ))}
      </div>

      {/* hover tooltip */}
      {hover !== null && data[hover] && (
        <div className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 rounded-xl border border-gray-200 bg-white/95 px-3 py-2 text-center shadow-lg backdrop-blur">
          <div className="text-[11px] font-semibold text-gray-900">{data[hover].label}</div>
          <div className="mt-0.5 text-[11px] text-gray-500">
            注册 {data[hover].registrations} · 付费 ¥{data[hover].revenue}
          </div>
        </div>
      )}
    </div>
  )
}
