import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import { invoke } from '../lib/api'
import { supabase } from '../lib/supabase'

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
      // 注册成功（服务端已 email_confirm），自动登录
      const { error: loginErr } = await supabase.auth.signInWithPassword({
        email: mail,
        password,
      })
      if (loginErr) {
        navigate('/login', { state: { email: mail, registered: true } })
        return
      }
      navigate('/')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center px-4">
      <div className="card w-full max-w-sm p-8">
        <div className="mb-6 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100">
            <Sparkles className="h-5 w-5 text-gray-900" />
          </div>
          <div>
            <div className="text-base font-bold text-gray-900">Prompt Studio</div>
            <div className="text-[11px] text-gray-400">AI 工作站</div>
          </div>
        </div>

        <h1 className="text-xl font-bold text-gray-900">创建账号</h1>
        <p className="mt-1 text-sm text-gray-400">注册即送文本 10 次 · 图片 3 张 · 视频 10 秒</p>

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
          <Link to="/login" className="text-gray-900 underline-offset-2 hover:underline">
            去登录
          </Link>
        </p>
      </div>
    </div>
  )
}
