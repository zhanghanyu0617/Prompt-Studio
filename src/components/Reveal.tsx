import { motion } from 'framer-motion'

interface Props {
  children: React.ReactNode
  delay?: number
  y?: number
  className?: string
  once?: boolean
}

/** 滚动进入视口时淡入上移的通用动画包装器。 */
export default function Reveal({ children, delay = 0, y = 20, className = '', once = true }: Props) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once, margin: '-60px' }}
      transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  )
}
