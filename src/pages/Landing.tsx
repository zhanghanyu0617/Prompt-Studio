import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Sparkles,
  MessageSquare,
  Image as ImageIcon,
  Clapperboard,
  ArrowRight,
  Zap,
  Shield,
  Gift,
  Star,
} from 'lucide-react'
import Aurora from '../components/Aurora'
import Reveal from '../components/Reveal'
import SpotlightCard from '../components/SpotlightCard'
import MagneticButton from '../components/MagneticButton'
import { ChatArt, ImageArt, VideoArt } from '../components/CapabilityArt'

const FEATURES = [
  {
    icon: MessageSquare,
    title: '文本对话',
    desc: '与 AI 自由畅聊，获取灵感、答疑解惑、内容创作，随时响应你的每一次提问。',
    art: <ChatArt />,
    points: ['多轮上下文', '长文写作', '代码与翻译'],
  },
  {
    icon: ImageIcon,
    title: '图片生成',
    desc: '一句话生成高质量图片，多种分辨率、宽高比与风格预设，满足你的创意想象。',
    art: <ImageArt />,
    points: ['1K / 2K / 4K', '多档宽高比', '提示词自动翻译'],
  },
  {
    icon: Clapperboard,
    title: '视频生成',
    desc: '输入描述自动生成动态视频，支持多档分辨率与时长控制，让创意动起来。',
    art: <VideoArt />,
    points: ['4–12 秒时长', '720P / 1080P', '文生视频'],
  },
]

const PERKS = [
  { icon: Gift, title: '注册即送', desc: '文本 10 次 · 图片 3 张 · 视频 10 秒' },
  { icon: Zap, title: '极速生成', desc: '基于 Agnes 2.5 对话模型' },
  { icon: Shield, title: '安全可靠', desc: '邀请码注册，数据隔离' },
]

/** 两行标题：第二行用渐变强调，避免「视频」二字孤字换行 */
const TITLE_LINES = ['用一句话，', '创造文字、图片与视频']

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.02, delayChildren: 0.15 } },
}
const char = {
  hidden: { opacity: 0, y: 22, filter: 'blur(8px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] as const } },
}
const item = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] as const } },
}

export default function Landing() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-white text-gray-900">
      {/* 顶部导航 */}
      <header className="sticky top-0 z-40 border-b border-black/[0.06] bg-white/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-6">
          <Link to="/" className="group flex shrink-0 items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-black transition group-hover:scale-105">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <span className="whitespace-nowrap text-base font-bold tracking-tight">Prompt Studio</span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              to="/login"
              className="whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium text-gray-600 transition hover:bg-gray-100 hover:text-gray-900 sm:px-4"
            >
              登录
            </Link>
            <MagneticButton>
              <Link to="/register" className="btn-primary shine whitespace-nowrap px-4 py-2 sm:px-5">
                免费注册
                <ArrowRight className="h-4 w-4" />
              </Link>
            </MagneticButton>
          </div>
        </div>
      </header>

      {/* Hero 区 —— 标题降一级，给预览窗留出空间 */}
      <section className="relative">
        <Aurora />
        <div className="grid-bg absolute inset-0" />
        <div className="noise" />
        <div className="relative mx-auto max-w-6xl px-6 pb-16 pt-16 text-center sm:pt-24">
          <motion.div variants={container} initial="hidden" animate="show" className="mx-auto max-w-4xl">
            <motion.div variants={item} className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/80 px-4 py-1.5 text-xs font-medium text-gray-600 shadow-sm backdrop-blur">
                <Sparkles className="h-3.5 w-3.5 text-gray-900" />
                AI 驱动的一站式创作平台
              </span>
            </motion.div>

            <motion.h1
              initial="hidden"
              animate="show"
              variants={container}
              className="mx-auto mt-7 max-w-[17em] text-4xl font-extrabold leading-[1.12] tracking-tight text-gray-950 sm:text-5xl lg:text-6xl"
            >
              {TITLE_LINES.map((line, li) => (
                <span key={li} className="block whitespace-nowrap">
                  {line.split('').map((ch, i) => (
                    <motion.span key={i} variants={char} className="inline-block">
                      {ch}
                    </motion.span>
                  ))}
                </span>
              ))}
            </motion.h1>

            <motion.p variants={item} className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-gray-500">
              Prompt Studio 将强大的 AI 生成能力装进简洁优雅的界面，输入你的想法，剩下的交给 AI。
            </motion.p>

            <motion.div variants={item} className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <MagneticButton>
                <Link to="/register" className="btn-primary shine group px-8 py-3.5 text-base">
                  开始使用
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </Link>
              </MagneticButton>
              <Link
                to="/login"
                className="glass rounded-2xl px-8 py-3.5 text-base font-semibold text-gray-800 transition hover:bg-white hover:shadow-md"
              >
                已有账号，登录
              </Link>
            </motion.div>
          </motion.div>

          {/* 产品预览窗口 —— 上提间距，让首屏能看到窗口主体 */}
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.9, delay: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="relative mx-auto mt-14 max-w-4xl"
          >
            <div className="absolute -inset-4 rounded-[32px] bg-gradient-to-b from-black/[0.06] to-transparent blur-2xl" />
            <div className="card relative overflow-hidden p-3">
              <div className="flex items-center gap-1.5 px-2 pb-3 pt-1">
                <span className="h-2.5 w-2.5 rounded-full bg-gray-300" />
                <span className="h-2.5 w-2.5 rounded-full bg-gray-300" />
                <span className="h-2.5 w-2.5 rounded-full bg-gray-300" />
                <div className="ml-3 flex-1 rounded-lg bg-gray-100/80 px-3 py-1.5 text-left text-xs text-gray-400">
                  描述你想创作的画面…
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  { node: <ChatArt />, label: '文本对话' },
                  { node: <ImageArt />, label: '图片生成' },
                  { node: <VideoArt />, label: '视频生成' },
                ].map((c) => (
                  <div key={c.label} className="overflow-hidden rounded-2xl bg-gray-50/70 ring-1 ring-black/[0.05]">
                    <div className="h-[184px] overflow-hidden">{c.node}</div>
                    <div className="border-t border-black/[0.05] bg-white/70 px-3 py-2 text-left text-[11px] font-medium text-gray-500">
                      {c.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>

          {/* 特色标签 —— 改成等宽三列，不再挤成一行 */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.85 }}
            className="mx-auto mt-12 grid max-w-3xl gap-3 sm:grid-cols-3"
          >
            {PERKS.map((p) => (
              <div
                key={p.title}
                className="flex items-start gap-3 rounded-2xl border border-black/[0.06] bg-white/70 px-4 py-3.5 text-left backdrop-blur transition hover:border-black/[0.12] hover:bg-white hover:shadow-sm"
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gray-100 ring-1 ring-black/[0.04]">
                  <p.icon className="h-3.5 w-3.5 text-gray-900" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-gray-900">{p.title}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-gray-500">{p.desc}</span>
                </span>
              </div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* 功能展示 */}
      <section className="relative mx-auto max-w-6xl px-6 py-24">
        <Reveal className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700">
            <Star className="h-3.5 w-3.5" />
            核心能力
          </span>
          <h2 className="mt-4 text-3xl font-bold tracking-tight text-gray-950 sm:text-4xl">
            三大创作能力，一站搞定
          </h2>
          <p className="mt-3 text-base text-gray-500">从文字到画面，从静态到动态，让创意流畅落地</p>
        </Reveal>
        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={i * 0.12} className="h-full">
              <SpotlightCard className="card card-hover flex h-full flex-col">
                <div className="h-[196px] shrink-0 overflow-hidden border-b border-black/[0.05]">{f.art}</div>
                <div className="flex flex-1 flex-col p-6">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-black shadow-sm transition group-hover:scale-110">
                      <f.icon className="h-5 w-5 text-white" />
                    </div>
                    <h3 className="text-lg font-bold">{f.title}</h3>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-gray-500">{f.desc}</p>
                  <ul className="mt-4 space-y-2 border-t border-black/[0.05] pt-4">
                    {f.points.map((pt) => (
                      <li key={pt} className="flex items-center gap-2 text-xs text-gray-600">
                        <span className="h-1 w-1 shrink-0 rounded-full bg-gray-900" />
                        {pt}
                      </li>
                    ))}
                  </ul>
                </div>
              </SpotlightCard>
            </Reveal>
          ))}
        </div>
      </section>

      {/* 底部 CTA */}
      <section className="relative mx-auto max-w-6xl px-6 pb-24">
        <Reveal>
          <div className="relative overflow-hidden rounded-[32px] bg-gray-950 px-8 py-16 text-center text-white shadow-2xl shadow-black/20">
            <div className="aurora-dot left-[-5%] top-[-30%] h-72 w-72 bg-white/[0.08]" />
            <div className="aurora-dot bottom-[-40%] right-[-5%] h-72 w-72 bg-white/[0.06]" />
            <div className="noise opacity-[0.06]" />
            <div className="relative">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">准备好开始创作了吗？</h2>
              <p className="mt-3 text-sm text-gray-400">注册即送免费额度，无需信用卡，立即体验。</p>
              <MagneticButton className="mt-9 inline-flex">
                <Link
                  to="/register"
                  className="group inline-flex items-center gap-2 rounded-2xl bg-white px-8 py-3.5 text-sm font-bold text-gray-900 shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl"
                >
                  免费注册
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </Link>
              </MagneticButton>
            </div>
          </div>
        </Reveal>
      </section>

      {/* 底部 */}
      <footer className="relative border-t border-black/[0.06] py-10 text-center text-xs text-gray-400">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-2 px-6">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-black">
              <Sparkles className="h-3 w-3 text-white" />
            </div>
            <span className="font-semibold text-gray-600">Prompt Studio</span>
          </div>
          <span>AI 工作站 · 文字 / 图片 / 视频生成</span>
        </div>
      </footer>
    </div>
  )
}
