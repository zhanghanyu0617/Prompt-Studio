import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Layout from './components/Layout'
import Landing from './pages/Landing'
import Login from './pages/Login'
import Register from './pages/Register'
import Home from './pages/Home'
import Chat from './pages/Chat'
import ImageGen from './pages/ImageGen'
import VideoGen from './pages/VideoGen'
import History from './pages/History'
import Profile from './pages/Profile'
import Sponsor from './pages/Sponsor'
import AdminDashboard from './pages/admin/Dashboard'
import AdminUsers from './pages/admin/Users'
import AdminInviteCodes from './pages/admin/InviteCodes'
import AdminPayments from './pages/admin/Payments'
import AdminModels from './pages/admin/Models'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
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
