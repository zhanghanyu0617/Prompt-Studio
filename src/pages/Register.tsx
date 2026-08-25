import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Sparkles, ArrowLeft, Gift } from 'lucide-react'
import { invoke } from '../lib/api'
import { supabase } from '../lib/supabase'

const SIDE_IMG = 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=1200&q=80'

export default function Register() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const mail = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      setError('邮箱格式不正确')
      return
    }
    if (password.length < 6) {
      setError('密码至少 6 位')
      return
    }
    if (!inviteCode.trim()) {
      setError('请输入邀请码')
      return
    }

    setLoading(true)
    try {
      await invoke('register', {
        email: mail,
        password,
        username: username.trim(),
        invite_code: inviteCode.trim().toUpperCase(),
      })
      const { error: loginErr } = await supabase.auth.signInWithPassword({
        email: mail,
        password,
      })
      if (loginErr) {
        navigate('/login', { state: { email: mail, registered: true } })
        return
      }
      navigate('/app')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen">
      {/* 左侧图片区 */}
      <div className="relative hidden w-1/2 lg:block">
        <img src={SIDE_IMG} alt="AI 科技" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5" />
            <span className="text-lg font-semibold">Prompt Studio</span>
          </div>
          <p className="mt-3 text-sm text-white/80">注册即送免费额度，立即开启 AI 创作。</p>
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

          <h1 className="text-2xl font-bold text-gray-900">创建账号</h1>
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-600">
            <Gift className="h-3.5 w-3.5" />
            注册即送文本 10 次 · 图片 3 张 · 视频 10 秒
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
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
              <label className="mb-1.5 block text-xs font-medium text-gray-500">昵称（可选）</label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="给自己起个名字"
                className="input"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500">密码</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="至少 6 位"
                className="input"
                autoComplete="new-password"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-500">邀请码</label>
              <input
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="输入邀请码"
                className="input uppercase"
              />
            </div>

            {error && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
                {error}
              </p>
            )}

            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? '注册中…' : '注册'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-gray-400">
            已有账号？{' '}
            <Link to="/login" className="font-medium text-gray-900 underline-offset-2 hover:underline">
              去登录
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
