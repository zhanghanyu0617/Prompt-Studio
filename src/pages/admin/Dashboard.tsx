import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Users, UserPlus, CircleDollarSign, ReceiptText, TrendingUp } from 'lucide-react'
import { invokeGet } from '../../lib/api'
import CountUp from '../../components/CountUp'
import TrendChart from '../../components/TrendChart'

interface ChartPoint {
  date: string
  label: string
  registrations: number
  revenue: number
}

interface Stats {
  totalUsers: number
  todayRegistered: number
  totalOrders: number
  totalPaid: number
  recentUsers: { id: string; email: string; nickname: string | null; role: string; created_at: string }[]
  recentPayments: { id: string; user_id: string; amount: number; status: string; created_at: string }[]
  chart?: ChartPoint[]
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
    { label: '总用户数', value: stats?.totalUsers ?? 0, icon: Users, grad: 'from-indigo-500 to-indigo-600' },
    { label: '今日注册', value: stats?.todayRegistered ?? 0, icon: UserPlus, grad: 'from-emerald-500 to-teal-500' },
    { label: '总付费金额', value: stats?.totalPaid ?? 0, icon: CircleDollarSign, grad: 'from-amber-500 to-orange-500', money: true },
    { label: '总订单数', value: stats?.totalOrders ?? 0, icon: ReceiptText, grad: 'from-violet-500 to-violet-600' },
  ]

  const chartData = stats?.chart ?? []

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6"
    >
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-gray-900">概览仪表盘</h1>
        <p className="mt-1 text-sm text-gray-500">站点运营数据一览</p>
      </div>

      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c, i) => (
          <motion.div
            key={c.label}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="card card-hover p-5"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-500">{c.label}</span>
              <div className={`flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br ${c.grad} shadow-md shadow-black/10`}>
                <c.icon className="h-4 w-4 text-white" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-gray-900">
              <CountUp value={c.value} prefix={c.money ? '¥' : ''} />
            </div>
          </motion.div>
        ))}
      </div>

      {/* 趋势图 */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="card p-6"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-100">
              <TrendingUp className="h-4 w-4 text-gray-900" />
            </div>
            <h2 className="text-base font-semibold tracking-tight text-gray-900">近 14 天趋势</h2>
          </div>
          <div className="flex items-center gap-4 text-xs text-gray-500">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-gray-900" />
              注册数
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0 w-4 border-t-2 border-dashed border-gray-400" />
              付费金额
            </span>
          </div>
        </div>
        {chartData.length === 0 ? (
          <div className="flex h-48 items-center justify-center text-sm text-gray-400">暂无趋势数据</div>
        ) : (
          <TrendChart data={chartData} />
        )}
      </motion.div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-4 text-base font-semibold tracking-tight text-gray-900">最近注册</h2>
          {!stats?.recentUsers?.length ? (
            <p className="text-sm text-gray-400">暂无数据</p>
          ) : (
            <div className="space-y-3">
              {stats.recentUsers.map((u) => (
                <div key={u.id} className="flex items-center justify-between text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-gray-800">{u.nickname || u.email}</div>
                    <div className="truncate text-xs text-gray-400">{u.email}</div>
                  </div>
                  <span className="text-xs text-gray-400">{new Date(u.created_at).toLocaleDateString('zh-CN')}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-5">
          <h2 className="mb-4 text-base font-semibold tracking-tight text-gray-900">最近支付</h2>
          {!stats?.recentPayments?.length ? (
            <p className="text-sm text-gray-400">暂无数据</p>
          ) : (
            <div className="space-y-3">
              {stats.recentPayments.map((p) => (
                <div key={p.id} className="flex items-center justify-between text-sm">
                  <span className="font-medium text-gray-800">¥{p.amount}</span>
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
    </motion.div>
  )
}
