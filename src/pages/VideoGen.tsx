import { useEffect, useRef, useState } from 'react'
import { Download, ExternalLink, Clapperboard, Loader2 } from 'lucide-react'
import { invoke, invokeGet } from '../lib/api'
import StatefulButton, { type ButtonStatus } from '../components/StatefulButton'
import { VIDEO_RESOLUTIONS } from '../lib/types'

export default function VideoGen() {
  const [prompt, setPrompt] = useState('')
  const [negative, setNegative] = useState('')
  const [resolution, setResolution] = useState('480p')
  const [duration, setDuration] = useState(5)
  const [status, setStatus] = useState<ButtonStatus>('idle')
  const [progress, setProgress] = useState(0)
  const [resultUrl, setResultUrl] = useState<string | null>(null)
  const [error, setError] = useState('')
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const rate = VIDEO_RESOLUTIONS.find((r) => r.key === resolution)?.costPerSec ?? 1
  const cost = rate * duration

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
      // 继续轮询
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
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">视频生成</h1>
        <p className="mt-1 text-sm text-gray-500">输入提示词，选择分辨率与时长，生成动态视频</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        {/* 参数面板 */}
        <div className="card space-y-5 p-5">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500">提示词</label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={4}
              placeholder="描述你想生成的视频画面，例如：海浪轻轻拍打夕阳下的沙滩"
              className="input resize-none"
            />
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
                  className={`rounded-lg border px-2 py-2 text-sm font-medium transition ${
                    resolution === r.key
                      ? 'border-gray-300 bg-gray-100 text-gray-900'
                      : 'border-gray-200 text-gray-400 hover:border-gray-300 hover:text-gray-900'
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
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
              {error}
            </p>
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
          <h2 className="mb-4 text-sm font-semibold text-gray-700">生成结果</h2>

          {status === 'loading' && (
            <div className="flex h-72 flex-col items-center justify-center">
              <Loader2 className="h-12 w-12 animate-spin text-gray-900" />
              <p className="mt-4 text-sm text-gray-900">生成中，请稍候…</p>
              <p className="mt-1 text-xs text-gray-400">进度 {progress}%（约 1-2 分钟）</p>
              <div className="mt-4 h-2 w-56 overflow-hidden rounded-full bg-gray-100">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {status !== 'loading' && !resultUrl && (
            <div className="flex h-72 flex-col items-center justify-center text-gray-400">
              <Clapperboard className="h-12 w-12" />
              <p className="mt-3 text-sm">生成的视频将在这里展示</p>
            </div>
          )}

          {resultUrl && (
            <div className="space-y-4">
              <video src={resultUrl} controls className="w-full rounded-xl border border-gray-200" />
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
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
