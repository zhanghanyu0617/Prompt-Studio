import { useEffect, useMemo, useState } from 'react'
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
  Plus,
  Trash2,
  TimerReset,
  ArrowUp,
  ArrowDown,
  Layers,
  X,
} from 'lucide-react'
import { invokeGet, invokeHttp } from '../../lib/api'
import { clearModelCache } from '../../lib/models'
import { MODALITY_LABEL, type CatalogModel, type Modality, type ProviderRow } from '../../lib/types'

const TABS: { type: Modality; icon: typeof Type; hint: string }[] = [
  { type: 'text', icon: Type, hint: '对话模块使用，接口 /v1/chat/completions' },
  { type: 'image', icon: ImageIcon, hint: '图片模块使用，接口 /v1/images/generations' },
  { type: 'video', icon: Clapperboard, hint: '视频模块使用，接口 /v1/videos' },
]

/** 常用接入点。国内站与国际站的 Key 不通用，切换时记得同步换 Key。 */
const BASE_PRESETS = [
  { value: 'https://api.agnes-ai.cn/v1', label: '国内站 api.agnes-ai.cn' },
  { value: 'https://api.agnes-ai.com/v1', label: '国际站 api.agnes-ai.com' },
]

/** 被跳过的模型，用于在界面上说明「为什么某个模型没出现」。 */
interface SkippedModel {
  model_id: string
  modality: Modality
  source: string
}

/** 号池面板里「正在编辑/新增」的那把 Key。 */
interface KeyDraft {
  /** 为空表示新增，否则是在改这一条 */
  id: string
  label: string
  apiKey: string
  apiBase: string
  priority: string
}

const EMPTY_DRAFT: KeyDraft = { id: '', label: '', apiKey: '', apiBase: '', priority: '' }

export default function Models() {
  const [tab, setTab] = useState<Modality>('text')
  const [providers, setProviders] = useState<ProviderRow[]>([])
  const [models, setModels] = useState<CatalogModel[]>([])
  const [defaultModel, setDefaultModel] = useState<string | null>(null)

  const [showKey, setShowKey] = useState(false)
  /** null = 面板关闭 */
  const [draft, setDraft] = useState<KeyDraft | null>(null)

  const [saving, setSaving] = useState(false)
  const [syncing, setSyncing] = useState(false)
  /** 同步时是否让上游逐个确认模型类型（原来的「深度校验」按钮，合并成同步的一个选项） */
  const [deep, setDeep] = useState(false)
  const [loadingModels, setLoadingModels] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  /** 上一次识别时被判定为「不属于当前模态」而跳过的模型 */
  const [skipped, setSkipped] = useState<SkippedModel[]>([])

  /** 当前模态的号池，按 priority 升序 */
  const pool = useMemo(
    () =>
      providers
        .filter((p) => p.type === tab)
        .slice()
        .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100)),
    [providers, tab],
  )
  const activePool = pool.filter((p) => p.is_active && p.has_key)

  useEffect(() => {
    loadProviders()
  }, [])

  useEffect(() => {
    setDraft(null)
    setSkipped([])
    setShowKey(false)
    loadModels(tab)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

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

  function openAdd() {
    setError('')
    setNotice('')
    setSkipped([])
    setShowKey(false)
    setDraft({ ...EMPTY_DRAFT, apiBase: pool[0]?.api_base || BASE_PRESETS[0].value })
  }

  function openEdit(p: ProviderRow) {
    setError('')
    setNotice('')
    setSkipped([])
    setShowKey(false)
    setDraft({
      id: p.id,
      label: p.label ?? '',
      apiKey: '',
      apiBase: p.api_base || BASE_PRESETS[0].value,
      priority: String(p.priority ?? 100),
    })
  }

  /**
   * 保存一把 Key。
   * - 新增（draft.id 为空）走 `?action=add`，不会覆盖号池里已有的 Key
   * - 编辑（有 id）时留空 api_key 表示「保持原 Key 不变」
   * 后端保存后会自动调上游 /v1/models 识别模型。
   */
  async function saveKey() {
    if (!draft) return
    const isAdd = !draft.id
    if (isAdd && !draft.apiKey.trim()) {
      setError('请填写 API Key')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    setSkipped([])
    const prio = Number(draft.priority)
    const body: Record<string, unknown> = {
      type: tab,
      api_base: draft.apiBase.trim(),
    }
    if (draft.apiKey.trim()) body.api_key = draft.apiKey.trim()
    if (draft.label.trim()) body.label = draft.label.trim()
    if (Number.isFinite(prio) && draft.priority.trim() !== '') body.priority = prio
    if (!isAdd) body.id = draft.id

    try {
      const r = await invokeHttp<{
        discovered: number | null
        upstream_total: number | null
        verified: number
        skipped: SkippedModel[]
        discover_error: string | null
      }>('admin-providers', {
        method: 'POST',
        query: isAdd ? { action: 'add' } : undefined,
        body,
      })
      clearModelCache(tab)
      await loadProviders()
      await loadModels(tab)
      setSkipped(r.skipped ?? [])
      setDraft(null)
      if (r.discover_error) {
        setError(`Key 已保存，但自动识别模型失败：${r.discover_error}`)
      } else {
        const extra =
          r.upstream_total && r.skipped?.length
            ? `（上游共 ${r.upstream_total} 个，其余 ${r.skipped.length} 个未纳入：其它模态或付费）`
            : ''
        setNotice(
          `${isAdd ? '已加入号池' : '已更新'}，识别到 ${r.discovered ?? 0} 个「${MODALITY_LABEL[tab]}」模型${extra}`,
        )
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function patchKey(p: ProviderRow, body: Record<string, unknown>, okMsg?: string) {
    setBusyId(p.id)
    setError('')
    setNotice('')
    try {
      const r = await invokeHttp<{ providers: ProviderRow[] }>('admin-providers', {
        method: 'PATCH',
        body: { id: p.id, ...body },
      })
      // 后端 PATCH 会回传最新列表，直接用，省一次请求
      if (r.providers) setProviders(r.providers)
      else await loadProviders()
      clearModelCache(tab)
      await loadModels(tab)
      if (okMsg) setNotice(okMsg)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyId('')
    }
  }

  async function deleteKey(p: ProviderRow) {
    if (!window.confirm(`确定从号池中删除「${p.label || p.api_key_masked}」吗？此操作不可恢复。`)) return
    setBusyId(p.id)
    setError('')
    setNotice('')
    try {
      const r = await invokeHttp<{ providers: ProviderRow[] }>('admin-providers', {
        method: 'DELETE',
        query: { id: p.id },
      })
      if (r.providers) setProviders(r.providers)
      else await loadProviders()
      clearModelCache(tab)
      await loadModels(tab)
      setNotice(`已删除「${p.label || p.api_key_masked}」`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyId('')
    }
  }

  /**
   * 调整顺序。号池按 priority 升序命中，所以这里直接和相邻那把 Key
   * 交换 priority；两者相同（历史数据）时用 ±10 兜底。
   */
  async function moveKey(index: number, dir: -1 | 1) {
    const a = activePool[index]
    const b = activePool[index + dir]
    if (!a || !b) return
    const pa = a.priority ?? 100
    const pb = b.priority ?? 100
    const [na, nb] = pa === pb ? (dir < 0 ? [pb - 10, pb] : [pb, pb + 10]) : [pb, pa]
    setBusyId(a.id)
    setError('')
    try {
      await invokeHttp('admin-providers', { method: 'PATCH', body: { id: a.id, priority: na } })
      await invokeHttp('admin-providers', { method: 'PATCH', body: { id: b.id, priority: nb } })
      clearModelCache(tab)
      await loadProviders()
      setNotice('顺序已调整')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyId('')
    }
  }

  /**
   * 重新同步上游模型列表（用号池里第一把可用的 Key）。
   *
   * 勾了「深度校验」就让上游逐个确认每个模型的真实类型：更权威，但每个模型
   * 要发一次请求，慢且耗额度，所以默认关闭。两者是同一个动作的两种精度，
   * 不必做成两个按钮 —— 之前并排放着反而让人以为功能重复。
   */
  async function resync() {
    if (syncing) return
    setSyncing(true)
    setError('')
    setNotice('')
    setSkipped([])
    try {
      const query: Record<string, string> = { action: 'sync', type: tab }
      if (deep) query.verify = '1'
      const r = await invokeHttp<{
        discovered: number
        upstream_total: number
        verified: number
        skipped: SkippedModel[]
      }>('admin-providers', { method: 'POST', query })
      clearModelCache(tab)
      await loadProviders()
      await loadModels(tab)
      setSkipped(r.skipped ?? [])

      if (deep) {
        if (r.verified === 0) {
          setError(
            '上游没有确认任何模型的类型（通常是触发了速率限制）。已按命名规则归类，结果不受影响，稍后可再试。',
          )
        } else {
          setNotice(
            `同步完成：${r.verified}/${r.upstream_total} 个模型由上游确认类型，` +
              `当前「${MODALITY_LABEL[tab]}」共 ${r.discovered} 个`,
          )
        }
      } else {
        setNotice(`同步完成，当前共 ${r.discovered} 个「${MODALITY_LABEL[tab]}」模型（上游总计 ${r.upstream_total} 个）`)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSyncing(false)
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

  /** 某把 Key 在号池中的「实际顺序」文案。 */
  function poolBadge(p: ProviderRow, i: number) {
    if (!p.is_active) return { text: '已停用', cls: 'bg-gray-100 text-gray-400' }
    if (!p.has_key) return { text: '无 Key', cls: 'bg-gray-100 text-gray-400' }
    if (p.cooling) {
      const s = p.cooldown_sec ?? 0
      return { text: `限流中 ${s > 0 ? `${s}s` : ''}`, cls: 'bg-amber-50 text-amber-600' }
    }
    return { text: `第 ${i + 1} 顺位`, cls: 'bg-emerald-50 text-emerald-600' }
  }

  /**
   * 取 api_base 的主机名，用于在列表里标出「这把 Key 属于哪个厂商」。
   *
   * 为什么值得单独标出来：轮换只在**同一厂商**内发生（不同厂商的模型名
   * 互不通用，换过去上游也不认识）。所以判断「哪几把 Key 互为备份」，
   * 唯一依据就是厂商是否相同 —— 把主机名摆出来，这件事才看得见。
   */
  function vendorHost(apiBase: string): string {
    try {
      return new URL(apiBase).host
    } catch {
      return apiBase || '未知地址'
    }
  }

  /** 是否 Agnes 官方（决定用哪种颜色标识）。 */
  function isAgnesVendor(apiBase: string): boolean {
    const h = vendorHost(apiBase).toLowerCase()
    return h === 'agnes-ai.cn' || h.endsWith('.agnes-ai.cn') || h === 'agnes-ai.com' || h.endsWith('.agnes-ai.com')
  }

  /** 当前有多少个不同厂商 —— 多于一个时才值得在界面上解释轮换边界。 */
  const vendorCount = useMemo(() => new Set(activePool.map((p) => p.api_base)).size, [activePool])

  /**
   * 「已排除」列表里其实混着两种原因，必须分开说：
   *   1. 模态不符 —— 这个模型是别的类型，被归到对应 Tab 去了；
   *   2. 付费模型 —— 类型是对的，但不在免费白名单里，加了会烧代金券。
   *
   * 以前两种情况都只显示模型自身的模态，于是视频 Tab 里会出现
   * 「agnes-video-2.5 → 视频」这样自相矛盾的一行：明明标着「视频」，
   * 却被算进「非视频模型已排除」。用户当然会问「视频模型你为什么删掉」。
   */
  const paidSkipped = skipped.filter((s) => s.modality === tab).length
  const otherSkipped = skipped.length - paidSkipped
  const skipSummary = [
    otherSkipped > 0 ? `${otherSkipped} 个是其它模态，已归到对应 Tab` : '',
    paidSkipped > 0 ? `${paidSkipped} 个是付费模型，免费额度不覆盖` : '',
  ]
    .filter(Boolean)
    .join('；')

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
    >
      <h1 className="text-3xl font-bold tracking-tight text-gray-900">模型与 API</h1>
      <p className="mt-1 text-sm text-gray-500">
        为文本 / 图片 / 视频分别配置 API Key，填好后自动识别可用模型，并决定前端用哪个
      </p>

      {/* 模态切换：三种能力完全隔离，各自独立的号池与模型列表 */}
      <div className="mt-5 flex gap-2 border-b border-gray-200 pb-3">
        {TABS.map((t) => {
          const active = tab === t.type
          const n = providers.filter((x) => x.type === t.type && x.is_active && x.has_key).length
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
              {n > 0 && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                    active ? 'bg-white/15 text-white' : 'bg-gray-100 text-gray-500'
                  }`}
                >
                  {n}
                </span>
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

      <div className="mt-5 grid gap-5 lg:grid-cols-[420px_1fr]">
        {/* 左：号池 */}
        <div className="card space-y-4 p-5">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-900">
              <Layers className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight text-gray-900">
                {MODALITY_LABEL[tab]} 号池
              </h2>
              <p className="text-[11px] text-gray-400">
                同厂商内按顺序轮换 · 某把 Key 被限流时自动切下一把 · {activePool.length} 把在用
              </p>
            </div>
          </div>

          {/* 多厂商时的轮换边界说明：只在真的配了 ≥2 家时才出现，避免平时打扰 */}
          {vendorCount > 1 && (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 px-3 py-2.5">
              <p className="text-[11px] font-medium text-indigo-700">
                当前有 {vendorCount} 个厂商，轮换只在同一厂商内进行
              </p>
              <p className="mt-0.5 text-[10px] leading-relaxed text-indigo-500">
                每家平台的模型名互不通用，跨厂商换 Key 会被对方拒绝，所以不同厂商的 Key 各管各的、
                互不切换。前端选了哪个模型，就自动用提供该模型的那家厂商的 Key。
              </p>
            </div>
          )}

          {/* Key 列表 */}
          {pool.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-200 px-4 py-8 text-center">
              <KeyRound className="mx-auto h-7 w-7 text-gray-300" />
              <p className="mt-2 text-sm font-medium text-gray-900">还没有配置 Key</p>
              <p className="mt-1 text-xs text-gray-400">添加后自动识别可用模型</p>
            </div>
          ) : (
            <div className="space-y-2">
              {pool.map((p) => {
                // 顺序只在「启用中」的 Key 之间计算，停用的不占用顺位
                const activeIdx = activePool.findIndex((x) => x.id === p.id)
                const badge = poolBadge(p, activeIdx >= 0 ? activeIdx : 0)
                const busy = busyId === p.id
                const isFirst = activeIdx === 0
                const isLast = activeIdx === activePool.length - 1
                return (
                  <div
                    key={p.id}
                    className={`rounded-xl border px-3 py-3 transition ${
                      p.in_use ? 'border-gray-900/15 bg-gray-50/70' : 'border-gray-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-gray-900">
                            {p.label || p.name}
                          </span>
                          <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                            {badge.text}
                          </span>
                        </div>
                        <div className="mt-1 truncate font-mono text-[11px] text-gray-500">
                          {p.has_key ? p.api_key_masked : '（尚未填写 Key）'}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-gray-400">
                          <span
                            className={`rounded px-1 py-px font-mono ${
                              isAgnesVendor(p.api_base)
                                ? 'bg-gray-100 text-gray-500'
                                : 'bg-indigo-50 text-indigo-600'
                            }`}
                            title={`该 Key 的接口地址：${p.api_base}`}
                          >
                            {vendorHost(p.api_base)}
                          </span>
                          <span>优先级 {p.priority ?? 100}</span>
                          <span>模型 {p.model_count} 个</span>
                          {p.last_used_at && (
                            <span>最近使用 {new Date(p.last_used_at).toLocaleTimeString('zh-CN')}</span>
                          )}
                        </div>
                        {p.last_error && (
                          <div className="mt-1 truncate text-[10px] text-amber-600" title={p.last_error}>
                            {p.last_error}
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <div className="flex gap-0.5">
                          <button
                            onClick={() => moveKey(activeIdx, -1)}
                            disabled={!p.in_use || activeIdx <= 0 || !!busyId}
                            title="上移（更优先）"
                            className="rounded-lg p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-900 disabled:opacity-25"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => moveKey(activeIdx, 1)}
                            disabled={!p.in_use || activeIdx < 0 || isLast || !!busyId}
                            title="下移（更靠后）"
                            className="rounded-lg p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-900 disabled:opacity-25"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="flex gap-0.5">
                          <button
                            onClick={() => openEdit(p)}
                            disabled={!!busyId}
                            title="编辑 / 更换 Key"
                            className="rounded-lg p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-900 disabled:opacity-25"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              patchKey(
                                p,
                                { is_active: !p.is_active },
                                p.is_active ? `已停用「${p.label || p.name}」` : `已启用「${p.label || p.name}」`,
                              )
                            }
                            disabled={!!busyId || (!p.has_key && !p.is_active)}
                            title={p.is_active ? '停用（不参与轮换）' : '启用'}
                            className="rounded-lg p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-900 disabled:opacity-25"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Power className={`h-3.5 w-3.5 ${p.is_active ? '' : 'text-gray-300'}`} />
                            )}
                          </button>
                          <button
                            onClick={() => deleteKey(p)}
                            disabled={!!busyId}
                            title="从号池删除"
                            className="rounded-lg p-1 text-gray-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-25"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 冷却中的 Key 给一个手动复位入口 */}
                    {p.cooling && (
                      <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-amber-50 px-2 py-1.5">
                        <span className="text-[10px] text-amber-700">
                          因触发上游限流暂停使用，冷却结束后自动回归
                        </span>
                        <button
                          onClick={() => patchKey(p, { reset_limit: true }, `已解除「${p.label || p.name}」的限流冷却`)}
                          disabled={!!busyId}
                          className="flex shrink-0 items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-700 transition hover:bg-amber-100 disabled:opacity-40"
                        >
                          <TimerReset className="h-3 w-3" />
                          立即恢复
                        </button>
                      </div>
                    )}

                    {isFirst && p.in_use && pool.length > 1 && (
                      <div className="mt-2 text-[10px] text-gray-400">当前优先使用这把 Key</div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {!draft ? (
            <button onClick={openAdd} className="btn-primary w-full">
              <Plus className="h-4 w-4" />
              添加 Key 到号池
            </button>
          ) : (
            /* —— 编辑 / 新增表单 —— */
            <div className="space-y-4 rounded-xl border border-gray-200 bg-gray-50/60 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-900">
                  {draft.id ? '编辑 Key' : '新增 Key'}
                </span>
                <button
                  onClick={() => setDraft(null)}
                  className="rounded-lg p-1 text-gray-400 transition hover:bg-gray-200 hover:text-gray-900"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-500">备注名</label>
                  <input
                    value={draft.label}
                    onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                    placeholder={draft.id ? '如 主号' : '留空自动命名'}
                    className="input text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-gray-500">
                    优先级<span className="ml-1 text-gray-400">（越小越先用）</span>
                  </label>
                  <input
                    value={draft.priority}
                    onChange={(e) => setDraft({ ...draft, priority: e.target.value })}
                    inputMode="numeric"
                    placeholder="自动排到队尾"
                    className="input font-mono text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-500">API Key</label>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={draft.apiKey}
                    onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                    placeholder={draft.id ? '留空则保持原 Key 不变' : 'sk-...'}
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
                  value={draft.apiBase}
                  onChange={(e) => setDraft({ ...draft, apiBase: e.target.value })}
                  className="input font-mono text-xs"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {BASE_PRESETS.map((b) => (
                    <button
                      key={b.value}
                      type="button"
                      onClick={() => setDraft({ ...draft, apiBase: b.value })}
                      className={`rounded-lg border px-2 py-1 text-[11px] transition ${
                        draft.apiBase === b.value
                          ? 'border-gray-900 bg-gray-900 text-white'
                          : 'border-gray-200 text-gray-500 hover:border-gray-300 hover:text-gray-900'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-gray-400">
                  也可以直接填第三方的地址（任意兼容 OpenAI 格式的接口，如中转/聚合平台）。
                  填完后点保存，系统会自动拉取该平台的模型列表。
                  不同厂商的 Key 各成一池、互不切换，前端选中哪个模型就用哪家的 Key。
                </p>
              </div>

              <button
                onClick={saveKey}
                disabled={saving || (!draft.id && !draft.apiKey.trim())}
                className="btn-primary w-full"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {saving ? '识别模型中…' : draft.id ? '保存修改' : '保存并识别模型'}
              </button>
            </div>
          )}

          <div className="space-y-2">
            <button
              onClick={resync}
              disabled={syncing || activePool.length === 0}
              className="btn-ghost w-full"
              title="重新拉取上游模型列表，按命名规则归类（不消耗额外额度）"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? (deep ? '校验中…' : '同步中…') : '同步模型'}
            </button>
            <label
              className={`flex cursor-pointer items-start gap-2 px-1 text-[11px] leading-relaxed ${
                syncing ? 'cursor-not-allowed text-gray-300' : 'text-gray-500'
              }`}
            >
              <input
                type="checkbox"
                checked={deep}
                onChange={(e) => setDeep(e.target.checked)}
                disabled={syncing}
                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-gray-900"
              />
              <span>
                深度校验：让上游逐个确认真实类型
                <span className="text-gray-400">（更准，但慢且耗额度；平时不用勾）</span>
              </span>
            </label>
          </div>

          <p className="flex items-start gap-2 rounded-xl bg-gray-50 px-3 py-2.5 text-[11px] leading-relaxed text-gray-400">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Key 仅保存在服务端，前端只读到脱敏提示。请求按顺序使用号池中的 Key，
              某把被上游限流会立刻切到下一把；全部限流时才进入排队重试。
            </span>
          </p>

          {skipped.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-700">
                <AlertCircle className="h-3.5 w-3.5" />
                本次未纳入 {skipped.length} 个模型
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-amber-600/90">{skipSummary}</p>
              <div className="mt-2 space-y-1">
                {skipped.map((s) => {
                  // 模态和当前 Tab 一致却被排除，只可能是付费模型
                  const isPaid = s.modality === tab
                  return (
                    <div key={s.model_id} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-mono text-amber-800">{s.model_id}</span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 ${
                          isPaid ? 'bg-amber-100 font-medium text-amber-700' : 'bg-white text-gray-500'
                        }`}
                      >
                        {isPaid ? '付费' : MODALITY_LABEL[s.modality]}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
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
              <p className="mt-1 text-xs text-gray-400">在左侧号池里添加该模态的 API Key 并保存，系统会自动拉取可用模型</p>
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
