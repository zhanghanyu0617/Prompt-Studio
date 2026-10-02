import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Download, ExternalLink, Clapperboard, Loader2, Wand2 } from 'lucide-react'
import { invoke, invokeGet } from '../lib/api'
import { loadModels, toSelectOptions } from '../lib/models'
import StatefulButton, { type ButtonStatus } from '../components/StatefulButton'
import Select from '../components/Select'
import { VIDEO_RESOLUTIONS } from '../lib/types'

const VIDEO_EXAMPLES = ['海浪轻轻拍打夕阳下的沙滩', '航拍雪山云海，缓慢推进镜头', '城市街道延时摄影，车流光轨']

/** 排队状态：上游限流时展示人数与预计等待。 */
interface QueueState {
  /** 阶段：waiting=排队重试中，running=已提交正在生成 */
  phase: 'waiting' | 'running'
  /** 估算前方人数 */
  ahead: number
  /** 预计剩余秒数 */
  etaSec: number
  /** 已重试次数 */
  retried: number
}

/** 把秒数说成人话："约 40 秒" / "约 2 分钟"。 */
function humanize(sec: number): string {
  const s = Math.max(1, Math.round(sec))
  if (s < 60) return `约 ${s} 秒`
  return `约 ${Math.round(s / 60)} 分钟`
}

export default function VideoGen() {
  const [prompt, setPrompt] = useState('')
  const [negative, setNegative] = useState('')
  const [model, setModel] = useState('')
  const [modelOptions, setModelOptions] = useState<{ value: string; label: string; desc?: string }[]>([])
  const [resolution, setResolution] = useState('720P')
  const [duration, setDuration] = useState(5)
  const [status, setStatus] = useState<ButtonStatus>('idle')
  const [progress, setProgress] = useState(0)
  const [resultUrl, setResultUrl] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [polishing, setPolishing] = useState(false)
  const [queue, setQueue] = useState<QueueState | null>(null)
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const queueTimer = useRef<ReturnType<typeof setInterval> | null>(null)

  const rate = VIDEO_RESOLUTIONS.find((r) => r.key === resolution)?.costPerSec ?? 1
  const cost = rate * duration

  // 模型列表由后台配置，只加载 video 类型
  useEffect(() => {
    let alive = true
    loadModels('video').then((r) => {
      if (!alive) return
      setModelOptions(toSelectOptions(r.models))
      setModel((cur) => cur || r.defaultModel)
    })
    return () => {
      alive = false
    }
  }, [])

  // 2.5 Flash 仅支持 720P，切到该模型时自动纠正分辨率，避免上游报错
  useEffect(() => {
    if (/video-2\.5-flash/i.test(model) && resolution !== '720P') setResolution('720P')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model])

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
    if (queueTimer.current) {
      clearInterval(queueTimer.current)
      queueTimer.current = null
    }
  }

  /** 排队倒计时：每秒递减 eta，并让进度条缓慢爬升，避免界面看起来卡死。 */
  function startQueueTick(etaSec: number, ahead: number, retried: number) {
    if (queueTimer.current) clearInterval(queueTimer.current)
    let left = Math.max(1, etaSec)
    setQueue({ phase: 'waiting', ahead, etaSec: left, retried })
    queueTimer.current = setInterval(() => {
      left -= 1
      if (left <= 0) {
        if (queueTimer.current) clearInterval(queueTimer.current)
        queueTimer.current = null
        setQueue((q) => (q ? { ...q, etaSec: 0 } : q))
        return
      }
      setQueue((q) => (q ? { ...q, etaSec: left } : q))
    }, 1000)
  }

  async function poll(videoId: string, modelName: string) {
    try {
      const r = await invokeGet<{ status: string; url?: string; progress?: number; error?: string; transient?: boolean }>(
        'video-status',
        { video_id: videoId, model_name: modelName },
      )
      setProgress(typeof r.progress === 'number' ? r.progress : 0)
      if (r.status === 'completed' && r.url) {
        setQueue(null)
        setResultUrl(r.url)
        setStatus('success')
        setTimeout(() => setStatus('idle'), 1600)
        return
      }
      if (r.status === 'failed') {
        setQueue(null)
        setError(r.error || '视频生成失败，额度已退还')
        setStatus('idle')
        return
      }
      // 查询阶段的临时故障（上游限流/过载）——继续轮询，不打断用户
      pollTimer.current = setTimeout(() => poll(videoId, modelName), 5000)
    } catch (e) {
      setQueue(null)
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
    // 初值：先按「排队中」展示，真正提交成功后再切成生成进度
    startQueueTick(12, 3, 0)
    try {
      const res = await invoke<{
        video_id: string
        model?: string
        queue?: { retried: number; totalWaitSec: number; lastAhead: number } | null
      }>('video-create', {
        model: model || undefined,
        prompt: prompt.trim(),
        negative: negative.trim(),
        resolution,
        duration,
      })
      // 若发生过排队重试，进入生成阶段后仍保留提示，让用户知道刚才在排队
      if (queueTimer.current) {
        clearInterval(queueTimer.current)
        queueTimer.current = null
      }
      setQueue(
        res.queue
          ? { phase: 'running', ahead: 0, etaSec: 0, retried: res.queue.retried }
          : null,
      )
      await poll(res.video_id, res.model || model)
    } catch (e) {
      clearTimer()
      setQueue(null)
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
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-gray-900 transition hover:bg-gray-100 disabled:opacity-40"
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
            <label className="mb-1.5 block text-xs font-medium text-gray-500">模型</label>
            <Select
              value={model}
              onChange={setModel}
              disabled={status === 'loading'}
              options={modelOptions}
              placeholder={modelOptions.length === 0 ? '暂无可用模型' : '请选择'}
            />
            {/video-2\.5-flash/i.test(model) && (
              <p className="mt-1 text-[11px] text-gray-400">该模型仅支持 720P 分辨率，已自动锁定</p>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500">分辨率</label>
            <div className="grid grid-cols-4 gap-2">
              {VIDEO_RESOLUTIONS.map((r) => {
                const locked = /video-2\.5-flash/i.test(model) && r.key !== '720P'
                return (
                  <button
                    key={r.key}
                    onClick={() => !locked && setResolution(r.key)}
                    disabled={locked}
                    title={locked ? '该模型仅支持 720P' : undefined}
                    className={`rounded-xl border px-2 py-2 text-xs font-medium transition ${
                      resolution === r.key
                        ? 'border-gray-300 bg-gray-100 text-gray-900 shadow-sm'
                        : locked
                          ? 'cursor-not-allowed border-gray-100 text-gray-300'
                          : 'border-gray-200 text-gray-400 hover:border-gray-300 hover:text-gray-900'
                    }`}
                  >
                    {r.key}
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500">时长（秒 · 4-12）</label>
            <input
              type="number"
              min={4}
              max={12}
              value={duration}
              onChange={(e) => setDuration(Math.min(12, Math.max(4, Number(e.target.value) || 5)))}
              className="input"
            />
            <p className="mt-1 text-[11px] text-gray-400">Agnes 2.5 系列仅支持 4-12 秒</p>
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
            <div className="flex h-72 flex-col items-center justify-center px-6">
              <Loader2 className="h-12 w-12 animate-spin text-gray-500" />

              {queue?.phase === 'waiting' ? (
                <>
                  <p className="mt-4 text-sm font-medium text-gray-900">当前使用人数过多，正在排队…</p>
                  <p className="mt-1.5 text-xs text-gray-400">
                    前方约 <span className="font-semibold text-gray-600">{queue.ahead}</span> 人
                    {queue.retried > 0 && <>　已自动重试 {queue.retried} 次</>}
                  </p>
                  <p className="mt-1 text-xs text-gray-400">
                    预计还需 <span className="font-semibold text-gray-600">{humanize(queue.etaSec)}</span>
                    ，排到后自动提交，请勿关闭页面
                  </p>
                  {/* 排队阶段用不确定进度条 + 倒计时，避免看起来卡死 */}
                  <div className="mt-4 h-2 w-64 overflow-hidden rounded-full bg-gray-100">
                    <motion.div
                      className="h-full w-1/3 rounded-full bg-gradient-to-r from-gray-900 to-gray-600"
                      animate={{ x: ['-100%', '300%'] }}
                      transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                    />
                  </div>
                </>
              ) : (
                <>
                  <p className="mt-4 text-sm text-gray-900">生成中，请稍候…</p>
                  <p className="mt-1 text-xs text-gray-400">进度 {progress}%（约 1-2 分钟）</p>
                  {queue && queue.retried > 0 && (
                    <p className="mt-1 text-xs text-amber-600">
                      已为你排队 {queue.retried} 次后成功提交
                    </p>
                  )}
                  <div className="mt-4 h-2 w-56 overflow-hidden rounded-full bg-gray-100">
                    <motion.div
                      className="h-full rounded-full bg-gradient-to-r from-gray-900 to-gray-700"
                      animate={{ width: `${progress}%` }}
                      transition={{ duration: 0.4, ease: 'easeOut' }}
                    />
                  </div>
                </>
              )}
            </div>
          )}

          {status !== 'loading' && !resultUrl && (
            <div className="flex h-72 flex-col items-center justify-center px-4 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-gray-900 to-gray-700 shadow-lg shadow-black/20">
                <Clapperboard className="h-7 w-7 text-white" />
              </div>
              <p className="mt-4 text-sm font-medium text-gray-900">生成的视频将在这里展示</p>
              <p className="mt-1.5 text-xs text-gray-400">试试这些提示词，或直接在左侧输入你的想法</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {VIDEO_EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    onClick={() => setPrompt(ex)}
                    className="rounded-full border border-gray-200 bg-white/70 px-3 py-1.5 text-xs text-gray-500 transition hover:border-gray-300 hover:bg-gray-50 hover:text-gray-900"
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
