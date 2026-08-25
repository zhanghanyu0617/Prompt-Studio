interface Props {
  className?: string
}

/** 中性灰白柔光背景，营造细腻的灰度层次与景深。 */
export default function Aurora({ className = '' }: Props) {
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden>
      <div className="aurora-dot left-[-6%] top-[-12%] h-[420px] w-[420px] animate-aurora bg-black/[0.05]" />
      <div className="aurora-dot right-[-8%] top-[6%] h-[380px] w-[380px] animate-aurora bg-gray-300/50 [animation-delay:-4s]" />
      <div className="aurora-dot bottom-[-20%] left-[28%] h-[460px] w-[460px] animate-aurora bg-gray-200/60 [animation-delay:-8s]" />
      <div className="aurora-dot bottom-[10%] right-[24%] h-[260px] w-[260px] animate-aurora bg-gray-100 [animation-delay:-11s]" />
    </div>
  )
}
