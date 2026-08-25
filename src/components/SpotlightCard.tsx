import { useRef, useState } from 'react'
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion'

interface Props {
  children: React.ReactNode
  className?: string
  tilt?: boolean
  spotColor?: string
}

/** 光标跟随的聚光卡片（Linear / Vercel 风格），可选 3D 倾斜。 */
export default function SpotlightCard({
  children,
  className = '',
  tilt = false,
  spotColor = 'rgba(0, 0, 0, 0.06)',
}: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [spot, setSpot] = useState({ x: 0, y: 0, opacity: 0 })

  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const rotateX = useSpring(useTransform(my, [-0.5, 0.5], [6, -6]), { stiffness: 200, damping: 20 })
  const rotateY = useSpring(useTransform(mx, [-0.5, 0.5], [-6, 6]), { stiffness: 200, damping: 20 })

  function onMouseMove(e: React.MouseEvent) {
    const rect = ref.current?.getBoundingClientRect()
    if (!rect) return
    setSpot({ x: e.clientX - rect.left, y: e.clientY - rect.top, opacity: 1 })
    const rx = (e.clientX - rect.left) / rect.width - 0.5
    const ry = (e.clientY - rect.top) / rect.height - 0.5
    mx.set(rx)
    my.set(ry)
  }

  function onMouseLeave() {
    setSpot((s) => ({ ...s, opacity: 0 }))
    mx.set(0)
    my.set(0)
  }

  return (
    <motion.div
      ref={ref}
      onMouseMove={onMouseMove}
      onMouseLeave={onMouseLeave}
      style={tilt ? { rotateX, rotateY, transformPerspective: 1000 } : undefined}
      className={`group relative overflow-hidden ${className}`}
    >
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: spot.opacity,
          background: `radial-gradient(560px circle at ${spot.x}px ${spot.y}px, ${spotColor}, transparent 42%)`,
        }}
      />
      {children}
    </motion.div>
  )
}
