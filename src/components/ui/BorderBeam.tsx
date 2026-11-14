interface Props {
  /** 流光颜色，默认接近黑的中性色，贴合整站的灰度体系 */
  className?: string
}

/**
 * 卡片描边流光（Magic UI BorderBeam 的 CSS 实现）。
 *
 * 父元素需要 relative + overflow-hidden + 圆角。用 conic-gradient 旋转，
 * 只在合成层里跑，不触发 layout / paint 重算。系统开启「减少动态」时自动隐藏。
 */
export default function BorderBeam({ className = '' }: Props) {
  return <span aria-hidden className={`beam-ring ${className}`} />
}
