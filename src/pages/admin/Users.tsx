import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { X } from 'lucide-react'
import { invokeGet, invokeHttp } from '../../lib/api'

interface UserRow {
  id: string
  email: string
  nickname: string | null
  role: string
  vip_expires_at: string | null
  created_at: string
}

interface UserDetail {
  user: UserRow
  quota: { text_remaining: number; image_remaining: number; video_remaining: number } | null
  payments: { id: string; amount: number; status: string; created_at: string }[]
}

export default function Users() {
  const [users, setUsers] = useState<UserRow[]>([])
  const [detail, setDetail] = useState<UserDetail | null>(null)
  const [error, setError] = useState('')
  const [deltas, setDeltas] = useState({ text: '', image: '', video: '' })
  const [saving, setSaving] = useState(false)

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
    setSaving(true)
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
      setSaving(false)
    }
  }

  async function changePlan(role: string) {
    if (!detail) return
    setSaving(true)
    setError('')
    try {
      await invokeHttp('admin-users', { method: 'POST', body: { userId: detail.user.id, role } })
      await openDetail(detail.user.id)
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
    >
      <h1 className="text-2xl font-bold text-gray-900">用户管理</h1>
      <p className="mt-1 text-sm text-gray-500">查看用户、调整额度与套餐</p>

      {error && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-xs text-gray-400">
              <th className="px-4 py-3">邮箱</th>
              <th className="px-4 py-3">昵称</th>
              <th className="px-4 py-3">套餐</th>
              <th className="px-4 py-3">注册时间</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} onClick={() => openDetail(u.id)} className="cursor-pointer border-b border-gray-200 transition hover:bg-gray-50">
                <td className="px-4 py-3 text-gray-800">{u.email}</td>
                <td className="px-4 py-3 text-gray-700">{u.nickname || '-'}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-md px-2 py-0.5 text-xs ${u.role === 'free' || u.role === 'user' ? 'bg-gray-100 text-gray-500' : 'bg-amber-50 text-amber-600'}`}>
                    {u.role}
                  </span>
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
            className="card w-full max-w-lg p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-gray-900">{detail.user.nickname || detail.user.email}</h2>
                <p className="text-sm text-gray-500">{detail.user.email}</p>
              </div>
              <button onClick={() => setDetail(null)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100">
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
                  <div className="text-xs text-gray-400">{x.label}剩余</div>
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
              <button onClick={saveAdjust} disabled={saving} className="btn-ghost mt-2 w-full">
                保存额度调整
              </button>
            </div>

            <div className="mt-5">
              <h3 className="mb-2 text-xs font-medium text-gray-500">套餐</h3>
              <div className="flex gap-2">
                {['free', 'vip', 'svip'].map((r) => (
                  <button
                    key={r}
                    onClick={() => changePlan(r)}
                    disabled={saving}
                    className={`rounded-lg px-4 py-2 text-sm font-medium ${
                      detail.user.role === r || (r === 'free' && detail.user.role === 'user')
                        ? 'bg-gray-100 text-gray-900 ring-1 ring-gray-200'
                        : 'text-gray-400 hover:bg-gray-100 hover:text-gray-900'
                    }`}
                  >
                    {r === 'free' ? '免费' : r.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {detail.payments?.length > 0 && (
              <div className="mt-5">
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
