// 线上 agnes.ts · 改造前版本备份（base URL 为已过期的 api.agnes-ai.cn）
// 用途：本次改造前的原始状态；新版见 functions/_shared/agnes.ts

import { getSecret } from './secrets.ts';

const BASE = Deno.env.get('AGNES_API_BASE') ?? 'https://api.agnes-ai.cn/v1';
const TEXT_MODEL = Deno.env.get('AGNES_TEXT_MODEL') ?? 'agnes-2.0-flash';
const IMAGE_MODEL = Deno.env.get('AGNES_IMAGE_MODEL') ?? 'agnes-image-2.1-flash';
const VIDEO_MODEL = Deno.env.get('AGNES_VIDEO_MODEL') ?? 'agnes-video-v2.0';
const MOCK = (Deno.env.get('AGNES_MOCK') ?? 'false') === 'true';
const POLL_BASE = BASE.replace(/[/]v1[/]?$/, '');
const VIDEO_DIMS: Record<string, { width: number; height: number }> = {
  '480p': { width: 832, height: 448 },
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
};

let _key: string | null = null;
async function key(): Promise<string> {
  if (_key) return _key;
  _key = await getSecret('AGNES_API_KEY');
  if (!_key) throw new Error('AGNES_API_KEY 未配置');
  return _key;
}
async function headers(): Promise<Record<string, string>> {
  return { Authorization: `Bearer ${await key()}`, 'Content-Type': 'application/json' };
}

export async function chatText(prompt: string, model?: string): Promise<string> {
  if (MOCK) return `[MOCK] 这是针对「${prompt.slice(0, 30)}…」的示例回复。`;
  const useModel = model && model.trim() ? model.trim() : TEXT_MODEL;
  const r = await fetch(`${BASE}/chat/completions`, { method: 'POST', headers: await headers(), body: JSON.stringify({ model: useModel, messages: [{ role: 'user', content: prompt }], stream: false }) });
  if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error(`Agnes chat ${r.status}: ${t.slice(0, 200)}`); }
  const j = await r.json();
  return j.choices?.[0]?.message?.content ?? '';
}

export async function generateImage(opts: { model: string; prompt: string; ratio: string; resolution: string; count: number }): Promise<string[]> {
  if (MOCK) return Array.from({ length: opts.count }, (_, i) => `https://placehold.co/1024x1024?text=agnes+${opts.resolution}+${i + 1}`);
  const urls: string[] = [];
  const model = opts.model || IMAGE_MODEL;
  const h = await headers();
  for (let i = 0; i < opts.count; i++) {
    const r = await fetch(`${BASE}/images/generations`, { method: 'POST', headers: h, body: JSON.stringify({ model, prompt: opts.prompt, size: opts.resolution, ratio: opts.ratio, n: 1 }) });
    if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error(`Agnes image ${r.status}: ${t.slice(0, 200)}`); }
    const j = await r.json();
    const u = j.data?.[0]?.url ?? j.url;
    if (!u) throw new Error('Agnes image 返回缺少 url');
    urls.push(u);
  }
  return urls;
}

export async function createVideo(opts: { model: string; prompt: string; resolution: string; duration: number; negative?: string }): Promise<{ id: string }> {
  if (MOCK) return { id: `mock-video-${Date.now()}` };
  const d = VIDEO_DIMS[opts.resolution] ?? VIDEO_DIMS['480p'];
  const target = Math.max(1, Math.round(opts.duration * 24));
  const n = Math.round((target - 1) / 8);
  const numFrames = 8 * n + 1;
  const r = await fetch(`${BASE}/videos`, { method: 'POST', headers: await headers(), body: JSON.stringify({ model: opts.model || VIDEO_MODEL, prompt: opts.prompt, height: d.height, width: d.width, num_frames: numFrames, frame_rate: 24, negative_prompt: opts.negative ?? '' }) });
  if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error(`Agnes video ${r.status}: ${t.slice(0, 200)}`); }
  const j = await r.json();
  const id = j.video_id ?? j.id ?? j.task_id;
  if (!id) throw new Error('Agnes video 返回缺少 video_id');
  return { id: String(id) };
}

export async function getVideo(id: string): Promise<{ status: string; url?: string; error?: string; progress?: number }> {
  if (MOCK) return { status: 'completed', url: 'https://placehold.co/832x448?text=mock+video' };
  const r = await fetch(`${POLL_BASE}/agnesapi?video_id=${encodeURIComponent(id)}`, { headers: await headers() });
  if (!r.ok) throw new Error(`Agnes video status ${r.status}`);
  const j = await r.json();
  return { status: j.status ?? 'processing', url: j.url ?? j.video_url ?? undefined, error: j.error ?? undefined, progress: typeof j.progress === 'number' ? j.progress : undefined };
}

export async function translateText(text: string): Promise<string> {
  return chatText(`请将下面这段中文提示词翻译成英文。要求：只输出英文译文本身，不要任何解释、引号、前缀或后缀。\n\n${text}`);
}

export async function polishText(text: string): Promise<string> {
  return chatText(`请把下面这段提示词润色/优化成更适合 AI 图像或视频生成的高质量英文提示词。要求：补充主体、场景、风格、光照、构图、细节与质量描述；只输出优化后的提示词本身，不要任何解释、引号、前缀或后缀。\n\n原文：${text}`);
}
