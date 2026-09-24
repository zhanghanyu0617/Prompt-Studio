import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Sparkles, ArrowLeft, Mail, Lock, LogIn } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { isCurrentUserAdmin } from '../lib/api'
import Aurora from '../components/Aurora'

const SIDE_IMG = 'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?w=1200&q=80'

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const prefill = (location.state as { email?: string; registered?: boolean } | null) ?? {}
  const [email, setEmail] = useState(prefill.email ?? '')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(prefill.registered ? '注册成功，请登录' : '')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setNotice('')
    if (!email.trim() || !password) {
      setError('请输入邮箱和密码')
      return
    }
    setLoading(true)
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    if (error) {
      setLoading(false)
      setError(error.message.toLowerCase().includes('invalid') ? '邮箱或密码错误' : error.message)
      return
    }

    // 按身份分流：管理员直接进后台，普通用户进工作站。
    // 不这样做的话两边都落在 /app，Layout 再重定向一次，看起来像卡住。
    const admin = await isCurrentUserAdmin()
    setLoading(false)
    navigate(admin ? '/admin' : '/app', { replace: true })
  }

  return (
    <div className="relative flex min-h-screen overflow-hidden bg-[#fbfbfe]">
      {/* 左侧图片区 */}
      <div className="relative hidden w-1/2 lg:block">
        <img src={SIDE_IMG} alt="AI 创作" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-br from-black/30 to-black/10 mix-blend-overlay" />
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="absolute bottom-12 left-12 right-12 text-white"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 backdrop-blur">
              <Sparkles className="h-5 w-5" />
            </div>
            <span className="text-xl font-bold">Prompt Studio</span>
          </div>
          <p className="mt-4 max-w-sm text-lg leading-relaxed text-white/85">
            用一句话，创造文字、图片与视频。让 AI 成为你的创作伙伴。
          </p>
        </motion.div>
      </div>

      {/* 右侧表单区 */}
      <div className="relative flex flex-1 items-center justify-center px-6">
        <Aurora className="opacity-60" />
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          className="relative w-full max-w-sm"
        >
          <Link
            to="/"
            className="mb-8 inline-flex items-center gap-1.5 text-sm text-gray-400 transition hover:text-gray-900"
          >
            <ArrowLeft className="h-4 w-4" />
            返回首页
          </Link>

          <div className="card p-8">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-gray-900 to-gray-700 shadow-lg shadow-black/20">
                <Sparkles className="h-5 w-5 text-white" />
              </div>
              <div>
                <div className="text-lg font-bold text-gray-900">Prompt Studio</div>
                <div className="text-[11px] text-gray-400">AI 工作站</div>
              </div>
            </div>

            <h1 className="mt-7 text-2xl font-bold text-gray-900">欢迎回来</h1>
            <p className="mt-1.5 text-sm text-gray-400">登录后继续你的创作</p>

            <form onSubmit={handleSubmit} className="mt-7 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-500">邮箱</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="input pl-10"
                    autoComplete="email"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-500">密码</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="请输入密码"
                    className="input pl-10"
                    autoComplete="current-password"
                  />
                </div>
              </div>

              {notice && !error && (
                <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-600">
                  {notice}
                </p>
              )}
              {error && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
                  {error}
                </p>
              )}

              <button type="submit" disabled={loading} className="btn-primary shine w-full py-3">
                <LogIn className="h-4 w-4" />
                {loading ? '登录中…' : '登录'}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-gray-400">
              还没有账号？{' '}
              <Link to="/register" className="font-medium text-gray-900 underline-offset-2 hover:underline">
                免费注册
              </Link>
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  )
}
