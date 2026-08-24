import { useEffect, useState } from 'react'
import { Users, UserPlus, CircleDollarSign, ReceiptText } from 'lucide-react'
import { invokeGet } from '../../lib/api'

interface Stats {
  totalUsers: number
  todayRegistered: number
  totalOrders: number
  totalPaid: number
  recentUsers: { id: string; email: string; nickname: string | null; role: string; created_at: string }[]
  recentPayments: { id: string; user_id: string; amount: number; status: string; created_at: string }[]
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    load()
  }, [])

  async function load() {
    try {
      setStats(await invokeGet<Stats>('admin-stats'))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const cards = [
    { label: '总用户数', value: stats?.totalUsers ?? 0, icon: Users, color: 'text-gray-600' },
    { label: '今日注册', value: stats?.todayRegistered ?? 0, icon: UserPlus, color: 'text-emerald-600' },
    { label: '总付费金额', value: `¥${stats?.totalPaid ?? 0}`, icon: CircleDollarSign, color: 'text-amber-500' },
    { label: '总订单数', value: stats?.totalOrders ?? 0, icon: ReceiptText, color: 'text-cyan-400' },
  ]

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900">概览仪表盘</h1>
      <p className="mt-1 text-sm text-gray-500">站点运营数据一览</p>

      {error && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="card p-5">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-500">{c.label}</span>
              <c.icon className={`h-5 w-5 ${c.color}`} />
            </div>
            <div className="mt-2 text-2xl font-bold text-gray-900">{c.value}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-4 text-sm font-semibold text-gray-700">最近注册</h2>
          {!stats?.recentUsers?.length ? (
            <p className="text-sm text-gray-400">暂无数据</p>
          ) : (
            <div className="space-y-3">
              {stats.recentUsers.map((u) => (
                <div key={u.id} className="flex items-center justify-between text-sm">
                  <div className="min-w-0">
                    <div className="truncate text-gray-800">{u.nickname || u.email}</div>
                    <div className="truncate text-xs text-gray-400">{u.email}</div>
                  </div>
                  <span className="text-xs text-gray-400">{new Date(u.created_at).toLocaleDateString('zh-CN')}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-5">
          <h2 className="mb-4 text-sm font-semibold text-gray-700">最近支付</h2>
          {!stats?.recentPayments?.length ? (
            <p className="text-sm text-gray-400">暂无数据</p>
          ) : (
            <div className="space-y-3">
              {stats.recentPayments.map((p) => (
                <div key={p.id} className="flex items-center justify-between text-sm">
                  <span className="text-gray-800">¥{p.amount}</span>
                  <span className={`rounded-md px-2 py-0.5 text-xs ${p.status === 'success' ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-100 text-gray-500'}`}>
                    {p.status}
                  </span>
                  <span className="text-xs text-gray-400">{new Date(p.created_at).toLocaleDateString('zh-CN')}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
