interface Props {
  children: React.ReactNode
  className?: string
  /** 一轮扫光时长（秒） */
  speed?: number
}

/**
 * 金属扫光文字（Magic UI ShinyText 的精简版）。
 * 只动 background-position，不产生额外图层，长文本也不掉帧。
 */
export default function ShinyText({ children, className = '', speed = 6 }: Props) {
  return (
    <span
      className={`shiny-text ${className}`}
      style={{ ['--shiny-speed' as string]: `${speed}s` }}
    >
      {children}
    </span>
  )
}
