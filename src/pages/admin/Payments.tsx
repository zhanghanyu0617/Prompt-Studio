import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { invokeGet } from '../../lib/api'

interface Payment {
  id: string
  order_id: string
  user_id: string
  amount: number
  status: string
  gateway_txn_id: string | null
  created_at: string
}

const STATUS = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待支付' },
  { key: 'success', label: '成功' },
  { key: 'failed', label: '失败' },
]

export default function Payments() {
  const [payments, setPayments] = useState<Payment[]>([])
  const [status, setStatus] = useState('all')
  const [error, setError] = useState('')

  useEffect(() => {
    load(status)
  }, [status])

  async function load(s: string) {
    try {
      const r = await invokeGet<{ payments: Payment[] }>('admin-payments', { status: s })
      setPayments(r.payments ?? [])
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
      <h1 className="text-3xl font-bold tracking-tight text-gray-900">支付记录</h1>
      <p className="mt-1 text-sm text-gray-500">查看所有支付流水</p>

      <div className="mt-4 flex gap-2">
        {STATUS.map((s) => (
          <button
            key={s.key}
            onClick={() => setStatus(s.key)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
              status === s.key ? 'bg-gray-100 text-gray-900 ring-1 ring-gray-200' : 'text-gray-400 hover:bg-gray-100 hover:text-gray-900'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {error && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-xs text-gray-400">
              <th className="px-4 py-3">金额</th>
              <th className="px-4 py-3">状态</th>
              <th className="px-4 py-3">用户</th>
              <th className="px-4 py-3">网关交易号</th>
              <th className="px-4 py-3">时间</th>
            </tr>
          </thead>
          <tbody>
            {payments.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-gray-400">
                  暂无支付记录
                </td>
              </tr>
            ) : (
              payments.map((p) => (
                <tr key={p.id} className="border-b border-gray-200 transition hover:bg-gray-50/70">
                  <td className="px-4 py-3 font-medium text-gray-900">¥{p.amount}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs ${
                        p.status === 'success'
                          ? 'bg-emerald-50 text-emerald-600'
                          : p.status === 'failed'
                            ? 'bg-red-500/15 text-red-600'
                            : 'bg-amber-50 text-amber-600'
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-400">{p.user_id.slice(0, 8)}…</td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-400">{p.gateway_txn_id || '-'}</td>
                  <td className="px-4 py-3 text-gray-400">{new Date(p.created_at).toLocaleString('zh-CN')}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </motion.div>
  )
}
