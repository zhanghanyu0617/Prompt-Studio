import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Layout from './components/Layout'

/**
 * 路由级代码分割：首屏只加载落地页，其余页面按需拉取。
 * 原先全站打成一个包，移动端首屏要等所有页面解析完才能交互。
 */
const Landing = lazy(() => import('./pages/Landing'))
const Login = lazy(() => import('./pages/Login'))
const Register = lazy(() => import('./pages/Register'))
const Home = lazy(() => import('./pages/Home'))
const Chat = lazy(() => import('./pages/Chat'))
const ImageGen = lazy(() => import('./pages/ImageGen'))
const VideoGen = lazy(() => import('./pages/VideoGen'))
const History = lazy(() => import('./pages/History'))
const Profile = lazy(() => import('./pages/Profile'))
const Sponsor = lazy(() => import('./pages/Sponsor'))
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard'))
const AdminUsers = lazy(() => import('./pages/admin/Users'))
const AdminInviteCodes = lazy(() => import('./pages/admin/InviteCodes'))
const AdminPayments = lazy(() => import('./pages/admin/Payments'))
const AdminModels = lazy(() => import('./pages/admin/Models'))

function FullScreenFallback() {
  return (
    <div className="flex h-[100dvh] items-center justify-center bg-[#fafafa]">
      <div className="flex items-center gap-2 text-sm text-zinc-400">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-700" />
        加载中…
      </div>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={
            <Suspense fallback={<FullScreenFallback />}>
              <Landing />
            </Suspense>
          }
        />
        <Route
          path="/login"
          element={
            <Suspense fallback={<FullScreenFallback />}>
              <Login />
            </Suspense>
          }
        />
        <Route
          path="/register"
          element={
            <Suspense fallback={<FullScreenFallback />}>
              <Register />
            </Suspense>
          }
        />
        {/* Layout 内部自带 Suspense，切页时侧栏与顶栏不会跟着闪 */}
        <Route element={<Layout />}>
          <Route path="/app" element={<Home />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/image" element={<ImageGen />} />
          <Route path="/video" element={<VideoGen />} />
          <Route path="/history" element={<History />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/sponsor" element={<Sponsor />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/users" element={<AdminUsers />} />
          <Route path="/admin/models" element={<AdminModels />} />
          <Route path="/admin/invite-codes" element={<AdminInviteCodes />} />
          <Route path="/admin/payments" element={<AdminPayments />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
