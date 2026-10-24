import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Loader2,
  MailCheck,
  RefreshCw,
  Save,
  Wallet,
  XCircle,
} from 'lucide-react'
import { invokeGet, invokeHttp } from '../../lib/api'

interface Payment {
  id: string
  order_id: string
  user_id: string
  amount: number
  status: string
  gateway_txn_id: string | null
  created_at: string
}

/** 网关连通性诊断结果（后端 payment-config 返回） */
interface Probe {
  level: 'ok' | 'warn' | 'error'
  summary: string
  detail: string
  http_status?: number
  elapsed_ms?: number
  body_head?: string
}

interface ConfigItem {
  value: string
  is_set: boolean
}
type ConfigMap = Record<string, ConfigItem>

const STATUS = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待支付' },
  { key: 'success', label: '成功' },
  { key: 'failed', label: '失败' },
]

/**
 * 支付网关配置项。
 *
 * 之所以做成可编辑的表单而不是写死在代码里：支付网关是会换的（停运、
 * 跑路、换域名都常见），换一次就不该再走「改代码 → 提交 → 等构建」这一趟。
 */
const FIELDS: {
  key: string
  label: string
  hint: string
  placeholder: string
  secret?: boolean
}[] = [
  {
    key: 'PAY_MAPI_URL',
    label: '接口地址',
    hint: '网关的下单接口，通常形如 https://xxx.com/mapi.php',
    placeholder: 'https://…/mapi.php',
  },
  {
    key: 'PAY_MERCHANT_ID',
    label: '商户号 PID',
    hint: '网关后台给你的商户编号',
    placeholder: '例如 1001',
  },
  {
    key: 'PAY_MERCHANT_KEY',
    label: '商户密钥',
    hint: '留空表示不修改，已配置的密钥不会回填明文',
    placeholder: '不修改则留空',
    secret: true,
  },
  {
    key: 'PUBLIC_SITE_URL',
    label: '站点地址',
    hint: '支付完成后的回跳地址',
    placeholder: 'https://你的域名',
  },
]

function ProbeBadge({ probe }: { probe: Probe | null }) {
  if (!probe) return null
  const map = {
    ok: { Icon: CheckCircle2, cls: 'bg-emerald-50 text-emerald-600', text: '网关正常' },
    warn: { Icon: AlertTriangle, cls: 'bg-amber-50 text-amber-600', text: '需要注意' },
    error: { Icon: XCircle, cls: 'bg-red-50 text-red-600', text: '网关异常' },
  } as const
  const { Icon, cls, text } = map[probe.level]
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium ${cls}`}>
      <Icon className="h-3.5 w-3.5" />
      {text}
    </span>
  )
}

export default function Payments() {
  const [payments, setPayments] = useState<Payment[]>([])
  const [status, setStatus] = useState('all')
  const [error, setError] = useState('')

  // —— 支付网关配置 ——
  const [config, setConfig] = useState<ConfigMap>({})
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [probe, setProbe] = useState<Probe | null>(null)
  const [loadingCfg, setLoadingCfg] = useState(true)
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')

  // —— 开通方式（在线支付开关 + 联系邮箱）——
  const [payEnabled, setPayEnabled] = useState(false)
  const [contactEmail, setContactEmail] = useState('3766253251@qq.com')
  const [savingMode, setSavingMode] = useState(false)

  useEffect(() => {
    loadPayments(status)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  useEffect(() => {
    loadConfig()
    loadSiteConfig()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** 读取「开通方式」（公开接口，管理员读到的和用户端一致）。 */
  async function loadSiteConfig() {
    try {
      const s = await invokeGet<{ payments_enabled: boolean; contact_email: string }>('site-config')
      setPayEnabled(!!s.payments_enabled)
      if (s.contact_email) setContactEmail(s.contact_email)
    } catch {
      /* 读不到就保持默认：关闭支付 + 兜底邮箱 */
    }
  }

  async function loadPayments(s: string) {
    try {
      const r = await invokeGet<{ payments: Payment[] }>('admin-payments', { status: s })
      setPayments(r.payments ?? [])
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function loadConfig() {
    setLoadingCfg(true)
    setError('')
    try {
      const r = await invokeGet<{ config: ConfigMap; probe: Probe; suggested_site_url: string }>('payment-config')
      setConfig(r.config ?? {})
      setProbe(r.probe ?? null)
      const d: Record<string, string> = {}
      for (const f of FIELDS) {
        // 密钥不回填：后端返回的是脱敏值，回填后再提交会把 **** 写成真密钥
        d[f.key] = f.secret ? '' : (r.config?.[f.key]?.value ?? '')
      }
      if (!d.PUBLIC_SITE_URL && r.suggested_site_url) d.PUBLIC_SITE_URL = r.suggested_site_url
      setDraft(d)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoadingCfg(false)
    }
  }

  async function testConn() {
    setTesting(true)
    setError('')
    setNotice('')
    try {
      const r = await invokeHttp<{ probe: Probe }>('payment-config', {
        method: 'POST',
        query: { action: 'test' },
      })
      setProbe(r.probe)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setTesting(false)
    }
  }

  async function save() {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const body: Record<string, unknown> = {}
      for (const f of FIELDS) {
        const v = (draft[f.key] ?? '').trim()
        if (f.secret && !v) continue // 留空 = 不改
        body[f.key] = v
      }
      if (Object.keys(body).length === 0) {
        setError('没有需要保存的改动')
        return
      }
      const r = await invokeHttp<{ updated: string[]; probe: Probe | null }>('payment-config', {
        method: 'PATCH',
        body,
      })
      if (r.probe) setProbe(r.probe)
      // 重新拉一次配置，让「已配置」标记与脱敏后的密钥同步刷新
      await loadConfig()
      setNotice(`已保存 ${r.updated.length} 项配置，配置立即生效`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  /** 保存「开通方式」：是否开放在线支付 + 联系邮箱。 */
  async function saveMode() {
    setSavingMode(true)
    setError('')
    setNotice('')
    try {
      const email = contactEmail.trim()
      if (!email) {
        setError('联系邮箱不能为空')
        return
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setError('联系邮箱格式不对，请检查')
        return
      }
      const r = await invokeHttp<{ updated: string[]; payments_enabled: boolean; contact_email: string }>(
        'site-config',
        { method: 'PATCH', body: { payments_enabled: payEnabled, contact_email: email } },
      )
      setPayEnabled(!!r.payments_enabled)
      setContactEmail(r.contact_email || email)
      setNotice(
        r.payments_enabled
          ? '已开放在线支付，用户端立即恢复下单流程'
          : '已切换为「联系管理员开通」，用户端下单入口已关闭',
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSavingMode(false)
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
    >
      <h1 className="text-3xl font-bold tracking-tight text-gray-900">订单与支付</h1>
      <p className="mt-1 text-sm text-gray-500">配置支付网关，并查看所有支付流水</p>

      {/* ——— 开通方式 ——— */}
      <div className="card mt-5 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-900">
              <Wallet className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight text-gray-900">开通方式</h2>
              <p className="mt-0.5 text-[11px] leading-relaxed text-gray-400">
                决定用户在「我的」页面点升级时看到什么 —— 下单二维码，还是联系你的方式
              </p>
            </div>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium ${
              payEnabled ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
            }`}
          >
            {payEnabled ? <CreditCard className="h-3.5 w-3.5" /> : <MailCheck className="h-3.5 w-3.5" />}
            {payEnabled ? '在线支付' : '联系管理员'}
          </span>
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {(
            [
              {
                on: false,
                Icon: MailCheck,
                title: '仅联系管理员',
                desc: '点升级直接弹出你的邮箱，人工核对后开通',
              },
              {
                on: true,
                Icon: CreditCard,
                title: '开放在线支付',
                desc: '走下方网关配置自动下单，需网关确实可用',
              },
            ] as const
          ).map((opt) => {
            const active = payEnabled === opt.on
            return (
              <button
                key={opt.title}
                onClick={() => setPayEnabled(opt.on)}
                className={`relative flex items-start gap-2.5 rounded-xl border p-3.5 text-left transition ${
                  active
                    ? 'border-gray-900 bg-gray-50/70 ring-1 ring-gray-900'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <opt.Icon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-gray-900' : 'text-gray-400'}`} />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-gray-900">{opt.title}</span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-gray-400">{opt.desc}</span>
                </span>
                {active && <CheckCircle2 className="absolute right-2.5 top-2.5 h-3.5 w-3.5 text-gray-900" />}
              </button>
            )
          })}
        </div>

        <div className="mt-4">
          <label className="mb-1.5 block text-xs font-medium text-gray-500">联系邮箱（用户端展示）</label>
          <input
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            placeholder="3766253251@qq.com"
            className="input font-mono text-xs"
          />
          <p className="mt-1 text-[10px] leading-relaxed text-gray-400">
            关闭在线支付时，用户点「升级」会看到这个邮箱，支持一键复制和直接发邮件
          </p>
        </div>

        <div className="mt-4">
          <button onClick={saveMode} disabled={savingMode || saving} className="btn-primary">
            {savingMode ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {savingMode ? '保存中…' : '保存开通方式'}
          </button>
        </div>

        {!payEnabled && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-[11px] leading-relaxed text-amber-700">
            当前未开放在线支付：用户端不会发起任何下单请求，下方网关配置只影响「测试连接」，不影响用户。
            接上可用网关后，把这里切到「开放在线支付」即可恢复，无需重新发版。
          </p>
        )}
      </div>

      {/* ——— 支付网关配置 ——— */}
      <div className="card mt-5 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-900">
              <CreditCard className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight text-gray-900">支付网关</h2>
              <p className="mt-0.5 text-[11px] leading-relaxed text-gray-400">
                换网关只需改下面的地址、商户号和密钥，保存即生效，无需改代码
              </p>
            </div>
          </div>
          <ProbeBadge probe={probe} />
        </div>

        {loadingCfg ? (
          <div className="mt-4 flex items-center gap-2 text-xs text-gray-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> 正在读取配置并检测网关…
          </div>
        ) : (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {FIELDS.map((f) => (
                <div key={f.key}>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-gray-500">
                    {f.label}
                    {config[f.key]?.is_set && !f.secret && (
                      <span className="rounded bg-emerald-50 px-1 text-[10px] text-emerald-600">已配置</span>
                    )}
                    {config[f.key]?.is_set && f.secret && (
                      <span className="rounded bg-emerald-50 px-1 text-[10px] text-emerald-600">
                        已配置 {config[f.key]?.value}
                      </span>
                    )}
                  </label>
                  <input
                    value={draft[f.key] ?? ''}
                    onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                    placeholder={f.placeholder}
                    className="input font-mono text-xs"
                  />
                  <p className="mt-1 text-[10px] leading-relaxed text-gray-400">{f.hint}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={save} disabled={saving || testing} className="btn-primary">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {saving ? '保存中…' : '保存配置'}
              </button>
              <button
                onClick={testConn}
                disabled={testing || saving}
                className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600 transition hover:border-gray-300 hover:text-gray-900 disabled:opacity-50"
              >
                {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                {testing ? '检测中…' : '测试连接'}
              </button>
            </div>

            {notice && (
              <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                {notice}
              </p>
            )}

            {probe && (
              <div
                className={`mt-3 rounded-lg border px-3 py-2.5 ${
                  probe.level === 'ok'
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : probe.level === 'warn'
                      ? 'border-amber-200 bg-amber-50/60'
                      : 'border-red-200 bg-red-50/60'
                }`}
              >
                <p
                  className={`text-xs font-medium ${
                    probe.level === 'ok' ? 'text-emerald-700' : probe.level === 'warn' ? 'text-amber-700' : 'text-red-700'
                  }`}
                >
                  {probe.summary}
                  {typeof probe.http_status === 'number' && (
                    <span className="ml-1.5 font-normal opacity-70">
                      HTTP {probe.http_status}
                      {typeof probe.elapsed_ms === 'number' ? ` · ${probe.elapsed_ms}ms` : ''}
                    </span>
                  )}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-gray-500">{probe.detail}</p>
                {probe.body_head && (
                  <p className="mt-1.5 break-all rounded bg-white/70 px-2 py-1 font-mono text-[10px] text-gray-400">
                    {probe.body_head}
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ——— 支付流水 ——— */}
      <h2 className="mt-7 text-sm font-semibold tracking-tight text-gray-900">支付流水</h2>
      <div className="mt-3 flex gap-2">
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

      {error && <p className="mb-4 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}

      <div className="card mt-3 overflow-x-auto">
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
