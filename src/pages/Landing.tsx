import { Link } from 'react-router-dom'
import { Sparkles, MessageSquare, Image as ImageIcon, Clapperboard, ArrowRight, Zap, Shield, Gift } from 'lucide-react'

const IMG = {
  hero: 'https://images.unsplash.com/photo-1677442136019-21780ecad995?w=1600&q=80',
  text: 'https://images.unsplash.com/photo-1531482615713-2afd69097998?w=800&q=80',
  image: 'https://images.unsplash.com/photo-1547891654-e66ed7ebb968?w=800&q=80',
  video: 'https://images.unsplash.com/photo-1492619375914-88005aa9e8fb?w=800&q=80',
}

const FEATURES = [
  {
    icon: MessageSquare,
    title: '文本对话',
    desc: '与 AI 自由畅聊，获取灵感、答疑解惑、内容创作，随时响应你的每一次提问。',
    img: IMG.text,
  },
  {
    icon: ImageIcon,
    title: '图片生成',
    desc: '一句话生成高质量图片，多种分辨率、宽高比与风格预设，满足你的创意想象。',
    img: IMG.image,
  },
  {
    icon: Clapperboard,
    title: '视频生成',
    desc: '输入描述自动生成动态视频，支持多档分辨率与时长控制，让创意动起来。',
    img: IMG.video,
  },
]

const PERKS = [
  { icon: Gift, title: '注册即送', desc: '文本 10 次 · 图片 3 张 · 视频 10 秒' },
  { icon: Zap, title: '极速生成', desc: '基于 Agnes 先进模型，快速出图出片' },
  { icon: Shield, title: '安全可靠', desc: '邀请码注册，数据隔离，安心创作' },
]

export default function Landing() {
  return (
    <div className="min-h-screen bg-white text-gray-900">
      {/* 顶部导航 */}
      <header className="sticky top-0 z-40 border-b border-gray-100 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gray-900">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <span className="text-base font-semibold tracking-tight">Prompt Studio</span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="rounded-xl px-4 py-2 text-sm font-medium text-gray-600 transition hover:bg-gray-100"
            >
              登录
            </Link>
            <Link
              to="/register"
              className="rounded-xl bg-gray-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-gray-700"
            >
              免费注册
            </Link>
          </div>
        </div>
      </header>

      {/* Hero 区 */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0">
          <img src={IMG.hero} alt="AI 工作站" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-b from-white/70 via-white/85 to-white" />
        </div>
        <div className="relative mx-auto max-w-6xl px-6 py-28 text-center sm:py-36">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white/70 px-3 py-1 text-xs font-medium text-gray-600 backdrop-blur">
            <Sparkles className="h-3.5 w-3.5" />
            AI 驱动的一站式创作平台
          </span>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-bold leading-tight tracking-tight sm:text-6xl">
            用一句话，创造
            <br />
            文字、图片与视频
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-base text-gray-600 sm:text-lg">
            Prompt Studio 将强大的 AI 生成能力装进简洁的界面，输入你的想法，剩下的交给 AI。
          </p>
          <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              to="/register"
              className="group flex items-center gap-2 rounded-2xl bg-gray-900 px-7 py-3.5 text-sm font-semibold text-white transition hover:bg-gray-700"
            >
              开始使用
              <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
            </Link>
            <Link
              to="/login"
              className="rounded-2xl border border-gray-200 bg-white px-7 py-3.5 text-sm font-semibold text-gray-900 transition hover:bg-gray-50"
            >
              已有账号，登录
            </Link>
          </div>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-5 text-xs text-gray-500">
            {PERKS.map((p) => (
              <span key={p.title} className="flex items-center gap-1.5">
                <p.icon className="h-4 w-4" />
                {p.title} · {p.desc}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 功能展示 */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="text-center">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">三大创作能力</h2>
          <p className="mt-3 text-sm text-gray-500">从文字到画面，从静态到动态，一站式完成</p>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="group overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm transition hover:shadow-lg"
            >
              <div className="relative aspect-[4/3] overflow-hidden">
                <img
                  src={f.img}
                  alt={f.title}
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent" />
              </div>
              <div className="p-6">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gray-100">
                    <f.icon className="h-4.5 w-4.5 text-gray-900" />
                  </div>
                  <h3 className="text-lg font-semibold">{f.title}</h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-gray-500">{f.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 底部 CTA */}
      <section className="mx-auto max-w-6xl px-6 pb-24">
        <div className="rounded-3xl bg-gray-900 px-8 py-14 text-center text-white">
          <h2 className="text-2xl font-bold sm:text-3xl">准备好开始创作了吗？</h2>
          <p className="mt-3 text-sm text-gray-400">注册即送免费额度，无需信用卡，立即体验。</p>
          <Link
            to="/register"
            className="mt-8 inline-flex items-center gap-2 rounded-2xl bg-white px-7 py-3.5 text-sm font-semibold text-gray-900 transition hover:bg-gray-100"
          >
            免费注册
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* 底部 */}
      <footer className="border-t border-gray-100 py-8 text-center text-xs text-gray-400">
        Prompt Studio · AI 工作站 · 文字 / 图片 / 视频生成
      </footer>
    </div>
  )
}
