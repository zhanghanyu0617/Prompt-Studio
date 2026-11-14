interface Props {
  className?: string
  /** 圆角，默认与 surface 一致 */
  rounded?: string
}

/** 骨架屏（shimmer 版本），用于路由切换与首屏数据加载。 */
export default function Skeleton({ className = '', rounded = 'rounded-xl' }: Props) {
  return (
    <div
      aria-hidden
      className={`relative overflow-hidden bg-zinc-100/80 ${rounded} ${className}`}
    >
      <div className="skeleton-sheen absolute inset-0" />
    </div>
  )
}
