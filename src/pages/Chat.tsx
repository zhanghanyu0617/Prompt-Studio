import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Languages, Wand2, Sparkles } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { invoke } from '../lib/api'

interface Msg {
  role: 'user' | 'assistant'
  content: string
  tag?: 'translate' | 'polish'
}

export default function Chat() {
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [toolLoading, setToolLoading] = useState<'translate' | 'polish' | null>(null)
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    loadHistory()
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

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
      const res = await invoke<{ text: string }>('chat', { prompt: text })
      setMessages((m) => [...m, { role: 'assistant', content: res.text }])
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', content: `⚠️ ${(e as Error).message}` }])
    } finally {
      setLoading(false)
    }
  }

  async function translate() {
    const text = input.trim()
    if (!text || toolLoading) return
    setError('')
    setToolLoading('translate')
    try {
      const res = await invoke<{ translated: string }>('translate', { text })
      setMessages((m) => [...m, { role: 'assistant', content: res.translated, tag: 'translate' }])
      setInput(res.translated)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setToolLoading(null)
    }
  }

  async function polish() {
    const text = input.trim()
    if (!text || toolLoading) return
    setError('')
    setToolLoading('polish')
    try {
      const res = await invoke<{ polished: string }>('polish', { text })
      setMessages((m) => [...m, { role: 'assistant', content: res.polished, tag: 'polish' }])
      setInput(res.polished)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setToolLoading(null)
    }
  }

  return (
    <div className="mx-auto flex h-[calc(100vh-7rem)] max-w-3xl flex-col">
      {/* 消息列表 */}
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-2 py-4">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-100">
              <Sparkles className="h-7 w-7 text-gray-600" />
            </div>
            <p className="mt-4 text-lg font-medium text-gray-900">有什么可以帮你的？</p>
            <p className="mt-1 text-sm text-gray-400">输入问题开始对话</p>
          </div>
        )}

        {messages.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="flex justify-end">
              <div className="max-w-[80%] whitespace-pre-wrap rounded-3xl bg-gray-100 px-4 py-2.5 text-sm leading-relaxed text-gray-900">
                {m.content}
              </div>
            </div>
          ) : (
            <div key={i} className="flex gap-3">
              <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-100">
                <Sparkles className="h-4 w-4 text-gray-600" />
              </div>
              <div className="min-w-0 flex-1">
                {m.tag && (
                  <span
                    className={`mb-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      m.tag === 'translate' ? 'bg-sky-50 text-sky-600' : 'bg-amber-50 text-amber-600'
                    }`}
                  >
                    {m.tag === 'translate' ? '翻译' : '润色'}
                  </span>
                )}
                <div className="whitespace-pre-wrap text-sm leading-7 text-gray-800">{m.content}</div>
              </div>
            </div>
          ),
        )}

        {loading && (
          <div className="flex gap-3">
            <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-100">
              <Sparkles className="h-4 w-4 text-gray-600" />
            </div>
            <div className="flex items-center gap-1.5 py-3">
              <span className="h-2 w-2 animate-bounce rounded-full bg-gray-300" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-gray-300 [animation-delay:.15s]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-gray-300 [animation-delay:.3s]" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* 输入区 */}
      <div className="px-2 pb-2">
        {error && (
          <p className="mb-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>
        )}
        <div className="rounded-[28px] border border-gray-200 bg-[#f7f7f7] p-2">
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
            className="w-full resize-none bg-transparent px-2 py-1.5 text-sm text-gray-900 outline-none placeholder:text-gray-400"
          />
          <div className="flex items-center justify-between px-1 pb-0.5 pt-1">
            <div className="flex gap-1.5">
              <button
                onClick={translate}
                disabled={!input.trim() || !!toolLoading}
                className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs text-gray-500 transition hover:bg-gray-200 hover:text-gray-900 disabled:opacity-40"
                title="翻译成英文（扣 5 次）"
              >
                <Languages className="h-4 w-4" />
                {toolLoading === 'translate' ? '翻译中…' : '翻译'}
              </button>
              <button
                onClick={polish}
                disabled={!input.trim() || !!toolLoading}
                className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs text-gray-500 transition hover:bg-gray-200 hover:text-gray-900 disabled:opacity-40"
                title="润色/优化提示词（扣 5 次）"
              >
                <Wand2 className="h-4 w-4" />
                {toolLoading === 'polish' ? '润色中…' : '润色'}
              </button>
            </div>
            <button
              onClick={send}
              disabled={!input.trim() || loading}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-900 text-white transition hover:bg-gray-700 disabled:opacity-30"
              title="发送"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
        </div>
        <p className="mt-2 text-center text-[11px] text-gray-400">Enter 发送，Shift+Enter 换行 · 翻译 / 润色各扣 5 次文本额度</p>
      </div>
    </div>
  )
}
