import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { X, Ban, ShieldCheck, Loader2 } from 'lucide-react'
import { invokeGet, invokeHttp } from '../../lib/api'

interface UserRow {
  id: string
  email: string
  nickname: string | null
  role: string
  banned: boolean
  vip_expires_at: string | null
  created_at: string
}

interface UserDetail {
  user: UserRow
  quota: { text_remaining: number; image_remaining: number; video_remaining: number } | null
  payments: { id: string; amount: number; status: string; created_at: string }[]
}

const ROLE_LABEL: Record<string, string> = {
  user: '免费',
  free: '免费',
  personal: '个人版',
  creator: '创作者版',
  studio: '工作室版',
  admin: '管理员',
  super_admin: '超管',
}

export default function Users() {
  const [users, setUsers] = useState<UserRow[]>([])
  const [detail, setDetail] = useState<UserDetail | null>(null)
  const [error, setError] = useState('')
  const [deltas, setDeltas] = useState({ text: '', image: '', video: '' })
  const [adjustSaving, setAdjustSaving] = useState(false)
  const [planSaving, setPlanSaving] = useState<string | null>(null)
  const [banSaving, setBanSaving] = useState(false)

  useEffect(() => {
    load()
  }, [])

  async function load() {
    try {
      const r = await invokeGet<{ users: UserRow[] }>('admin-users')
      setUsers(r.users ?? [])
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function openDetail(id: string) {
    setError('')
    try {
      const r = await invokeGet<UserDetail>('admin-users', { id })
      setDetail(r)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function saveAdjust() {
    if (!detail) return
    setAdjustSaving(true)
    setError('')
    try {
      const body: Record<string, unknown> = { userId: detail.user.id }
      if (deltas.text !== '') body.textDelta = Number(deltas.text) || 0
      if (deltas.image !== '') body.imageDelta = Number(deltas.image) || 0
      if (deltas.video !== '') body.videoDelta = Number(deltas.video) || 0
      await invokeHttp('admin-users', { method: 'POST', body })
      setDeltas({ text: '', image: '', video: '' })
      await openDetail(detail.user.id)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setAdjustSaving(false)
    }
  }

  async function changePlan(role: string) {
    if (!detail || planSaving) return
    setError('')
    setPlanSaving(role)
    // 乐观更新选中态，立即反馈
    setDetail((d) => (d ? { ...d, user: { ...d.user, role } } : d))
    try {
      await invokeHttp('admin-users', { method: 'POST', body: { userId: detail.user.id, role } })
      // 后端已同步额度，重新拉取详情
      await openDetail(detail.user.id)
      await load()
    } catch (e) {
      setError((e as Error).message)
      await openDetail(detail.user.id)
    } finally {
      setPlanSaving(null)
    }
  }

  async function toggleBan() {
    if (!detail || banSaving) return
    const next = !detail.user.banned
    const action = next ? '封禁' : '解封'
    if (!confirm(`确定${action}该用户吗？${next ? '封禁后该用户将无法登录使用。' : ''}`)) return
    setBanSaving(true)
    setError('')
    try {
      await invokeHttp('admin-users', { method: 'POST', body: { userId: detail.user.id, banned: next } })
      setDetail((d) => (d ? { ...d, user: { ...d.user, banned: next } } : d))
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBanSaving(false)
    }
  }

  const isAdmin = detail?.user.role === 'admin' || detail?.user.role === 'super_admin'

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-5"
    >
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-gray-900">用户管理</h1>
        <p className="mt-1 text-sm text-gray-500">查看用户、调整额度与套餐、封禁账号</p>
      </div>

      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-xs text-gray-400">
              <th className="px-4 py-3 font-medium">邮箱</th>
              <th className="px-4 py-3 font-medium">套餐</th>
              <th className="px-4 py-3 font-medium">状态</th>
              <th className="px-4 py-3 font-medium">注册时间</th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-gray-400">
                  暂无用户
                </td>
              </tr>
            )}
            {users.map((u) => (
              <tr
                key={u.id}
                onClick={() => openDetail(u.id)}
                className="cursor-pointer border-b border-gray-100 transition hover:bg-gray-50/70"
              >
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-800">{u.email}</div>
                  {u.nickname && <div className="text-xs text-gray-400">{u.nickname}</div>}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs ${
                      u.role === 'user' || u.role === 'free'
                        ? 'bg-gray-100 text-gray-600'
                        : u.role === 'admin' || u.role === 'super_admin'
                          ? 'bg-gray-900 text-white'
                          : 'bg-amber-50 text-amber-600'
                    }`}
                  >
                    {ROLE_LABEL[u.role] ?? u.role}
                  </span>
                </td>
                <td className="px-4 py-3">
                  {u.banned ? (
                    <span className="rounded-md bg-red-50 px-2 py-0.5 text-xs font-medium text-red-600">已封禁</span>
                  ) : (
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-600">正常</span>
                  )}
                </td>
                <td className="px-4 py-3 text-gray-400">{new Date(u.created_at).toLocaleDateString('zh-CN')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 详情弹窗 */}
      {detail && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setDetail(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="card max-h-[90vh] w-full max-w-lg overflow-y-auto p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-lg font-bold text-gray-900">{detail.user.nickname || detail.user.email}</h2>
                  {detail.user.banned && (
                    <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-600">已封禁</span>
                  )}
                </div>
                <p className="truncate text-sm text-gray-500">{detail.user.email}</p>
              </div>
              <button onClick={() => setDetail(null)} className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-900">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-3 text-center">
              {[
                { label: '文本', val: detail.quota?.text_remaining ?? 0 },
                { label: '图片', val: detail.quota?.image_remaining ?? 0 },
                { label: '视频', val: detail.quota?.video_remaining ?? 0 },
              ].map((x) => (
                <div key={x.label} className="rounded-xl bg-gray-50 p-3">
                  <div className="text-xl font-bold text-gray-900">{x.val}</div>
                  <div className="mt-0.5 text-xs text-gray-400">{x.label}剩余</div>
                </div>
              ))}
            </div>

            <div className="mt-5">
              <h3 className="mb-2 text-xs font-medium text-gray-500">调整额度（正加负减）</h3>
              <div className="grid grid-cols-3 gap-2">
                {(['text', 'image', 'video'] as const).map((k) => (
                  <input
                    key={k}
                    type="number"
                    placeholder={k}
                    value={deltas[k]}
                    onChange={(e) => setDeltas((d) => ({ ...d, [k]: e.target.value }))}
                    className="input"
                  />
                ))}
              </div>
              <button onClick={saveAdjust} disabled={adjustSaving} className="btn-ghost mt-2 w-full">
                {adjustSaving ? '保存中…' : '保存额度调整'}
              </button>
            </div>

            <div className="mt-5">
              <h3 className="mb-2 text-xs font-medium text-gray-500">套餐（切换后额度自动同步）</h3>
              <div className="flex gap-2">
                {['free', 'personal', 'creator', 'studio'].map((r) => {
                  const active = detail.user.role === r || (r === 'free' && detail.user.role === 'user')
                  return (
                    <button
                      key={r}
                      onClick={() => changePlan(r)}
                      disabled={!!planSaving}
                      className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition ${
                        active
                          ? 'bg-gray-900 text-white shadow-sm'
                          : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900'
                      }`}
                    >
                      {planSaving === r && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {ROLE_LABEL[r] ?? r}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* 封禁/解封 */}
            {!isAdmin && (
              <div className="mt-6 border-t border-gray-100 pt-5">
                {detail.user.banned ? (
                  <button
                    onClick={toggleBan}
                    disabled={banSaving}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-100"
                  >
                    {banSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                    解封该用户
                  </button>
                ) : (
                  <button
                    onClick={toggleBan}
                    disabled={banSaving}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-100"
                  >
                    {banSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />}
                    封禁该用户
                  </button>
                )}
                <p className="mt-2 text-center text-[11px] text-gray-400">封禁后该用户将无法登录和使用</p>
              </div>
            )}

            {detail.payments?.length > 0 && (
              <div className="mt-5 border-t border-gray-100 pt-5">
                <h3 className="mb-2 text-xs font-medium text-gray-500">支付记录</h3>
                <div className="space-y-2">
                  {detail.payments.map((p) => (
                    <div key={p.id} className="flex justify-between text-sm">
                      <span className="text-gray-700">¥{p.amount}</span>
                      <span className="text-gray-400">{p.status}</span>
                      <span className="text-gray-400">{new Date(p.created_at).toLocaleDateString('zh-CN')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </motion.div>
  )
}
