import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowUp, Sparkles, Copy, Check } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { invoke } from '../lib/api'
import { loadModels, toSelectOptions } from '../lib/models'
import Select from '../components/Select'

interface Msg {
  role: 'user' | 'assistant'
  content: string
}

const EXAMPLES = ['帮我写一段产品介绍文案', '用通俗的话解释什么是向量数据库', '给这次周会列一个提纲']

export default function Chat() {
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [model, setModel] = useState('')
  const [modelOptions, setModelOptions] = useState<{ value: string; label: string; desc?: string }[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState<number | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  /** 复制单条助手回复（纯前端交互，不影响会话状态）。 */
  async function copy(text: string, index: number) {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // 剪贴板不可用时退回选中文本的方式，保证功能仍可用
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    setCopied(index)
    window.setTimeout(() => setCopied((c) => (c === index ? null : c)), 1600)
  }

  useEffect(() => {
    loadHistory()
  }, [])

  // 模型列表由后台配置，只加载 text 类型，不会出现图片/视频模型
  useEffect(() => {
    let alive = true
    loadModels('text').then((r) => {
      if (!alive) return
      setModelOptions(toSelectOptions(r.models))
      setModel((cur) => cur || r.defaultModel)
    })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  async function loadHistory() {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const uid = session?.user?.id
    if (!uid) return
    const { data } = await supabase
      .from('generation_records')
      .select('prompt, result_text, created_at')
      .eq('user_id', uid)
      .eq('type', 'text')
      .not('result_text', 'is', null)
      .order('created_at', { ascending: true })
      .limit(100)
    const msgs: Msg[] = []
    for (const r of data ?? []) {
      msgs.push({ role: 'user', content: r.prompt })
      if (r.result_text) msgs.push({ role: 'assistant', content: r.result_text })
    }
    setMessages(msgs)
  }

  async function send() {
    const text = input.trim()
    if (!text || loading) return
    setError('')
    setMessages((m) => [...m, { role: 'user', content: text }])
    setInput('')
    setLoading(true)
    try {
      const res = await invoke<{ text: string }>('chat', { prompt: text, model })
      setMessages((m) => [...m, { role: 'assistant', content: res.text }])
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', content: `⚠️ ${(e as Error).message}` }])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col px-2">
      {/* 消息列表 */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto py-4">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center">
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-gray-900 to-gray-700 shadow-xl shadow-black/20"
            >
              <Sparkles className="h-8 w-8 text-white" />
            </motion.div>
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 }}
              className="mt-5 text-xl font-semibold tracking-tight text-gray-900"
            >
              有什么可以帮你的？
            </motion.p>
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.25 }}
              className="mt-1 text-base text-gray-400"
            >
              输入问题开始对话
            </motion.p>
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35 }}
              className="mt-7 flex flex-wrap justify-center gap-2 px-4"
            >
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  onClick={() => setInput(ex)}
                  className="rounded-full border border-gray-200 bg-white/70 px-3.5 py-1.5 text-xs text-gray-500 transition hover:border-gray-300 hover:bg-gray-50 hover:text-gray-900"
                >
                  {ex}
                </button>
              ))}
            </motion.div>
          </div>
        )}

        <AnimatePresence initial={false}>
          {messages.map((m, i) =>
            m.role === 'user' ? (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                className="flex justify-end"
              >
                <div className="max-w-[80%] whitespace-pre-wrap rounded-3xl rounded-br-lg bg-gradient-to-br from-gray-900 to-gray-800 px-4 py-3 text-base leading-relaxed text-white shadow-md shadow-black/10">
                  {m.content}
                </div>
              </motion.div>
            ) : (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                className="group/msg flex gap-3"
              >
                <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gray-900 to-gray-700">
                  <Sparkles className="h-4 w-4 text-white" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="rounded-2xl rounded-tl-sm border border-gray-200/70 bg-gray-50/70 px-4 py-3">
                    <div className="whitespace-pre-wrap text-base leading-8 text-gray-800">{m.content}</div>
                  </div>
                  <div className="mt-1.5 flex h-5 items-center gap-2 opacity-0 transition-opacity duration-200 group-hover/msg:opacity-100">
                    <button
                      onClick={() => copy(m.content, i)}
                      className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-gray-400 transition hover:bg-gray-100 hover:text-gray-900"
                      title="复制内容"
                    >
                      {copied === i ? (
                        <>
                          <Check className="h-3 w-3" />
                          已复制
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          复制
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </motion.div>
            ),
          )}
        </AnimatePresence>

        {loading && (
          <div className="flex gap-3">
            <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gray-900 to-gray-700">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <div className="flex items-center gap-1.5 py-3">
              <span className="h-2 w-2 animate-bounce rounded-full bg-gray-400" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-gray-400 [animation-delay:.15s]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-gray-400 [animation-delay:.3s]" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* 输入区 */}
      <div className="pb-3">
        {/* 模型选择 */}
        <div className="mb-2 flex items-center gap-2 px-1">
          <span className="shrink-0 text-xs text-gray-400">模型</span>
          <Select
            value={model}
            onChange={setModel}
            disabled={loading || modelOptions.length === 0}
            options={modelOptions}
            placeholder={modelOptions.length === 0 ? '暂无可用模型' : '请选择'}
            className="max-w-[260px]"
          />
        </div>
        {error && (
          <p className="mb-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>
        )}
        <div className="rounded-[28px] border border-gray-200/80 bg-white/80 px-2.5 py-1.5 shadow-lg shadow-gray-900/5 backdrop-blur transition focus-within:border-gray-300 focus-within:ring-4 focus-within:ring-gray-900/5">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
            rows={2}
            placeholder="输入消息…"
            className="w-full resize-none bg-transparent px-1.5 py-1.5 text-base text-gray-900 outline-none placeholder:text-gray-400"
          />
          <div className="flex items-center justify-end px-1 pb-0.5 pt-0.5">
            <button
              onClick={send}
              disabled={!input.trim() || loading}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-gray-900 to-gray-700 text-white shadow-md shadow-black/20 transition hover:shadow-lg disabled:opacity-30"
              title="发送"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
        </div>
        <p className="mt-1.5 text-center text-xs text-gray-400">Enter 发送，Shift+Enter 换行</p>
      </div>
    </div>
  )
}
