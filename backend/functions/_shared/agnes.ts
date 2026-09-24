/**
 * agnes.ts —— 上游 Agnes AI 调用封装（改造版）
 *
 * 与旧版的区别：
 *   1. API Key / Base URL 按模态分别读取（文本 / 图片 / 视频各用自己那把 key）
 *   2. 模型默认值改为可用的最新一代（3.0-flash / image-2.5-flash / video-2.5-flash）
 *   3. 视频接口改用 2.5 系列的新契约（mode + seconds + size + aspect_ratio）
 *   4. 视频分辨率与时长按模型能力自动归一化
 *
 * ⚠️ 域名说明：线上这把 Key 属于**国内站**，必须用 https://api.agnes-ai.cn/v1。
 *    国际站 https://apihub.agnes-ai.com/v1 不认这把 Key（实测返回 401）。
 *    两站的 Key 不通用，切换域名需同时换 Key。
 */
import { resolveProvider } from './providers.ts';
import { normalizeVideoSize, normalizeVideoSeconds, type Modality } from './modality.ts';
import { sb } from './supabase.ts';

const MOCK = (Deno.env.get('AGNES_MOCK') ?? 'false') === 'true';

const FALLBACK_TEXT_MODEL = 'agnes-3.0-flash';
const FALLBACK_IMAGE_MODEL = 'agnes-image-2.5-flash';
const FALLBACK_VIDEO_MODEL = 'agnes-video-2.5-flash';

const LEGACY_VIDEO_DIMS: Record<string, { width: number; height: number }> = {
  '480p': { width: 832, height: 448 },
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
  '720P': { width: 1280, height: 720 },
  '1080P': { width: 1920, height: 1080 },
  '1K': { width: 1280, height: 720 },
  '2K': { width: 2560, height: 1440 },
};

async function ctx(type: Modality) {
  const p = await resolveProvider(type);
  if (!p.apiKey) throw new Error(`「${type}」模态还没有配置 API Key，请到后台「模型与 API」中填写`);
  return p;
}

async function headers(type: Modality): Promise<{ h: Record<string, string>; base: string }> {
  const p = await ctx(type);
  return {
    base: p.apiBase,
    h: { Authorization: `Bearer ${p.apiKey}`, 'Content-Type': 'application/json' },
  };
}

/**
 * 解析本次请求实际使用的模型：
 * 显式传入的 model > 后台设置的默认模型 > 代码兜底常量。
 */
export async function resolveModel(type: Modality, explicit?: string): Promise<string> {
  const want = (explicit ?? '').trim();
  if (want) return want;

  const { data } = await sb(true)
    .from('app_settings')
    .select('value')
    .eq('key', `default_model_${type}`)
    .maybeSingle();
  if (data?.value) return data.value;

  if (type === 'text') return FALLBACK_TEXT_MODEL;
  if (type === 'image') return FALLBACK_IMAGE_MODEL;
  return FALLBACK_VIDEO_MODEL;
}

// ---------------------------------------------------------------------------
// 文本
// ---------------------------------------------------------------------------
export async function chatText(prompt: string, model?: string): Promise<string> {
  if (MOCK) return `[MOCK] 这是针对「${prompt.slice(0, 30)}…」的示例回复。`;
  const useModel = await resolveModel('text', model);
  const { h, base } = await headers('text');

  const r = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: h,
    body: JSON.stringify({ model: useModel, messages: [{ role: 'user', content: prompt }], stream: false }),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error(`Agnes chat ${r.status}: ${t.slice(0, 200)}`);
  }
  const j = await r.json();
  return j.choices?.[0]?.message?.content ?? '';
}

// ---------------------------------------------------------------------------
// 图片
// ---------------------------------------------------------------------------
export async function generateImage(opts: {
  model: string;
  prompt: string;
  ratio: string;
  resolution: string;
  count: number;
}): Promise<string[]> {
  if (MOCK) {
    return Array.from({ length: opts.count }, (_, i) => `https://placehold.co/1024x1024?text=agnes+${opts.resolution}+${i + 1}`);
  }
  const useModel = await resolveModel('image', opts.model);
  const { h, base } = await headers('image');

  const urls: string[] = [];
  for (let i = 0; i < opts.count; i++) {
    const r = await fetch(`${base}/images/generations`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        model: useModel,
        prompt: opts.prompt,
        size: opts.resolution, // 1K / 2K / 3K / 4K —— 实测 1K 直接可用
        ratio: opts.ratio,
        n: 1,
      }),
    });
    if (!r.ok) {
      const t = await r.text().catch(() => '');
      throw new Error(`Agnes image ${r.status}: ${t.slice(0, 200)}`);
    }
    const j = await r.json();
    // 实测返回：{ data: [{ url, b64_json, revised_prompt }], created, task_id }
    const u = j.data?.[0]?.url ?? j.url;
    if (!u) throw new Error('Agnes image 返回缺少 url');
    urls.push(u);
  }
  return urls;
}

// ---------------------------------------------------------------------------
// 视频
//
// 【线上实测 + 官方文档核对后的结论】
//   2.5 系列（agnes-video-2.5 / 2.5-flash）用的是全新的 OpenAI Videos 风格契约：
//     - mode  必填：'text' | 'keyframe' | 'reference'
//     - seconds 字符串，"4"–"12"（不接受 duration，也不接受 num_frames —— 实测会被 400 拒绝）
//     - size  可选，"720P" / "1080P" / "1K" / "2K"（Flash 固定 720P）
//     - aspect_ratio 可选，默认 "16:9"
//   旧版 agnes-video-v2.0 才用 width/height/num_frames/frame_rate。
// ---------------------------------------------------------------------------
export async function createVideo(opts: {
  model?: string;
  prompt: string;
  resolution: string;
  duration: number;
  negative?: string;
  aspectRatio?: string;
}): Promise<{ id: string; model: string }> {
  const useModel = await resolveModel('video', opts.model);
  if (MOCK) return { id: `mock-video-${Date.now()}`, model: useModel };

  const { h, base } = await headers('video');
  const isLegacy = /video-v2\.0/i.test(useModel);
  let body: Record<string, unknown>;

  if (isLegacy) {
    // 旧版：宽高 + 帧数
    const d = LEGACY_VIDEO_DIMS[opts.resolution] ?? LEGACY_VIDEO_DIMS['480p'];
    const target = Math.max(1, Math.round(opts.duration * 24));
    const n = Math.round((target - 1) / 8);
    body = {
      model: useModel,
      prompt: opts.prompt,
      height: d.height,
      width: d.width,
      num_frames: 8 * n + 1,
      frame_rate: 24,
      negative_prompt: opts.negative ?? '',
    };
  } else {
    // 2.5 系列：新契约
    body = {
      model: useModel,
      prompt: opts.prompt,
      mode: 'text',
      seconds: normalizeVideoSeconds(opts.duration),
      size: normalizeVideoSize(useModel, opts.resolution),
      aspect_ratio: opts.aspectRatio || '16:9',
      n: 1,
    };
  }

  const r = await fetch(`${base}/videos`, { method: 'POST', headers: h, body: JSON.stringify(body) });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error(`Agnes video ${r.status}: ${t.slice(0, 300)}`);
  }
  const j = await r.json();
  // 官方说明：id / task_id 是任务 ID，video_id 才是查询用的 ID
  const id = j.video_id ?? j.id ?? j.task_id;
  if (!id) throw new Error('Agnes video 返回缺少 video_id');
  return { id: String(id), model: useModel };
}

export async function getVideo(
  id: string,
  model?: string,
): Promise<{ status: string; url?: string; error?: string; progress?: number }> {
  if (MOCK) return { status: 'completed', url: 'https://placehold.co/832x448?text=mock+video' };

  const { h, base } = await headers('video');
  const useModel = await resolveModel('video', model);
  const pollBase = base.replace(/\/v1\/?$/, '');
  // 官方推荐：video_id + model_name 一起传，三种模式都适用
  const qs = new URLSearchParams({ video_id: id, model_name: useModel });

  const r = await fetch(`${pollBase}/agnesapi?${qs}`, { headers: h });
  if (!r.ok) throw new Error(`Agnes video status ${r.status}`);
  const j = await r.json();

  // 注意：internal_status / internal_progress 是内部字段，要以 status / progress 为准
  const progress =
    typeof j.progress === 'number' ? j.progress : typeof j.internal_progress === 'number' ? j.internal_progress : undefined;

  return {
    status: j.status ?? 'processing',
    url: j.url ?? j.video_url ?? undefined,
    error: typeof j.error === 'string' && j.error ? j.error : undefined,
    progress,
  };
}

// ---------------------------------------------------------------------------
// 辅助能力（走文本 key）
// ---------------------------------------------------------------------------
export async function translateText(text: string): Promise<string> {
  return chatText(
    `请将下面这段中文提示词翻译成英文。要求：只输出英文译文本身，不要任何解释、引号、前缀或后缀。\n\n${text}`,
  );
}

export async function polishText(text: string): Promise<string> {
  return chatText(
    `请把下面这段提示词润色/优化成更适合 AI 图像或视频生成的高质量英文提示词。要求：补充主体、场景、风格、光照、构图、细节与质量描述；只输出优化后的提示词本身，不要任何解释、引号、前缀或后缀。\n\n原文：${text}`,
  );
}
