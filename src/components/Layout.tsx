import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate, useLocation, Navigate } from 'react-router-dom'
import { motion } from 'framer-motion'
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
  AudioLines,
  Presentation,
  PanelLeftClose,
  PanelLeftOpen,
  SlidersHorizontal,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { isCurrentUserAdmin } from '../lib/api'
import Aurora from './Aurora'

type NavItem = {
  to: string
  label: string
  icon: typeof Home
  end?: boolean
  comingSoon?: boolean
}

const USER_NAV: NavItem[] = [
  { to: '/app', label: '首页', icon: Home, end: true },
  { to: '/chat', label: '对话', icon: MessageSquare },
  { to: '/image', label: '图片', icon: ImageIcon },
  { to: '/video', label: '视频', icon: Clapperboard },
  { to: '/audio', label: '音频生成', icon: AudioLines, comingSoon: true },
  { to: '/ppt', label: 'PPT 生成', icon: Presentation, comingSoon: true },
  { to: '/history', label: '历史记录', icon: History },
  { to: '/profile', label: '我的', icon: User },
]

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: '概览', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: '用户管理', icon: Users },
  { to: '/admin/models', label: '模型与 API', icon: SlidersHorizontal },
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
  const [collapsed, setCollapsed] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1024)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [soon, setSoon] = useState<{ open: boolean; label: string }>({ open: false, label: '' })
  const [soonCount, setSoonCount] = useState(5)
  const soonTimer = useRef<number | null>(null)

  const handleComingSoon = (label: string) => {
    setSoon({ open: true, label })
    setSoonCount(5)
    if (soonTimer.current) clearInterval(soonTimer.current)
    soonTimer.current = window.setInterval(() => {
      setSoonCount((c) => (c <= 1 ? 0 : c - 1))
    }, 1000)
  }

  const closeSoon = () => {
    if (soonTimer.current) clearInterval(soonTimer.current)
    setSoon({ open: false, label: '' })
  }

  useEffect(() => {
    if (soon.open && soonCount === 0) {
      if (soonTimer.current) clearInterval(soonTimer.current)
      navigate('/sponsor')
      setSoon({ open: false, label: '' })
    }
  }, [soon.open, soonCount])

  useEffect(
    () => () => {
      if (soonTimer.current) clearInterval(soonTimer.current)
    },
    [],
  )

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
    return <div className="flex h-full items-center justify-center text-[#a1a1aa]">加载中…</div>
  }

  if (session === false) return <Navigate to="/login" replace />

  if (isAdmin && REGULAR_PATHS.includes(location.pathname)) {
    return <Navigate to="/admin" replace />
  }

  const nav = isAdmin ? ADMIN_NAV : USER_NAV
  const showLabels = !collapsed || mobileOpen

  /** 对话页需要占满整列高度且无多余内边距，其余页面用常规居中容器。 */
  function RouteScopeMain() {
    const isChat = location.pathname === '/chat'
    if (isChat) {
      return (
        <div className="relative h-full">
          <Outlet />
        </div>
      )
    }
    return (
      <div className="relative mx-auto max-w-6xl px-8 py-9">
        <Outlet />
      </div>
    )
  }

  const toggleSidebar = () => {
    const isDesktop = typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
    if (isDesktop) setCollapsed((c) => !c)
    else setMobileOpen((o) => !o)
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    navigate('/login')
  }

  return (
    <>
      {/* 移动端抽屉遮罩 */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <div className="flex h-full">
        {/* 左侧菜单（可折叠） */}
        <aside
          className={`flex shrink-0 flex-col border-r border-gray-100/80 bg-white/70 backdrop-blur-xl transition-all duration-300 ${
            showLabels ? 'w-64' : 'w-20'
          } ${mobileOpen ? 'fixed inset-y-0 left-0 z-50 w-64' : ''}`}
        >
          <div className={`px-5 pb-4 pt-6 ${showLabels ? 'flex items-center gap-2.5' : 'flex justify-center'}`}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-gray-900 to-gray-700 shadow-lg shadow-black/20">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            {showLabels && (
              <div>
                <div className="text-base font-bold tracking-tight text-gray-900">Prompt Studio</div>
                <div className="text-xs text-gray-400">{isAdmin ? '管理控制台' : 'AI 工作站'}</div>
              </div>
            )}
          </div>

          <nav className="flex-1 space-y-1.5 px-3 py-2">
            {nav.map((item) =>
              item.comingSoon ? (
                <button
                  key={item.label}
                  onClick={() => {
                    setMobileOpen(false)
                    handleComingSoon(item.label)
                  }}
                  title={item.label}
                  className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors hover:bg-gray-100 ${
                    showLabels ? '' : 'justify-center'
                  }`}
                >
                  <item.icon className="relative h-4 w-4 shrink-0 text-gray-400 transition-colors group-hover:text-gray-700" />
                  {showLabels && (
                    <>
                      <span className="relative font-medium text-gray-500 transition-colors group-hover:text-gray-900">{item.label}</span>
                      <span className="ml-auto rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">敬请期待</span>
                    </>
                  )}
                </button>
              ) : (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  title={item.label}
                >
                  {({ isActive }) => (
                    <span className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${showLabels ? '' : 'justify-center'}`}>
                      {isActive && (
                        <motion.span
                          layoutId="nav-active"
                          className="absolute inset-0 rounded-xl bg-white shadow-sm ring-1 ring-gray-100"
                          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                        />
                      )}
                      <item.icon
                        className={`relative h-4 w-4 shrink-0 transition-colors ${
                          isActive ? 'text-gray-900' : 'text-gray-400'
                        }`}
                      />
                      {showLabels && (
                        <span
                          className={`relative font-medium transition-colors ${
                            isActive ? 'text-gray-900' : 'text-gray-500'
                          }`}
                        >
                          {item.label}
                        </span>
                      )}
                    </span>
                  )}
                </NavLink>
              ),
            )}
          </nav>

          {/* 折叠 / 展开 切换 */}
          <button
            onClick={toggleSidebar}
            title={showLabels ? '收起菜单' : '展开菜单'}
            className={`mx-3 mb-1 flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 ${
              showLabels ? '' : 'justify-center'
            }`}
          >
            {showLabels ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
            {showLabels && <span>收起</span>}
          </button>

          <div className="border-t border-gray-100 px-3 py-3">
            {showLabels ? (
              <div className="flex items-center gap-3 rounded-xl px-2 py-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gray-900 to-gray-700 text-xs font-bold text-white">
                  {email.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-gray-900">{email}</div>
                  <div className="text-xs text-gray-400">{isAdmin ? '超级管理员' : '用户'}</div>
                </div>
                <button
                  onClick={handleLogout}
                  title="退出登录"
                  className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex justify-center">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-gray-900 to-gray-700 text-xs font-bold text-white">
                  {email.slice(0, 1).toUpperCase()}
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* 右侧内容区 */}
        <main className="relative flex-1 overflow-y-auto">
          <Aurora className="opacity-80" />
          <div className="grid-bg absolute inset-0 opacity-70" />
          <div className="noise opacity-[0.022]" />
          <RouteScopeMain />
        </main>
      </div>

      {soon.open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="card w-full max-w-sm p-6 text-center"
          >
            <div className="text-4xl">🚧</div>
            <h3 className="mt-3 text-lg font-bold text-gray-900">功能正在加班加点开发中</h3>
            <p className="mt-2 text-sm text-gray-500">「{soon.label}」敬请期待～</p>
            <p className="mt-4 text-sm text-gray-400">即将为你打开「请作者喝奶茶」加速通道…</p>
            <div className="mt-3 text-3xl font-bold text-gray-900">{soonCount}s</div>
            <div className="mt-5 flex gap-3">
              <button
                onClick={() => {
                  closeSoon()
                  navigate('/sponsor')
                }}
                className="btn-primary shine flex-1"
              >
                立即前往
              </button>
              <button
                onClick={closeSoon}
                className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-500 transition hover:bg-gray-50"
              >
                稍后再说
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </>
  )
}
