import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Sparkles, ArrowLeft } from 'lucide-react'
import { supabase } from '../lib/supabase'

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
    setLoading(false)
    if (error) {
      setError(error.message.toLowerCase().includes('invalid') ? '邮箱或密码错误' : error.message)
      return
    }
    navigate('/app')
  }

  return (
    <div className="flex min-h-screen">
      {/* 左侧图片区 */}
      <div className="relative hidden w-1/2 lg:block">
        <img src={SIDE_IMG} alt="AI 创作" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5" />
            <span className="text-lg font-semibold">Prompt Studio</span>
          </div>
          <p className="mt-3 text-sm text-white/80">用一句话，创造文字、图片与视频。</p>
        </div>
      </div>

      {/* 右侧表单区 */}
      <div className="flex flex-1 items-center justify-center px-6">
        <div className="w-full max-w-sm">
          <Link to="/" className="mb-8 inline-flex items-center gap-1.5 text-sm text-gray-400 transition hover:text-gray-900">
            <ArrowLeft className="h-4 w-4" />
            返回首页
          </Link>

          <div className="mb-8 flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100">
              <Sparkles className="h-5 w-5 text-gray-900" />
            </div>
            <div>
              <div className="text-base font-bold text-gray-900">Prompt Studio</div>
              <div className="text-[11px] text-gray-400">AI 工作站</div>
            </div>
          </div>

          <h1 className="text-2xl font-bold text-gray-900">欢迎回来</h1>
          <p className="mt-1.5 text-sm text-gray-400">登录后继续你的创作</p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500">邮箱</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="input"
                autoComplete="email"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500">密码</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="请输入密码"
                className="input"
                autoComplete="current-password"
              />
            </div>

            {notice && !error && (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-600">
                {notice}
              </p>
            )}
            {error && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
                {error}
              </p>
            )}

            <button type="submit" disabled={loading} className="btn-primary w-full">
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
      </div>
    </div>
  )
}
