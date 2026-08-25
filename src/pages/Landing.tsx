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
  Wand2,
  Star,
  ArrowUpRight,
} from 'lucide-react'
import Aurora from '../components/Aurora'
import Reveal from '../components/Reveal'
import SpotlightCard from '../components/SpotlightCard'
import MagneticButton from '../components/MagneticButton'

const IMG = {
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
  { icon: Zap, title: '极速生成', desc: '基于 Agnes 2.5 对话模型，快速出图出片' },
  { icon: Shield, title: '安全可靠', desc: '邀请码注册，数据隔离，安心创作' },
]

const TITLE = '用一句话，创造文字、图片与视频'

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
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Link to="/" className="group flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-black transition group-hover:scale-105">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <span className="text-base font-bold tracking-tight">Prompt Studio</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="rounded-xl px-4 py-2 text-sm font-medium text-gray-600 transition hover:bg-gray-100 hover:text-gray-900"
            >
              登录
            </Link>
            <MagneticButton>
              <Link to="/register" className="btn-primary shine px-5 py-2">
                免费注册
                <ArrowRight className="h-4 w-4" />
              </Link>
            </MagneticButton>
          </div>
        </div>
      </header>

      {/* Hero 区 */}
      <section className="relative">
        <Aurora />
        <div className="grid-bg absolute inset-0" />
        <div className="noise" />
        <div className="relative mx-auto max-w-6xl px-6 pb-20 pt-20 text-center sm:pt-28">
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
              className="mt-8 text-5xl font-extrabold leading-[1.08] tracking-tight text-gray-950 sm:text-7xl"
            >
              {TITLE.split('').map((ch, i) => (
                <motion.span key={i} variants={char} className="inline-block">
                  {ch === ' ' ? '\u00A0' : ch}
                </motion.span>
              ))}
            </motion.h1>

            <motion.p variants={item} className="mx-auto mt-7 max-w-xl text-base text-gray-500 sm:text-lg">
              Prompt Studio 将强大的 AI 生成能力装进简洁优雅的界面，输入你的想法，剩下的交给 AI。
            </motion.p>

            <motion.div variants={item} className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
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

            <motion.div variants={item} className="mt-12 flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
              {PERKS.map((p) => (
                <span key={p.title} className="flex items-center gap-2 text-sm text-gray-500">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gray-100 shadow-sm ring-1 ring-black/[0.04]">
                    <p.icon className="h-3.5 w-3.5 text-gray-900" />
                  </span>
                  <span className="font-medium text-gray-800">{p.title}</span>
                  <span className="text-gray-400">{p.desc}</span>
                </span>
              ))}
            </motion.div>
          </motion.div>

          {/* 产品预览窗口 */}
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.9, delay: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="relative mx-auto mt-16 max-w-3xl"
          >
            <div className="absolute -inset-4 rounded-[32px] bg-gradient-to-b from-black/[0.06] to-transparent blur-2xl" />
            <div className="card relative overflow-hidden p-2">
              <div className="flex items-center gap-1.5 px-3 py-2">
                <span className="h-3 w-3 rounded-full bg-gray-300" />
                <span className="h-3 w-3 rounded-full bg-gray-300" />
                <span className="h-3 w-3 rounded-full bg-gray-300" />
                <div className="ml-3 flex-1 rounded-lg bg-gray-100/80 px-3 py-1.5 text-left text-xs text-gray-400">
                  描述你想创作的画面…
                </div>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-black">
                  <Wand2 className="h-4 w-4 text-white" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 p-2">
                {[IMG.text, IMG.image, IMG.video].map((src, i) => (
                  <div key={i} className="group relative aspect-square overflow-hidden rounded-2xl">
                    <img
                      src={src}
                      alt="作品示例"
                      className="h-full w-full object-cover transition duration-700 group-hover:scale-110"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-0 transition group-hover:opacity-100" />
                  </div>
                ))}
              </div>
            </div>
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
            <Reveal key={f.title} delay={i * 0.12}>
              <SpotlightCard className="card card-hover overflow-hidden">
                <div className="relative aspect-[4/3] overflow-hidden bg-gray-50">
                  <img
                    src={f.img}
                    alt={f.title}
                    className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent" />
                </div>
                <div className="p-6">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-black shadow-sm transition group-hover:scale-110">
                      <f.icon className="h-5 w-5 text-white" />
                    </div>
                    <h3 className="text-lg font-bold">{f.title}</h3>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-gray-500">{f.desc}</p>
                  <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-gray-900 opacity-0 transition group-hover:opacity-100">
                    了解更多 <ArrowUpRight className="h-4 w-4" />
                  </span>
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
