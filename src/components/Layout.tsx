import { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate, useLocation, Navigate } from 'react-router-dom'
import {
  Home,
  MessageSquare,
  Image as ImageIcon,
  Clapperboard,
  History,
  User,
  LayoutDashboard,
  Users,
  Ticket,
  ReceiptText,
  LogOut,
  Sparkles,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { isCurrentUserAdmin } from '../lib/api'

const USER_NAV = [
  { to: '/app', label: '首页', icon: Home, end: true },
  { to: '/chat', label: '对话', icon: MessageSquare },
  { to: '/image', label: '图片', icon: ImageIcon },
  { to: '/video', label: '视频', icon: Clapperboard },
  { to: '/history', label: '历史记录', icon: History },
  { to: '/profile', label: '我的', icon: User },
]

const ADMIN_NAV = [
  { to: '/admin', label: '概览', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: '用户管理', icon: Users },
  { to: '/admin/invite-codes', label: '邀请码管理', icon: Ticket },
  { to: '/admin/payments', label: '支付记录', icon: ReceiptText },
]

const REGULAR_PATHS = ['/app', '/chat', '/image', '/video', '/history', '/profile']

export default function Layout() {
  const navigate = useNavigate()
  const location = useLocation()
  const [session, setSession] = useState<boolean | null>(null)
  const [email, setEmail] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const s = data.session
      setSession(!!s)
      if (s) {
        setEmail(s.user.email ?? '')
        isCurrentUserAdmin().then(setIsAdmin)
      }
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(!!s)
      if (s) {
        setEmail(s.user.email ?? '')
        isCurrentUserAdmin().then(setIsAdmin)
      } else {
        setEmail('')
        setIsAdmin(false)
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  if (session === null) {
    return <div className="flex h-full items-center justify-center text-[#9ca3af]">加载中…</div>
  }

  if (session === false) return <Navigate to="/login" replace />

  if (isAdmin && REGULAR_PATHS.includes(location.pathname)) {
    return <Navigate to="/admin" replace />
  }

  const nav = isAdmin ? ADMIN_NAV : USER_NAV

  const handleLogout = async () => {
    await supabase.auth.signOut()
    navigate('/login')
  }

  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${
      isActive ? 'bg-gray-100 font-medium text-gray-900' : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'
    }`

  return (
    <div className="flex h-full">
      {/* 左侧菜单 */}
      <aside className="flex w-64 shrink-0 flex-col bg-[#f7f7f7]">
        <div className="px-5 pb-4 pt-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gray-900">
              <Sparkles className="h-4.5 w-4.5 text-white" />
            </div>
            <div>
              <div className="text-base font-semibold tracking-tight text-gray-900">Prompt Studio</div>
              <div className="text-xs text-gray-400">{isAdmin ? '管理控制台' : 'AI 工作站'}</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-0.5 px-3 py-2">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={linkCls}>
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-gray-200 px-3 py-3">
          <div className="flex items-center gap-3 rounded-xl px-2 py-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-200 text-xs font-semibold text-gray-700">
              {email.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm text-gray-900">{email}</div>
              <div className="text-xs text-gray-400">{isAdmin ? '超级管理员' : '用户'}</div>
            </div>
            <button
              onClick={handleLogout}
              title="退出登录"
              className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-200 hover:text-gray-700"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* 右侧内容区 */}
      <main className="flex-1 overflow-y-auto bg-white">
        <div className="mx-auto max-w-5xl px-6 py-8">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
