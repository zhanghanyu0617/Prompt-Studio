import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowUp, Sparkles, Copy, Check, Lightbulb, PenLine, ListChecks } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { invoke } from '../lib/api'
import { loadModels, toSelectOptions } from '../lib/models'
import Select from '../components/Select'
import ShinyText from '../components/ui/ShinyText'

interface Msg {
  role: 'user' | 'assistant'
  content: string
}

const EXAMPLES = [
  { text: '帮我写一段产品介绍文案', icon: PenLine },
  { text: '用通俗的话解释什么是向量数据库', icon: Lightbulb },
  { text: '给这次周会列一个提纲', icon: ListChecks },
]

const EASE = [0.22, 1, 0.36, 1] as const

export default function Chat() {
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [model, setModel] = useState('')
  const [modelOptions, setModelOptions] = useState<{ value: string; label: string; desc?: string }[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState<number | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const reduce = useReducedMotion()

  async function copy(text: string, index: number) {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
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
    bottomRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'end' })
  }, [messages, loading, reduce])

  // 输入框随内容长高（最多 5 行），避免长段落只显示两行
  useEffect(() => {
    const el = taRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`
  }, [input])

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
      setError((e as Error).message)
      setMessages((m) => [...m, { role: 'assistant', content: `⚠️ ${(e as Error).message}` }])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-3 sm:px-6">
        {/* 消息区 */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pb-4 pt-4 sm:space-y-5 sm:pt-6">
          {messages.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center px-2 text-center">
              <motion.div
                initial={reduce ? false : { opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.55, ease: EASE }}
                className="relative"
              >
                <div className="absolute inset-0 -z-10 rounded-[26px] bg-zinc-900/20 blur-2xl" />
                <div className="brand-tile h-16 w-16 !rounded-[22px]">
                  <Sparkles className="h-7 w-7" />
                </div>
              </motion.div>

              <motion.h2
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1, duration: 0.4 }}
                className="mt-5 text-[21px] font-semibold tracking-tight text-zinc-900 sm:text-[24px]"
              >
                <ShinyText>有什么可以帮你的？</ShinyText>
              </motion.h2>
              <p className="mt-1.5 text-[12.5px] text-zinc-400">选一个开头，或者直接说你想做什么</p>

              <div className="mt-6 grid w-full max-w-xl gap-2 sm:grid-cols-3">
                {EXAMPLES.map(({ text, icon: Icon }, i) => (
                  <motion.button
                    key={text}
                    initial={reduce ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.18 + i * 0.06, duration: 0.4, ease: EASE }}
                    onClick={() => setInput(text)}
                    className="surface surface-hover group flex min-h-[56px] items-center gap-2.5 p-3 text-left"
                  >
                    <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400 transition group-hover:text-zinc-700" />
                    <span className="text-[11.5px] leading-relaxed text-zinc-500 transition group-hover:text-zinc-800">
                      {text}
                    </span>
                  </motion.button>
                ))}
              </div>
            </div>
          )}

          <AnimatePresence initial={false}>
            {messages.map((m, i) =>
              m.role === 'user' ? (
                <motion.div
                  key={i}
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, ease: EASE }}
                  className="flex justify-end"
                >
                  <div className="max-w-[86%] whitespace-pre-wrap rounded-[20px] rounded-br-md bg-zinc-900 px-4 py-2.5 text-[14px] leading-relaxed text-white shadow-[0_10px_24px_-16px_rgba(9,9,11,0.6)] sm:text-[14.5px]">
                    {m.content}
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key={i}
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, ease: EASE }}
                  className="group/msg flex gap-2.5 sm:gap-3"
                >
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 ring-1 ring-inset ring-zinc-200/70">
                    <Sparkles className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="whitespace-pre-wrap text-[14px] leading-[1.85] text-zinc-800 sm:text-[14.5px]">
                      {m.content}
                    </div>
                    <div className="mt-1 flex h-6 items-center gap-2 opacity-100 transition-opacity sm:opacity-0 sm:group-hover/msg:opacity-100">
                      <button
                        onClick={() => copy(m.content, i)}
                        className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[10.5px] text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
                        title="复制内容"
                      >
                        {copied === i ? (
                          <>
                            <Check className="h-3 w-3" /> 已复制
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> 复制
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
            <div className="flex gap-2.5 sm:gap-3">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 ring-1 ring-inset ring-zinc-200/70">
                <Sparkles className="h-3.5 w-3.5 animate-pulse" />
              </div>
              <div className="flex items-center gap-1.5 py-2">
                {[0, 1, 2].map((i) => (
                  <motion.span
                    key={i}
                    className="h-1.5 w-1.5 rounded-full bg-zinc-400"
                    animate={reduce ? {} : { opacity: [0.3, 1, 0.3], y: [0, -2, 0] }}
                    transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }}
                  />
                ))}
                <span className="ml-1.5 text-[11px] text-zinc-400">正在思考</span>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* 输入区 */}
        <div className="shrink-0 pb-3 sm:pb-4">
          {error && (
            <p className="mb-2 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-[11.5px] text-red-600">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2 pb-1.5">
            <Select
              value={model}
              onChange={setModel}
              disabled={loading || modelOptions.length === 0}
              options={modelOptions}
              placeholder={modelOptions.length === 0 ? '暂无可用模型' : '请选择模型'}
              className="max-w-[240px]"
            />
            <span className="ml-auto hidden text-[10.5px] text-zinc-400 sm:block">
              Enter 发送 · Shift+Enter 换行
            </span>
          </div>

          <div className="surface !rounded-[22px] p-1.5 shadow-[0_12px_32px_-20px_rgba(9,9,11,0.4)] transition-shadow focus-within:shadow-[0_16px_40px_-20px_rgba(9,9,11,0.45)]">
            <textarea
              ref={taRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  send()
                }
              }}
              rows={1}
              placeholder="输入消息…"
              className="max-h-[132px] w-full resize-none bg-transparent px-3 py-2.5 text-[14px] leading-relaxed text-zinc-900 outline-none placeholder:text-zinc-400 sm:text-[14.5px]"
            />
            <div className="flex items-center justify-between gap-2 px-1 pb-0.5">
              <span className="pl-2 text-[10.5px] text-zinc-300">AI 也会出错，请核对重要信息</span>
              <button
                onClick={send}
                disabled={!input.trim() || loading}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-900 text-white shadow-[0_8px_18px_-10px_rgba(9,9,11,0.7)] transition hover:bg-zinc-800 active:scale-95 disabled:opacity-25"
                title="发送"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            </div>
          </div>
          <p className="mt-1.5 text-center text-[10px] text-zinc-300 sm:hidden">
            Enter 发送 · Shift+Enter 换行
          </p>
        </div>
      </div>
    </div>
  )
}
