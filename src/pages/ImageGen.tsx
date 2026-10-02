import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Download, ExternalLink, ImageOff, Wand2 } from 'lucide-react'
import { invoke, publicStorageUrl } from '../lib/api'
import { loadModels, toSelectOptions } from '../lib/models'
import StatefulButton, { type ButtonStatus } from '../components/StatefulButton'
import Select from '../components/Select'
import { IMAGE_RATIOS, IMAGE_RESOLUTIONS, IMAGE_STYLES } from '../lib/types'

const STYLE_MAP: Record<string, string> = {
  写实: 'photorealistic',
  动漫: 'anime style',
  水彩: 'watercolor painting',
  油画: 'oil painting',
  素描: 'pencil sketch',
  赛博朋克: 'cyberpunk style',
  电影质感: 'cinematic lighting',
  梦幻: 'dreamy ethereal',
  复古: 'vintage retro',
  '3D渲染': '3D render',
  扁平插画: 'flat illustration',
  极简: 'minimalist',
  科技感: 'futuristic tech style',
}

interface Result {
  id?: string
  url: string
}

const IMAGE_EXAMPLES = ['一只橘猫坐在木桌上，柔和室内光', '赛博朋克风格的未来城市夜景', '极简风格的产品海报，纯色背景']

export default function ImageGen() {
  const [prompt, setPrompt] = useState('')
  const [model, setModel] = useState('')
  const [modelOptions, setModelOptions] = useState<{ value: string; label: string; desc?: string }[]>([])
  const [resolution, setResolution] = useState('1K')
  const [ratio, setRatio] = useState('1:1')
  const [style, setStyle] = useState('写实')
  const [count, setCount] = useState(1)
  const [status, setStatus] = useState<ButtonStatus>('idle')
  const [results, setResults] = useState<Result[]>([])
  const [error, setError] = useState('')
  const [polishing, setPolishing] = useState(false)

  const unit = IMAGE_RESOLUTIONS.find((r) => r.key === resolution)?.cost ?? 1
  const cost = unit * count

  // 模型列表由后台配置，只加载 image 类型
  useEffect(() => {
    let alive = true
    loadModels('image').then((r) => {
      if (!alive) return
      setModelOptions(toSelectOptions(r.models))
      setModel((cur) => cur || r.defaultModel)
    })
    return () => {
      alive = false
    }
  }, [])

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

  async function generate() {
    if (!prompt.trim()) {
      setError('请输入提示词')
      return
    }
    setError('')
    setStatus('loading')
    const styleKeyword = STYLE_MAP[style] ?? ''
    const finalPrompt = styleKeyword ? `${prompt.trim()}, ${styleKeyword}` : prompt.trim()
    try {
      const res = await invoke<{ items: Result[] }>('image', {
        model,
        prompt: finalPrompt,
        ratio,
        resolution,
        count,
      })
      setResults(res.items ?? [])
      setStatus('success')
      setTimeout(() => setStatus('idle'), 1600)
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
        <h1 className="text-3xl font-bold tracking-tight text-gray-900">图片生成</h1>
        <p className="mt-1.5 text-sm text-gray-500">输入提示词，选择参数，生成高质量图片</p>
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
              placeholder="描述你想要的画面，例如：一只橘猫坐在木桌上，柔和的室内光"
              className="input resize-none"
            />
            <p className="mt-1 text-[11px] text-gray-400">发送时自动检测，非英文提示词将自动翻译（扣 5 次文本额度）</p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500">模型</label>
            <Select
              value={model}
              onChange={setModel}
              options={modelOptions}
              placeholder={modelOptions.length === 0 ? '暂无可用模型' : '请选择'}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500">分辨率档位</label>
            <div className="grid grid-cols-4 gap-2">
              {IMAGE_RESOLUTIONS.map((r) => (
                <button
                  key={r.key}
                  onClick={() => setResolution(r.key)}
                  className={`rounded-xl border px-2 py-2 text-sm font-medium transition ${
                    resolution === r.key
                      ? 'border-gray-300 bg-gray-100 text-gray-900 shadow-sm'
                      : 'border-gray-200 text-gray-400 hover:border-gray-300 hover:text-gray-900'
                  }`}
                >
                  {r.key}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500">宽高比</label>
            <div className="grid grid-cols-4 gap-2">
              {IMAGE_RATIOS.map((r) => (
                <button
                  key={r}
                  onClick={() => setRatio(r)}
                  className={`rounded-xl border px-2 py-2 text-xs font-medium transition ${
                    ratio === r
                      ? 'border-gray-300 bg-gray-100 text-gray-900 shadow-sm'
                      : 'border-gray-200 text-gray-400 hover:border-gray-300 hover:text-gray-900'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500">风格预设</label>
            <Select
              value={style}
              onChange={setStyle}
              groups={Object.entries(IMAGE_STYLES).map(([group, styles]) => ({
                label: group,
                options: styles.map((s) => ({ value: s, label: s })),
              }))}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500">生成张数（1-4）</label>
            <input
              type="number"
              min={1}
              max={4}
              value={count}
              onChange={(e) => setCount(Math.min(4, Math.max(1, Number(e.target.value) || 1)))}
              className="input"
            />
          </div>

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>
          )}

          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-400">
              本次消耗 <span className="font-semibold text-gray-900">{cost}</span> 图片额度
            </span>
            <StatefulButton status={status} onClick={generate} />
          </div>
        </div>

        {/* 结果区 */}
        <div className="card p-5">
          <h2 className="mb-4 text-base font-semibold tracking-tight text-gray-900">生成结果</h2>
          {results.length === 0 ? (
            <div className="flex h-72 flex-col items-center justify-center px-4 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-gray-900 to-gray-700 shadow-lg shadow-black/20">
                <ImageOff className="h-7 w-7 text-white" />
              </div>
              <p className="mt-4 text-sm font-medium text-gray-900">生成的图片将在这里展示</p>
              <p className="mt-1.5 text-xs text-gray-400">试试这些提示词，或直接在左侧输入你的想法</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {IMAGE_EXAMPLES.map((ex) => (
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
          ) : (
            <div className={`grid gap-4 ${results.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
              {results.map((r, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.5, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
                  className="group relative overflow-hidden rounded-2xl border border-gray-200"
                >
                  <img
                    src={publicStorageUrl(r.url)}
                    alt={`生成图 ${i + 1}`}
                    className="aspect-square w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-end gap-2 bg-gradient-to-t from-slate-950/90 to-transparent p-3 opacity-0 transition group-hover:opacity-100">
                    <a
                      href={publicStorageUrl(r.url)}
                      download
                      className="rounded-lg bg-white/90 p-2 text-gray-900 backdrop-blur transition hover:bg-white"
                      title="下载"
                    >
                      <Download className="h-4 w-4" />
                    </a>
                    <a
                      href={publicStorageUrl(r.url)}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg bg-white/90 p-2 text-gray-900 backdrop-blur transition hover:bg-white"
                      title="新窗口打开"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  )
}
