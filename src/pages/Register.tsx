import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Sparkles, ArrowLeft, Gift, Mail, Lock, User, Ticket, ShieldCheck } from 'lucide-react'
import { invoke } from '../lib/api'
import { supabase } from '../lib/supabase'
import Aurora from '../components/Aurora'

const SIDE_IMG = 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=1200&q=80'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function Register() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  /** 后端可关掉邮箱验证（邮件服务故障时），默认按开启处理 */
  const [emailVerify, setEmailVerify] = useState(true)

  useEffect(() => {
    invoke<{ email_verify?: boolean }>('site-config')
      .then((r) => setEmailVerify(r.email_verify !== false))
      .catch(() => undefined)
  }, [])

  // 重发倒计时
  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  /** 发验证码：后端自带 60 秒冷却，这里只负责把状态显示出来 */
  async function sendCode() {
    const mail = email.trim()
    setError('')
    setNotice('')
    if (!EMAIL_RE.test(mail)) {
      setError('请先填写正确的邮箱')
      return
    }
    setSending(true)
    try {
      const r = await invoke<{ cooldown?: number; masked?: string }>('send-code', { email: mail })
      setCooldown(r.cooldown ?? 60)
      setNotice(`验证码已发送至 ${r.masked ?? mail}，10 分钟内有效`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSending(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const mail = email.trim()
    if (!EMAIL_RE.test(mail)) {
      setError('邮箱格式不正确')
      return
    }
    if (password.length < 6) {
      setError('密码至少 6 位')
      return
    }
    if (emailVerify && !/^\d{6}$/.test(code.trim())) {
      setError('请输入 6 位邮箱验证码')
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
        code: code.trim(),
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
    <div className="relative flex min-h-screen overflow-hidden bg-[#fbfbfe]">
      {/* 左侧图片区 */}
      <div className="relative hidden w-1/2 lg:block">
        <img src={SIDE_IMG} alt="AI 科技" className="absolute inset-0 h-full w-full object-cover" />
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
            注册即送免费额度，立即开启 AI 创作。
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

            <h1 className="mt-7 text-2xl font-bold text-gray-900">创建账号</h1>
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-600">
              <Gift className="h-3.5 w-3.5" />
              注册即送文本 10 次 · 图片 3 张 · 视频 10 秒
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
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
              {emailVerify && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-500">邮箱验证码</label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <ShieldCheck className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                      <input
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="6 位数字"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        className="input pl-10 tracking-[0.3em]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={sendCode}
                      disabled={sending || cooldown > 0}
                      className="btn-ghost shrink-0 whitespace-nowrap px-3 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {sending ? '发送中…' : cooldown > 0 ? `${cooldown}s 后重发` : '获取验证码'}
                    </button>
                  </div>
                </div>
              )}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-500">昵称（可选）</label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="给自己起个名字"
                    className="input pl-10"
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
                    placeholder="至少 6 位"
                    className="input pl-10"
                    autoComplete="new-password"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-500">邀请码</label>
                <div className="relative">
                  <Ticket className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="输入邀请码"
                    className="input pl-10 uppercase"
                  />
                </div>
              </div>

              {notice && (
                <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                  {notice}
                </p>
              )}

              {error && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
                  {error}
                </p>
              )}

              <button type="submit" disabled={loading} className="btn-primary shine w-full py-3">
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
        </motion.div>
      </div>
    </div>
  )
}
