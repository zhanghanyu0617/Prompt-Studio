import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Download, ExternalLink, Clapperboard, Loader2, Wand2 } from 'lucide-react'
import { invoke, invokeGet } from '../lib/api'
import StatefulButton, { type ButtonStatus } from '../components/StatefulButton'
import { VIDEO_RESOLUTIONS } from '../lib/types'

const VIDEO_EXAMPLES = ['海浪轻轻拍打夕阳下的沙滩', '航拍雪山云海，缓慢推进镜头', '城市街道延时摄影，车流光轨']

export default function VideoGen() {
  const [prompt, setPrompt] = useState('')
  const [negative, setNegative] = useState('')
  const [resolution, setResolution] = useState('480p')
  const [duration, setDuration] = useState(5)
  const [status, setStatus] = useState<ButtonStatus>('idle')
  const [progress, setProgress] = useState(0)
  const [resultUrl, setResultUrl] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [polishing, setPolishing] = useState(false)
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const rate = VIDEO_RESOLUTIONS.find((r) => r.key === resolution)?.costPerSec ?? 1
  const cost = rate * duration

  async function polish() {
    const text = prompt.trim()
    if (!text || polishing) return
    setError('')
    setPolishing(true)
    try {
      const res = await invoke<{ polished: string }>('polish', { text })
      setPrompt(res.polished)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPolishing(false)
    }
  }

  function clearTimer() {
    if (pollTimer.current) {
      clearTimeout(pollTimer.current)
      pollTimer.current = null
    }
  }

  async function poll(videoId: string) {
    try {
      const r = await invokeGet<{ status: string; url?: string; progress?: number; error?: string }>('video-status', {
        video_id: videoId,
      })
      setProgress(typeof r.progress === 'number' ? r.progress : 0)
      if (r.status === 'completed' && r.url) {
        setResultUrl(r.url)
        setStatus('success')
        setTimeout(() => setStatus('idle'), 1600)
        return
      }
      if (r.status === 'failed') {
        setError(r.error || '视频生成失败，额度已退还')
        setStatus('idle')
        return
      }
      pollTimer.current = setTimeout(() => poll(videoId), 5000)
    } catch (e) {
      setError((e as Error).message)
      setStatus('idle')
    }
  }

  useEffect(() => clearTimer, [])

  async function generate() {
    if (!prompt.trim()) {
      setError('请输入提示词')
      return
    }
    clearTimer()
    setError('')
    setResultUrl(null)
    setProgress(0)
    setStatus('loading')
    try {
      const res = await invoke<{ video_id: string }>('video-create', {
        prompt: prompt.trim(),
        negative: negative.trim(),
        resolution,
        duration,
      })
      await poll(res.video_id)
    } catch (e) {
      setError((e as Error).message)
      setStatus('idle')
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6"
    >
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-gray-900">视频生成</h1>
        <p className="mt-1 text-sm text-gray-500">输入提示词，选择分辨率与时长，生成动态视频</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        {/* 参数面板 */}
        <div className="card space-y-5 p-5">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-gray-500">提示词</label>
              <button
                onClick={polish}
                disabled={!prompt.trim() || polishing}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-gray-900 transition hover:bg-teal-50 hover:text-teal-600 disabled:opacity-40"
                title="润色/优化为英文提示词（扣 5 次文本额度）"
              >
                <Wand2 className="h-3.5 w-3.5" />
                {polishing ? '润色中…' : '润色'}
              </button>
            </div>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={4}
              placeholder="描述你想生成的视频画面，例如：海浪轻轻拍打夕阳下的沙滩"
              className="input resize-none"
            />
            <p className="mt-1 text-[11px] text-gray-400">发送时自动检测，非英文提示词将自动翻译（扣 5 次文本额度）</p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500">反向提示词（可选）</label>
            <textarea
              value={negative}
              onChange={(e) => setNegative(e.target.value)}
              rows={2}
              placeholder="描述不想出现的内容"
              className="input resize-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500">分辨率</label>
            <div className="grid grid-cols-3 gap-2">
              {VIDEO_RESOLUTIONS.map((r) => (
                <button
                  key={r.key}
                  onClick={() => setResolution(r.key)}
                  className={`rounded-xl border px-2 py-2 text-sm font-medium transition ${
                    resolution === r.key
                      ? 'border-teal-300 bg-teal-50 text-teal-700 shadow-sm'
                      : 'border-gray-200 text-gray-400 hover:border-teal-300 hover:text-teal-600'
                  }`}
                >
                  {r.key}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500">时长（秒）</label>
            <input
              type="number"
              min={1}
              max={60}
              value={duration}
              onChange={(e) => setDuration(Math.min(60, Math.max(1, Number(e.target.value) || 1)))}
              className="input"
            />
          </div>

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>
          )}

          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-400">
              本次消耗 <span className="font-semibold text-gray-900">{cost}</span> 视频额度
            </span>
            <StatefulButton status={status} onClick={generate} />
          </div>
        </div>

        {/* 结果区 */}
        <div className="card p-5">
          <h2 className="mb-4 text-base font-semibold tracking-tight text-gray-900">生成结果</h2>

          {status === 'loading' && (
            <div className="flex h-72 flex-col items-center justify-center">
              <Loader2 className="h-12 w-12 animate-spin text-teal-500" />
              <p className="mt-4 text-sm text-gray-900">生成中，请稍候…</p>
              <p className="mt-1 text-xs text-gray-400">进度 {progress}%（约 1-2 分钟）</p>
              <div className="mt-4 h-2 w-56 overflow-hidden rounded-full bg-gray-100">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-teal-500 to-teal-400"
                  animate={{ width: `${progress}%` }}
                  transition={{ duration: 0.4, ease: 'easeOut' }}
                />
              </div>
            </div>
          )}

          {status !== 'loading' && !resultUrl && (
            <div className="flex h-72 flex-col items-center justify-center px-4 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-teal-600 shadow-lg shadow-teal-500/30">
                <Clapperboard className="h-7 w-7 text-white" />
              </div>
              <p className="mt-4 text-sm font-medium text-gray-900">生成的视频将在这里展示</p>
              <p className="mt-1.5 text-xs text-gray-400">试试这些提示词，或直接在左侧输入你的想法</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {VIDEO_EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    onClick={() => setPrompt(ex)}
                    className="rounded-full border border-gray-200 bg-white/70 px-3 py-1.5 text-xs text-gray-500 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-600"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          )}

          {resultUrl && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-4"
            >
              <video src={resultUrl} controls className="w-full rounded-2xl border border-gray-200" />
              <div className="flex justify-end gap-2">
                <a href={resultUrl} download className="btn-ghost">
                  <Download className="h-4 w-4" />
                  下载
                </a>
                <a href={resultUrl} target="_blank" rel="noreferrer" className="btn-ghost">
                  <ExternalLink className="h-4 w-4" />
                  新窗口打开
                </a>
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </motion.div>
  )
}
