import type { CSSProperties } from 'react'
import { Toaster } from 'sonner'
import { Check, X } from 'lucide-react'

/**
 * 全局轻提示（Sonner）。
 *
 * 尺寸刻意跟表单对齐，避免浮层和页面里的方块「两套圆角」：
 *   - 圆角 20px：卡片是 24、输入框是 16，浮层取中间值。90px 高的小条用 24 会变成药丸，
 *     16 又和卡片差得明显，20 是既不显药丸、又能和卡片同族的那个点
 *   - 宽度 336px，比 384 宽的卡片内缩 24，手机上也比卡片略窄，不会压住卡片边缘
 *   - 图标 22px，正好压住 13.5px 标题的首行，不会比文字还小
 * Sonner 自带的 [data-icon] 是 16px，这里用 classNames 强制放大。
 */
export default function AppToaster() {
  return (
    <Toaster
      position="top-center"
      offset={16}
      mobileOffset={12}
      theme="light"
      /* 与注册卡（max-w-sm = 384）内缩 24，浮层不压住卡片边缘；
         Sonner 2.0 没有 width prop，只能覆盖它的 CSS 变量 */
      style={{ '--width': '336px' } as CSSProperties}
      icons={{
        success: (
          <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-emerald-500 shadow-[0_2px_6px_-2px_rgba(16,185,129,0.55)]">
            <Check className="h-[13px] w-[13px] text-white" strokeWidth={3.5} />
          </span>
        ),
        error: (
          <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-red-500 shadow-[0_2px_6px_-2px_rgba(239,68,68,0.5)]">
            <X className="h-[13px] w-[13px] text-white" strokeWidth={3.5} />
          </span>
        ),
      }}
      toastOptions={{
        duration: 5000,
        style: {
          borderRadius: '20px',
          border: '1px solid rgba(9, 9, 11, 0.07)',
          boxShadow: '0 1px 2px rgba(9, 9, 11, 0.04), 0 18px 40px -22px rgba(9, 9, 11, 0.35)',
          padding: '14px 18px',
          gap: '11px',
          fontSize: '13px',
          fontFamily: 'inherit',
          alignItems: 'flex-start',
        },
        classNames: {
          /* 22px 图标与 18px 标题行高对齐，往上提 2px，不然会显得压在描述上 */
          icon: '!h-[22px] !w-[22px] shrink-0 !mt-[-2px]',
          title: '!text-[13.5px] !font-semibold !leading-[1.35] !text-zinc-900',
          description: '!mt-1 !text-[12.5px] !leading-[1.45] !text-zinc-500',
        },
      }}
    />
  )
}
