/**
 * CapabilityArt —— 三大能力的「产品界面示意」
 *
 * 为什么不用图库照片：找来的都是机器人 / 代码屏幕 / 矩阵绿字这类隐喻图，
 * 既说明不了「AI 能生成什么」，又和纯黑白灰的页面打架，看着就像凑数。
 * 这里改成用 CSS 画真实界面片段 —— 聊天气泡、图片网格、视频时间轴，
 * 配色严格取自页面本身的灰阶，所以一定协调，而且秒开、永不失效。
 *
 * 三种示意的视觉语言刻意拉开，保证一眼能分辨：
 *   文本 = 液态玻璃气泡 · 图片 = 实心色块网格 · 视频 = 深邃暗场 + 时间轴
 */

/** 高光玻璃拟态的基础样式：上缘亮线 + 内阴影，做出「一块玻璃」的厚度 */
const GLASS =
  'bg-white/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06),0_8px_20px_-10px_rgba(15,23,42,0.18)] backdrop-blur-md ring-1 ring-black/[0.05]'

/** 文本对话：一问一答的气泡，带打字光标 */
export function ChatArt() {
  return (
    <div className="relative flex h-full w-full flex-col justify-center gap-3 px-4">
      {/* 氛围底色，和另两张卡片区分开 */}
      <div className="absolute inset-0 bg-gradient-to-br from-white via-gray-50/80 to-gray-100/70" />
      <div className="relative flex justify-end">
        <div className="max-w-[82%] rounded-2xl rounded-br-md bg-gray-900 px-3.5 py-2.5 text-[11px] leading-relaxed text-white shadow-[0_6px_16px_-8px_rgba(15,23,42,0.55)]">
          帮我把这段话写得更简洁
        </div>
      </div>
      <div className="relative flex justify-start">
        <div className={`max-w-[88%] rounded-2xl rounded-bl-md px-3.5 py-2.5 text-[11px] leading-relaxed text-gray-600 ${GLASS}`}>
          好的，精简后如下：
          <span className="mt-1.5 block font-medium text-gray-900">用一句话，创造文字、图片与视频。</span>
        </div>
      </div>
      <div className="relative flex items-center gap-1.5 pl-1">
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400 [animation-delay:0ms]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400 [animation-delay:150ms]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400 [animation-delay:300ms]" />
      </div>
    </div>
  )
}

/** 图片生成：2×2 实心色块网格，代表出图结果 —— 整体比其它两张更「实」 */
export function ImageArt() {
  const tiles = [
    'from-gray-900 via-gray-800 to-gray-700',
    'from-gray-300 via-gray-200 to-gray-100',
    'from-gray-900 via-gray-700 to-gray-600',
    'from-gray-300 via-gray-400 to-gray-500',
  ]
  return (
    <div className="relative grid h-full w-full grid-cols-2 gap-2.5 bg-gray-100/70 p-3.5">
      {tiles.map((t, i) => (
        <div
          key={i}
          className={`relative overflow-hidden rounded-xl bg-gradient-to-br ${t} shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] ring-1 ring-black/[0.08]`}
        >
          {/* 一道斜向高光，制造「刚生成完」的质感 */}
          <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/25 to-transparent" />
        </div>
      ))}
    </div>
  )
}

/** 视频生成：暗场预览 + 播放键 + 逐帧缩略条 + 进度轨 —— 整体最暗 */
export function VideoArt() {
  return (
    <div className="flex h-full w-full flex-col justify-center gap-3 bg-gradient-to-b from-gray-50 to-gray-100/80 px-5">
      {/* 预览画面 */}
      <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-gradient-to-br from-gray-950 via-gray-900 to-gray-700 shadow-[0_12px_28px_-14px_rgba(15,23,42,0.6)] ring-1 ring-black/10">
        {/* 光晕 */}
        <div className="absolute -left-6 -top-8 h-24 w-24 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/95 shadow-lg backdrop-blur">
            <svg viewBox="0 0 24 24" className="ml-0.5 h-3.5 w-3.5 fill-gray-900">
              <path d="M8 5v14l11-7z" />
            </svg>
          </div>
        </div>
      </div>
      {/* 逐帧缩略条 */}
      <div className="flex gap-1">
        {Array.from({ length: 12 }).map((_, i) => (
          <div
            key={i}
            className="h-4 flex-1 rounded-[3px]"
            style={{ backgroundColor: `rgba(15,23,42,${0.12 + (i % 4) * 0.09})` }}
          />
        ))}
      </div>
      {/* 进度轨 */}
      <div className="relative h-1 w-full rounded-full bg-gray-300/70">
        <div className="absolute left-0 top-0 h-full w-1/3 rounded-full bg-gray-900" />
        <div className="absolute left-1/3 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-900 shadow-sm ring-2 ring-white" />
      </div>
    </div>
  )
}
