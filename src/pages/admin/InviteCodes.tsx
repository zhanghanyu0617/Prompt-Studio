import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Plus, Trash2, Power } from 'lucide-react'
import { invokeGet, invokeHttp } from '../../lib/api'

interface Code {
  id: string
  code: string
  max_uses: number
  used_count: number
  reward_quota: number
  is_active: boolean
  created_at: string
}

export default function InviteCodes() {
  const [codes, setCodes] = useState<Code[]>([])
  const [manual, setManual] = useState('')
  const [maxUses, setMaxUses] = useState(1)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    load()
  }, [])

  async function load() {
    try {
      const r = await invokeGet<{ codes: Code[] }>('admin-invite-codes')
      setCodes(r.codes ?? [])
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function generate() {
    setBusy(true)
    setError('')
    try {
      await invokeHttp('admin-invite-codes', { method: 'POST', body: { code: manual.trim(), max_uses: maxUses } })
      setManual('')
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function toggle(c: Code) {
    setError('')
    try {
      await invokeHttp('admin-invite-codes', { method: 'PATCH', body: { id: c.id, is_active: !c.is_active } })
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function remove(c: Code) {
    if (!confirm(`删除邀请码 ${c.code}？`)) return
    setError('')
    try {
      await invokeHttp('admin-invite-codes', { method: 'DELETE', query: { id: c.id } })
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
    >
      <h1 className="text-3xl font-bold tracking-tight text-gray-900">邀请码管理</h1>
      <p className="mt-1 text-sm text-gray-500">生成、停用与删除邀请码</p>

      {error && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}

      <div className="card mb-5 flex flex-wrap items-end gap-3 p-5">
        <div className="flex-1 min-w-40">
          <label className="mb-1.5 block text-xs font-medium text-gray-500">自定义邀请码（留空自动生成）</label>
          <input value={manual} onChange={(e) => setManual(e.target.value.toUpperCase())} placeholder="如：FRIEND2024" className="input" />
        </div>
        <div className="w-32">
          <label className="mb-1.5 block text-xs font-medium text-gray-500">使用次数</label>
          <input type="number" min={1} max={1000} value={maxUses} onChange={(e) => setMaxUses(Number(e.target.value) || 1)} className="input" />
        </div>
        <button onClick={generate} disabled={busy} className="btn-primary">
          <Plus className="h-4 w-4" />
          生成
        </button>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-xs text-gray-400">
              <th className="px-4 py-3">邀请码</th>
              <th className="px-4 py-3">使用</th>
              <th className="px-4 py-3">状态</th>
              <th className="px-4 py-3">创建时间</th>
              <th className="px-4 py-3 text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            {codes.map((c) => (
              <tr key={c.id} className="border-b border-gray-200 transition hover:bg-gray-50/70">
                <td className="px-4 py-3 font-mono text-gray-800">{c.code}</td>
                <td className="px-4 py-3 text-gray-500">
                  {c.used_count} / {c.max_uses}
                </td>
                <td className="px-4 py-3">
                  <span className={`rounded-md px-2 py-0.5 text-xs ${c.is_active ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-100 text-gray-400'}`}>
                    {c.is_active ? '启用' : '停用'}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-400">{new Date(c.created_at).toLocaleDateString('zh-CN')}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1">
                    <button onClick={() => toggle(c)} title={c.is_active ? '停用' : '启用'} className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900">
                      <Power className="h-4 w-4" />
                    </button>
                    <button onClick={() => remove(c)} title="删除（仅未使用）" className="rounded-lg p-1.5 text-gray-500 hover:bg-red-500/15 hover:text-red-600">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </motion.div>
  )
}
