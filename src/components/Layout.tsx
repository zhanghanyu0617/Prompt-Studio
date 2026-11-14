import { Suspense, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate, useLocation, Navigate } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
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
  Menu,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { isCurrentUserAdmin } from '../lib/api'
import Skeleton from './ui/Skeleton'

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
  { to: '/admin/invite-codes', label: '邀请码', icon: Ticket },
  { to: '/admin/payments', label: '支付记录', icon: ReceiptText },
]

const REGULAR_PATHS = ['/app', '/chat', '/image', '/video', '/history', '/profile']

const EASE = [0.22, 1, 0.36, 1] as const

/** 页面级骨架：只在按需加载路由时出现，避免整屏白闪 */
function PageSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-4 sm:grid-cols-3">
        <Skeleton className="h-28" rounded="rounded-[20px]" />
        <Skeleton className="h-28" rounded="rounded-[20px]" />
        <Skeleton className="h-28" rounded="rounded-[20px]" />
      </div>
      <Skeleton className="h-48" rounded="rounded-[20px]" />
    </div>
  )
}

function ChatSkeleton() {
  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col justify-end gap-3 px-4 pb-6">
      <Skeleton className="h-10 w-2/5 self-end" rounded="rounded-2xl" />
      <Skeleton className="h-20 w-3/4" rounded="rounded-2xl" />
      <Skeleton className="h-10 w-1/3 self-end" rounded="rounded-2xl" />
      <Skeleton className="mt-2 h-24 w-full" rounded="rounded-[22px]" />
    </div>
  )
}

export default function Layout() {
  const navigate = useNavigate()
  const location = useLocation()
  const reduce = useReducedMotion()
  const [session, setSession] = useState<boolean | null>(null)
  const [email, setEmail] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  // 记住上次的侧栏状态；首次进入按窗口宽度决定（<1280 先折叠，但按钮可以随时展开）
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('ps.sidebar')
      if (saved === 'collapsed') return true
      if (saved === 'expanded') return false
    } catch {
      /* 隐私模式下 localStorage 可能不可用 */
    }
    return window.innerWidth < 1280
  })
  const [mobileOpen, setMobileOpen] = useState(false)
  const [soon, setSoon] = useState<{ open: boolean; label: string }>({ open: false, label: '' })
  const [soonCount, setSoonCount] = useState(5)
  const soonTimer = useRef<number | null>(null)

  const handleComingSoon = (label: string) => {
    setMobileOpen(false)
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
  }, [soon.open, soonCount, navigate])

  useEffect(
    () => () => {
      if (soonTimer.current) clearInterval(soonTimer.current)
    },
    [],
  )

  // 路由切换时关闭移动端抽屉，避免遮住新页面
  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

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
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[#fafafa]">
        <div className="flex items-center gap-2 text-sm text-zinc-400">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-700" />
          正在进入…
        </div>
      </div>
    )
  }

  if (session === false) return <Navigate to="/login" replace />

  if (isAdmin && REGULAR_PATHS.includes(location.pathname)) {
    return <Navigate to="/admin" replace />
  }

  const nav = isAdmin ? ADMIN_NAV : USER_NAV
  const isChat = location.pathname === '/chat'
  // 移动端固定五个高频入口；「音频/PPT」这类待上线功能放进抽屉
  const tabItems = isAdmin
    ? nav.slice(0, 5)
    : [
        nav[0],
        nav[1],
        nav[2],
        nav[3],
        nav.find((n) => n.to === '/profile') ?? nav[nav.length - 1],
      ]
  const currentLabel = nav.find((n) => (n.end ? n.to === location.pathname : location.pathname.startsWith(n.to)))?.label ?? ''

  const toggleSidebar = () => {
    setCollapsed((c) => {
      const next = !c
      try {
        window.localStorage.setItem('ps.sidebar', next ? 'collapsed' : 'expanded')
      } catch {
        /* 忽略写入失败 */
      }
      return next
    })
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    navigate('/login')
  }

  /** 侧栏 → 图标栏 → 抽屉 三档响应式；label 只在够宽时显示 */
  function renderNavItem(item: NavItem, opts: { rail: boolean }) {
    // 图标栏（76px）里图标必须落在同一条中轴上；只有真正展开成 264px 才左对齐
    const align = opts.rail
      ? collapsed
        ? 'justify-center px-0'
        : 'justify-center px-0 lg:justify-start lg:px-3'
      : 'px-3'
    const base = `group relative flex h-10 w-full items-center gap-3 rounded-xl text-[13px] transition-colors ${align}`
    const labelClass = opts.rail ? (collapsed ? 'hidden' : 'hidden lg:inline') : 'inline'

    if (item.comingSoon) {
      return (
        <button
          key={item.label}
          onClick={() => handleComingSoon(item.label)}
          title={item.label}
          className={`${base} text-zinc-500 hover:bg-zinc-100/80 hover:text-zinc-900`}
        >
          <item.icon className="h-[18px] w-[18px] shrink-0 text-zinc-400 transition-colors group-hover:text-zinc-700" />
          <span className={`${labelClass} font-medium`}>{item.label}</span>
          <span
            className={`${labelClass} ml-auto rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 ring-1 ring-inset ring-amber-100`}
          >
            待上线
          </span>
        </button>
      )
    }

    return (
      <NavLink key={item.to} to={item.to} end={item.end} title={item.label}>
        {({ isActive }) => (
          <span
            className={`${base} ${
              isActive ? 'text-zinc-900' : 'text-zinc-500 hover:bg-zinc-100/70 hover:text-zinc-900'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId="nav-active"
                transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-xl border border-zinc-200/80 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.04),0_6px_16px_-10px_rgba(9,9,11,0.18)]"
              />
            )}
            <item.icon
              className={`relative h-[18px] w-[18px] shrink-0 transition-colors ${
                isActive ? 'text-zinc-900' : 'text-zinc-400 group-hover:text-zinc-600'
              }`}
            />
            <span className={`${labelClass} relative font-medium`}>{item.label}</span>
          </span>
        )}
      </NavLink>
    )
  }

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-[#fafafa] text-zinc-900">
      {/* ───────── 桌面 / 平板侧栏 ───────── */}
      <aside
        className={`relative hidden shrink-0 flex-col border-r border-zinc-200/70 bg-[#fbfbfc]/90 md:flex md:w-[76px] ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[264px]'
        } transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]`}
      >
        {/* 品牌区：图标栏时 36px logo 居中于 76px，展开时左边缘与下方图标对齐（24px） */}
        <div
          className={`flex h-16 shrink-0 items-center gap-2.5 ${
            collapsed ? 'justify-center px-0' : 'justify-center lg:justify-start lg:px-6'
          }`}
        >
          <div className="brand-tile h-9 w-9 shrink-0">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className={`hidden min-w-0 ${collapsed ? 'lg:hidden' : 'lg:block'}`}>
            <div className="truncate text-[15px] font-semibold tracking-tight text-zinc-900">Prompt Studio</div>
            <div className="truncate text-[11px] text-zinc-400">{isAdmin ? '管理控制台' : 'AI 创作工作站'}</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-2 lg:px-3">
          {nav.map((item) => renderNavItem(item, { rail: true }))}
        </nav>

        <button
          onClick={toggleSidebar}
          title={collapsed ? '展开菜单' : '收起菜单'}
          aria-label={collapsed ? '展开菜单' : '收起菜单'}
          className={`mx-2.5 mb-1.5 hidden h-10 items-center gap-2 rounded-xl text-[12px] text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 lg:flex ${
            collapsed ? 'justify-center px-0' : 'px-3'
          }`}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          {!collapsed && <span>收起侧栏</span>}
        </button>

        <div className="border-t border-zinc-200/70 p-2.5 lg:p-3">
          <div
            className={`flex items-center gap-2.5 rounded-xl py-1.5 ${
              collapsed ? 'justify-center px-0' : 'justify-center px-0 lg:justify-start lg:px-3'
            }`}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-zinc-900 to-zinc-600 text-[11px] font-bold text-white">
              {email.slice(0, 1).toUpperCase() || 'U'}
            </div>
            <div className={`hidden min-w-0 flex-1 ${collapsed ? 'lg:hidden' : 'lg:block'}`}>
              <div className="truncate text-[12px] font-medium text-zinc-800">{email}</div>
              <div className="text-[11px] text-zinc-400">{isAdmin ? '超级管理员' : '普通用户'}</div>
            </div>
            {!collapsed && (
              <button
                onClick={handleLogout}
                title="退出登录"
                className="hidden rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 lg:block"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* ───────── 主列 ───────── */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* 移动端顶栏 */}
        <header className="nav-chrome z-30 flex h-14 shrink-0 items-center justify-between border-b border-zinc-200/70 px-3 md:hidden">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-zinc-500 transition active:bg-zinc-100"
              aria-label="打开菜单"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="brand-tile h-7 w-7 rounded-[10px]">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <div className="leading-tight">
              <div className="text-[13px] font-semibold tracking-tight">{currentLabel || 'Prompt Studio'}</div>
              <div className="text-[10px] text-zinc-400">{isAdmin ? '管理控制台' : 'AI 创作工作站'}</div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {!isAdmin && (
              <NavLink
                to="/history"
                className="rounded-lg p-2 text-zinc-500 transition active:bg-zinc-100"
                aria-label="历史记录"
              >
                <History className="h-[18px] w-[18px]" />
              </NavLink>
            )}
            <NavLink to={isAdmin ? '/admin' : '/profile'} aria-label="我的">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-zinc-900 to-zinc-600 text-[11px] font-bold text-white">
                {email.slice(0, 1).toUpperCase() || 'U'}
              </div>
            </NavLink>
          </div>
        </header>

        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* 背景只画一次，且不参与滚动重绘 */}
          <div className="mesh-bg pointer-events-none absolute inset-0" aria-hidden />

          {isChat ? (
            <div className="relative min-h-0 flex-1">
              <Suspense fallback={<ChatSkeleton />}>
                <motion.div
                  key={location.pathname}
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.2 }}
                  className="h-full"
                >
                  <Outlet />
                </motion.div>
              </Suspense>
            </div>
          ) : (
            <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <div className="mx-auto w-full max-w-[1180px] px-4 pb-10 pt-5 sm:px-6 sm:pt-6 xl:px-10 xl:pt-9">
                <Suspense fallback={<PageSkeleton />}>
                  <motion.div
                    key={location.pathname}
                    initial={reduce ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.24, ease: EASE }}
                  >
                    <Outlet />
                  </motion.div>
                </Suspense>
              </div>
            </div>
          )}
        </main>

        {/* 移动端底部标签栏 */}
        <nav className="nav-chrome safe-bottom z-30 flex shrink-0 items-stretch border-t border-zinc-200/70 md:hidden">
          {tabItems.map((item) => {
            if (item.comingSoon) {
              return (
                <button
                  key={item.label}
                  onClick={() => handleComingSoon(item.label)}
                  className="flex flex-1 flex-col items-center gap-1 py-2 text-[10px] text-zinc-400"
                >
                  <item.icon className="h-5 w-5" />
                  {item.label}
                </button>
              )
            }
            return (
              <NavLink key={item.to} to={item.to} end={item.end} className="flex-1">
                {({ isActive }) => (
                  <span
                    className={`relative flex flex-col items-center gap-1 py-2 text-[10px] transition-colors ${
                      isActive ? 'text-zinc-900' : 'text-zinc-400'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="tab-active"
                        transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-x-3 inset-y-1 rounded-xl bg-zinc-900/[0.055]"
                      />
                    )}
                    <item.icon className="relative h-5 w-5" strokeWidth={isActive ? 2.2 : 1.8} />
                    <span className="relative font-medium">{item.label}</span>
                  </span>
                )}
              </NavLink>
            )
          })}
        </nav>
      </div>

      {/* ───────── 移动端抽屉 ───────── */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            className="fixed inset-0 z-50 md:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div className="absolute inset-0 bg-zinc-950/30 backdrop-blur-[2px]" onClick={() => setMobileOpen(false)} />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              className="absolute inset-y-0 left-0 flex w-[78%] max-w-[300px] flex-col border-r border-zinc-200 bg-white"
            >
              <div className="flex h-16 items-center justify-between px-5">
                <div className="flex items-center gap-2.5">
                  <div className="brand-tile h-9 w-9">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-[15px] font-semibold tracking-tight">Prompt Studio</div>
                    <div className="text-[11px] text-zinc-400">{isAdmin ? '管理控制台' : 'AI 创作工作站'}</div>
                  </div>
                </div>
                <button
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100"
                  aria-label="关闭菜单"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
                {nav.map((item) => renderNavItem(item, { rail: false }))}
              </nav>
              <div className="border-t border-zinc-200/70 p-3">
                <div className="flex items-center gap-3 rounded-xl px-2 py-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-zinc-900 to-zinc-600 text-[11px] font-bold text-white">
                    {email.slice(0, 1).toUpperCase() || 'U'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] font-medium">{email}</div>
                    <div className="text-[11px] text-zinc-400">{isAdmin ? '超级管理员' : '普通用户'}</div>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="rounded-lg p-2 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
                    aria-label="退出登录"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 敬请期待弹窗 */}
      <AnimatePresence>
        {soon.open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[3px]"
            onClick={closeSoon}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.25, ease: EASE }}
              onClick={(e) => e.stopPropagation()}
              className="surface w-full max-w-sm overflow-hidden p-6 text-center"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 text-2xl">🚧</div>
              <h3 className="mt-4 text-[17px] font-semibold tracking-tight text-zinc-900">功能正在加班加点开发中</h3>
              <p className="mt-1.5 text-[13px] text-zinc-500">「{soon.label}」还在路上，先去看看别的？</p>
              <div className="mt-4 flex items-center justify-center gap-2 text-[12px] text-zinc-400">
                <span>即将跳转支持作者</span>
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-semibold text-zinc-600 tabular-nums">
                  {soonCount}s
                </span>
              </div>
              <div className="mt-5 flex gap-2.5">
                <button onClick={closeSoon} className="btn-ghost flex-1">
                  稍后再说
                </button>
                <button
                  onClick={() => {
                    closeSoon()
                    navigate('/sponsor')
                  }}
                  className="btn-primary flex-1"
                >
                  立即前往
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
