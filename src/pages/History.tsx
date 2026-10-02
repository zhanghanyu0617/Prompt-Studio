import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Download, ImageOff, Play, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { publicStorageUrl } from '../lib/api'
import Card3D from '../components/Card3D'

interface Record {
  id: string
  type: 'image' | 'video'
  prompt: string
  result_url: string
  created_at: string
  expires_at: string | null
}

type Filter = 'all' | 'image' | 'video'

export default function History() {
  const [records, setRecords] = useState<Record[]>([])
  const [filter, setFilter] = useState<Filter>('all')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    load()
  }, [])

  async function load() {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const uid = session?.user?.id
    if (!uid) return
    const { data } = await supabase
      .from('generation_records')
      .select('id, type, prompt, result_url, created_at, expires_at')
      .eq('user_id', uid)
      .in('type', ['image', 'video'])
      .not('result_url', 'is', null)
      .order('created_at', { ascending: false })
      .limit(100)
    setRecords((data as Record[]) ?? [])
    setLoading(false)
  }

  async function refresh() {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }

  const filtered = records.filter((r) => filter === 'all' || r.type === filter)

  function remainingHours(expiresAt: string | null) {
    if (!expiresAt) return null
    const h = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 3600000))
    return h
  }

  const tabs: { key: Filter; label: string }[] = [
    { key: 'all', label: '全部' },
    { key: 'image', label: '图片' },
    { key: 'video', label: '视频' },
  ]

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6"
    >
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900">历史记录</h1>
          <p className="mt-1 text-sm text-gray-500">图片与视频作品墙 · 生成后 72 小时自动删除</p>
        </div>
        <button onClick={refresh} className="btn-ghost">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          刷新
        </button>
      </div>

      {/* 筛选 */}
      <div className="inline-flex gap-1 rounded-2xl bg-gray-100/80 p-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setFilter(t.key)}
            className={`relative rounded-xl px-5 py-2 text-sm font-medium transition ${
              filter === t.key ? 'text-white' : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            {filter === t.key && (
              <motion.span
                layoutId="history-tab"
                className="absolute inset-0 rounded-xl bg-gradient-to-br from-gray-900 to-gray-800 shadow-sm"
                transition={{ type: 'spring', stiffness: 380, damping: 32 }}
              />
            )}
            <span className="relative">{t.label}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex h-64 items-center justify-center text-gray-400">加载中…</div>
      ) : filtered.length === 0 ? (
        <div className="card flex h-64 flex-col items-center justify-center text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-gray-100 to-gray-200">
            <ImageOff className="h-7 w-7 text-gray-400" />
          </div>
          <p className="mt-4 text-sm font-medium text-gray-900">暂无作品</p>
          <p className="mt-1.5 text-xs text-gray-400">去生成一张图片或视频吧，作品将保留 72 小时</p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((r, i) => {
            const hours = remainingHours(r.expires_at)
            return (
              <motion.div
                key={r.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }}
              >
                <Card3D className="group">
                  <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                    {/* 媒体区。result_url 存的是相对路径，这里拼成完整地址 */}
                    <div className="relative aspect-square overflow-hidden bg-white">
                      {r.type === 'image' ? (
                        <a href={publicStorageUrl(r.result_url)} target="_blank" rel="noreferrer" className="block h-full w-full" title="查看原图">
                          <img
                            src={publicStorageUrl(r.result_url)}
                            alt={r.prompt}
                            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                            loading="lazy"
                          />
                        </a>
                      ) : (
                        <>
                          <video src={publicStorageUrl(r.result_url)} className="h-full w-full object-cover" preload="metadata" muted />
                          <a
                            href={publicStorageUrl(r.result_url)}
                            target="_blank"
                            rel="noreferrer"
                            className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition group-hover:opacity-100"
                          >
                            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 backdrop-blur">
                              <Play className="h-6 w-6 text-gray-900" />
                            </span>
                          </a>
                        </>
                      )}
                    </div>

                    {/* 信息区 */}
                    <div className="p-4">
                      <div className="flex items-center justify-between text-xs">
                        <span
                          className={`rounded-md px-1.5 py-0.5 font-medium ${
                            r.type === 'image' ? 'bg-gray-100 text-gray-700' : 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          {r.type === 'image' ? '图片' : '视频'}
                        </span>
                        {hours !== null && (
                          <span className={hours <= 12 ? 'text-amber-500' : 'text-gray-400'}>
                            {hours <= 0 ? '即将过期' : `${hours} 小时后过期`}
                          </span>
                        )}
                      </div>
                      <p className="mt-2 line-clamp-2 text-sm text-gray-700">{r.prompt}</p>
                      <div className="mt-3 flex items-center justify-between">
                        <span className="text-[11px] text-gray-400">
                          {new Date(r.created_at).toLocaleString('zh-CN')}
                        </span>
                        <a
                          href={r.result_url}
                          download
                          className="rounded-lg p-1.5 text-gray-500 transition hover:bg-gray-100 hover:text-gray-900"
                          title="下载"
                        >
                          <Download className="h-4 w-4" />
                        </a>
                      </div>
                    </div>
                  </div>
                </Card3D>
              </motion.div>
            )
          })}
        </div>
      )}
    </motion.div>
  )
}
