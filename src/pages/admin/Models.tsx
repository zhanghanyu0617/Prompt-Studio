import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  KeyRound,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Power,
  Star,
  Eye,
  EyeOff,
  Type,
  Image as ImageIcon,
  Clapperboard,
  ShieldCheck,
} from 'lucide-react'
import { invokeGet, invokeHttp } from '../../lib/api'
import { clearModelCache } from '../../lib/models'
import { MODALITY_LABEL, type CatalogModel, type Modality, type ProviderRow } from '../../lib/types'

const TABS: { type: Modality; icon: typeof Type; hint: string }[] = [
  { type: 'text', icon: Type, hint: '对话模块使用，接口 /v1/chat/completions' },
  { type: 'image', icon: ImageIcon, hint: '图片模块使用，接口 /v1/images/generations' },
  { type: 'video', icon: Clapperboard, hint: '视频模块使用，接口 /v1/videos' },
]

export default function Models() {
  const [tab, setTab] = useState<Modality>('text')
  const [providers, setProviders] = useState<ProviderRow[]>([])
  const [models, setModels] = useState<CatalogModel[]>([])
  const [defaultModel, setDefaultModel] = useState<string | null>(null)

  const [apiKey, setApiKey] = useState('')
  const [apiBase, setApiBase] = useState('https://apihub.agnes-ai.com/v1')
  const [showKey, setShowKey] = useState(false)

  const [saving, setSaving] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [loadingModels, setLoadingModels] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const current = providers.find((p) => p.type === tab)

  useEffect(() => {
    loadProviders()
  }, [])

  useEffect(() => {
    if (current) setApiBase(current.api_base || 'https://apihub.agnes-ai.com/v1')
    setApiKey('')
    loadModels(tab)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, providers.length])

  async function loadProviders() {
    try {
      const r = await invokeGet<{ providers: ProviderRow[] }>('admin-providers')
      setProviders(r.providers ?? [])
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function loadModels(type: Modality) {
    setLoadingModels(true)
    try {
      const r = await invokeGet<{ models: CatalogModel[]; default_model: string | null }>('admin-models', { type })
      setModels(r.models ?? [])
      setDefaultModel(r.default_model ?? null)
    } catch (e) {
      setError((e as Error).message)
      setModels([])
    } finally {
      setLoadingModels(false)
    }
  }

  /** 保存 Key —— 后端会立刻调上游 /v1/models 自动识别模型 */
  async function save() {
    if (!apiKey.trim()) {
      setError('请填写 API Key')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const r = await invokeHttp<{ discovered: number | null; discover_error: string | null }>('admin-providers', {
        method: 'POST',
        body: { type: tab, api_key: apiKey.trim(), api_base: apiBase.trim(), id: current?.id },
      })
      clearModelCache(tab)
      await loadProviders()
      await loadModels(tab)
      setApiKey('')
      if (r.discover_error) {
        setError(`Key 已保存，但自动识别模型失败：${r.discover_error}`)
      } else {
        setNotice(`保存成功，已自动识别到 ${r.discovered ?? 0} 个「${MODALITY_LABEL[tab]}」模型`)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  /** 手动重新同步上游模型列表 */
  async function resync() {
    setSyncing(true)
    setError('')
    setNotice('')
    try {
      const r = await invokeHttp<{ discovered: number }>('admin-providers', {
        method: 'POST',
        query: { action: 'sync', type: tab },
      })
      clearModelCache(tab)
      await loadProviders()
      await loadModels(tab)
      setNotice(`同步完成，当前共 ${r.discovered} 个「${MODALITY_LABEL[tab]}」模型`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSyncing(false)
    }
  }

  async function toggleActive() {
    if (!current) return
    setError('')
    setNotice('')
    try {
      await invokeHttp('admin-providers', { method: 'PATCH', body: { id: current.id, is_active: !current.is_active } })
      clearModelCache(tab)
      await loadProviders()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function toggleModel(m: CatalogModel) {
    setError('')
    try {
      await invokeHttp('admin-models', { method: 'PATCH', body: { id: m.id, is_enabled: !m.is_enabled } })
      clearModelCache(tab)
      await loadModels(tab)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function setAsDefault(m: CatalogModel) {
    setError('')
    setNotice('')
    try {
      await invokeHttp('admin-models', { method: 'POST', body: { type: tab, model_id: m.model_id } })
      clearModelCache(tab)
      await loadModels(tab)
      setNotice(`已将 ${m.display_name || m.model_id} 设为「${MODALITY_LABEL[tab]}」模块的默认模型`)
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
      <h1 className="text-3xl font-bold tracking-tight text-gray-900">模型与 API</h1>
      <p className="mt-1 text-sm text-gray-500">
        为文本 / 图片 / 视频分别配置 API Key，填写后自动识别可用模型，并决定前端用哪个
      </p>

      {/* 模态切换：三种能力完全隔离，各自独立的 Key 与模型列表 */}
      <div className="mt-5 flex gap-2 border-b border-gray-200 pb-3">
        {TABS.map((t) => {
          const active = tab === t.type
          const p = providers.find((x) => x.type === t.type)
          return (
            <button
              key={t.type}
              onClick={() => setTab(t.type)}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
                active ? 'bg-gray-900 text-white shadow-sm' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900'
              }`}
            >
              <t.icon className="h-4 w-4" />
              {MODALITY_LABEL[t.type]}
              {p?.is_active && p.has_key && (
                <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-emerald-400' : 'bg-emerald-500'}`} />
              )}
            </button>
          )
        })}
      </div>

      {error && (
        <p className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
      {notice && (
        <p className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{notice}</span>
        </p>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[380px_1fr]">
        {/* 左：Key 配置 */}
        <div className="card space-y-5 p-5">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-900">
              <KeyRound className="h-4 w-4 text-white" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-gray-900">
                {MODALITY_LABEL[tab]} API Key
              </h2>
              <p className="text-[11px] text-gray-400">{TABS.find((t) => t.type === tab)?.hint}</p>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-gray-50/60 px-3 py-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-gray-400">当前状态</span>
              {current?.has_key ? (
                current.is_active ? (
                  <span className="flex items-center gap-1 font-medium text-emerald-600">
                    <CheckCircle2 className="h-3.5 w-3.5" /> 已启用
                  </span>
                ) : (
                  <span className="flex items-center gap-1 font-medium text-amber-600">
                    <AlertCircle className="h-3.5 w-3.5" /> 已配置未启用
                  </span>
                )
              ) : (
                <span className="flex items-center gap-1 font-medium text-gray-400">
                  <AlertCircle className="h-3.5 w-3.5" /> 尚未配置
                </span>
              )}
            </div>
            {current?.has_key && (
              <div className="mt-2 font-mono text-[11px] text-gray-500">{current.api_key_masked}</div>
            )}
            {current?.last_checked_at && (
              <div className="mt-1 text-[11px] text-gray-400">
                上次校验 {new Date(current.last_checked_at).toLocaleString('zh-CN')}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500">API Key</label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={current?.has_key ? '留空则保持原 Key 不变' : 'sk-...'}
                className="input pr-10 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-900"
              >
                {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-500">接口地址（Base URL）</label>
            <input
              value={apiBase}
              onChange={(e) => setApiBase(e.target.value)}
              className="input font-mono text-xs"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button onClick={save} disabled={saving || !apiKey.trim()} className="btn-primary flex-1">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              {saving ? '识别模型中…' : '保存并识别模型'}
            </button>
            <button
              onClick={resync}
              disabled={syncing || !current?.has_key}
              className="btn-ghost"
              title="重新拉取上游模型列表"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              同步
            </button>
          </div>

          <button
            onClick={toggleActive}
            disabled={!current?.has_key}
            className={`flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
              current?.is_active
                ? 'border-gray-200 text-gray-600 hover:bg-gray-50'
                : 'border-gray-900 bg-gray-900 text-white hover:bg-black'
            }`}
          >
            <Power className="h-4 w-4" />
            {current?.is_active ? '停用该 Key' : '启用该 Key'}
          </button>

          <p className="flex items-start gap-2 rounded-xl bg-gray-50 px-3 py-2.5 text-[11px] leading-relaxed text-gray-400">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Key 仅保存在服务端，前端只读取到脱敏后的提示。三种模态的 Key 相互独立，
              文本模型的识别结果不会出现在图片 / 视频列表里。
            </span>
          </p>
        </div>

        {/* 右：模型列表 */}
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-gray-900">
                {MODALITY_LABEL[tab]}模型列表
              </h2>
              <p className="mt-0.5 text-xs text-gray-400">
                共 {models.length} 个 · 已启用 {models.filter((m) => m.is_enabled).length} 个 · 点击星标设为前端默认
              </p>
            </div>
            <button onClick={() => loadModels(tab)} className="btn-ghost" disabled={loadingModels}>
              <RefreshCw className={`h-3.5 w-3.5 ${loadingModels ? 'animate-spin' : ''}`} />
              刷新
            </button>
          </div>

          {loadingModels ? (
            <div className="flex h-56 items-center justify-center text-sm text-gray-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> 加载中…
            </div>
          ) : models.length === 0 ? (
            <div className="flex h-56 flex-col items-center justify-center text-center">
              <AlertCircle className="h-8 w-8 text-gray-300" />
              <p className="mt-3 text-sm font-medium text-gray-900">还没有识别到{MODALITY_LABEL[tab]}模型</p>
              <p className="mt-1 text-xs text-gray-400">在左侧填写该模态的 API Key 并保存，系统会自动拉取可用模型</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-left text-xs text-gray-400">
                    <th className="px-3 py-3">模型</th>
                    <th className="px-3 py-3">Model ID</th>
                    <th className="px-3 py-3">状态</th>
                    <th className="px-3 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {models.map((m) => {
                    const isDefault = m.model_id === defaultModel
                    return (
                      <tr key={m.id} className="border-b border-gray-200 transition hover:bg-gray-50/70">
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-gray-800">{m.display_name || m.model_id}</span>
                            {isDefault && (
                              <span className="rounded-md bg-gray-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                前端默认
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-gray-400">{m.model_id}</td>
                        <td className="px-3 py-3">
                          <span
                            className={`rounded-md px-2 py-0.5 text-xs ${
                              m.is_enabled ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-100 text-gray-400'
                            }`}
                          >
                            {m.is_enabled ? '启用' : '停用'}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex justify-end gap-1">
                            <button
                              onClick={() => setAsDefault(m)}
                              disabled={!m.is_enabled || isDefault}
                              title={isDefault ? '已是默认' : '设为前端默认模型'}
                              className={`rounded-lg p-1.5 transition disabled:opacity-30 ${
                                isDefault
                                  ? 'text-amber-500'
                                  : 'text-gray-500 hover:bg-amber-50 hover:text-amber-600'
                              }`}
                            >
                              <Star className={`h-4 w-4 ${isDefault ? 'fill-amber-500' : ''}`} />
                            </button>
                            <button
                              onClick={() => toggleModel(m)}
                              title={m.is_enabled ? '停用（前端不再出现）' : '启用'}
                              className="rounded-lg p-1.5 text-gray-500 transition hover:bg-gray-100 hover:text-gray-900"
                            >
                              <Power className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  )
}
