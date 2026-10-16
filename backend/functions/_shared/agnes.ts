/**
 * agnes.ts —— 上游 Agnes AI 调用封装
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
import { resolveProvider, resolveProviderPool, pickVendorPool, vendorOfModel, type ResolvedProvider } from './providers.ts';
import {
  normalizeVideoSize,
  normalizeVideoSeconds,
  inferModality,
  parseModalityFromError,
  type Modality,
} from './modality.ts';
import { sb } from './supabase.ts';
import {
  UpstreamCallError,
  withUpstreamRetry,
  defaultRetryOptions,
  classifyUpstreamError,
  markKeyLimited,
  type RetryOptions,
} from './upstream-error.ts';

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
 * 号池请求 —— 在同一厂商的多把 Key 之间轮换。
 *
 * 【轮换策略：限流才切】
 *   第 1 次用「主号」；若返回限流/过载类错误，立刻改用「备用号」重发，
 *   而不是原地等待。这样多把 Key 直接把可用容量翻倍。
 *   只有当**该厂商的所有 Key 都被限流**时，才把错误抛给外层
 *   withUpstreamRetry 进入指数退避排队。
 *
 * 为什么不用"每次随机选一把"：那会让本可成功的第一个 Key 白白消耗额度，
 * 且两把可能同时被限流。按优先级用 + 限流才切，最省且确定性好。
 *
 * 【为什么必须限定厂商】
 *   换 Key 的前提是「换个凭证，请求还被理解」。同一个 api_base 下的多把 Key
 *   共享同一套模型 id，换 Key 后上游照样认识这个模型；跨厂商则完全不成立
 *   （Agnes 的 agnes-3.0-flash 第三方不认识，第三方的 deepseek-chat Agnes 也不认识）。
 *   而 400/404 属于不可重试错误，本函数会直接抛出、不会继续切 —— 所以不同
 *   厂商的 Key 一旦混进同一条换血链，非但备份不了，还会让请求提前失败。
 *   因此这里用 apiBase 把轮换范围锁死在同一厂商内。
 *
 * @param type     模态
 * @param path     相对路径，如 '/videos'
 * @param init     请求初始化（headers/body/method），Authorization 由本函数注入
 * @param parse    成功时把 Response 解析成 T
 * @param apiBase  限定厂商（来自模型归属）；不传则用整池（旧行为，向后兼容）
 */
async function poolFetch<T>(
  type: Modality,
  path: string,
  init: RequestInit,
  parse: (r: Response) => Promise<T>,
  apiBase?: string | null,
): Promise<T> {
  const full = await resolveProviderPool(type);
  if (!full.length) throw new Error(`「${type}」模态还没有配置 API Key，请到后台「模型与 API」中填写`);

  const pool = pickVendorPool(full, apiBase);
  if (!pool.length) throw new Error(`「${type}」模态还没有配置 API Key，请到后台「模型与 API」中填写`);

  let lastLimited: UpstreamCallError | null = null;

  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    const r = await fetch(`${p.apiBase}${path}`, withAuth(init, p));

    if (r.ok) return await parse(r);

    const t = await r.text().catch(() => '');
    const err = new UpstreamCallError(r.status, t, r.headers);
    const info = classifyUpstreamError(r.status, t);

    // 该 Key 被限流/过载：标记冷却 + 立刻切下一把（不等待）
    if (info.retryable) {
      markKeyLimited(p.providerId);
      console.warn(
        `号池[${type}/${hostOf(p.apiBase)}]「${p.label}」${info.kind}，切换下一个 Key（${i + 1}/${pool.length}）`,
      );
      lastLimited = err;
      continue;
    }

    // 非限流类错误（参数/鉴权/审核）换 Key 也没用，直接抛出
    throw err;
  }

  // 该厂商所有 Key 都撞限流 —— 抛给外层 withUpstreamRetry 接管退避排队
  throw lastLimited ?? new Error('号池中没有可用的 Key');
}

/** 从 api_base 里取出主机名，仅用于日志可读性。 */
function hostOf(apiBase: string): string {
  try {
    return new URL(apiBase).host;
  } catch {
    return apiBase;
  }
}

/** 把号池里的 credential 注入 RequestInit。 */
function withAuth(init: RequestInit, p: ResolvedProvider): RequestInit {
  const h = new Headers(init.headers ?? {});
  h.set('Authorization', `Bearer ${p.apiKey}`);
  if (!h.has('Content-Type')) h.set('Content-Type', 'application/json');
  return { ...init, headers: h };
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
// 模型能力探测
//
// Agnes 的 GET /v1/models 只返回模型 id，不带类型字段，靠名字猜并不可靠
// （例如 agnes-image-caption 是「图片理解」文本模型，名字却含 image）。
//
// 但平台在用错端点时会主动声明类型：
//   模型 agnes-image-caption 是 image 模型，请使用 /v1/images/generations
// 于是我们用「故意打错端点」的方式，直接问上游这个模型属于哪一类。
// 这是权威答案，作为识别模型时的最终依据。
// ---------------------------------------------------------------------------

/** 探测结果：类型 + 依据，便于后台展示识别过程。 */
export interface ProbeResult {
  modelId: string;
  modality: Modality;
  /** ability = 上游明确声明；name = 调用成功说明是文本；error = 探测失败 */
  source: 'ability' | 'name' | 'error';
  detail?: string;
}

/**
 * 探测单个模型的真实模态。
 * @param modelId 模型 id
 * @param explicitBase  已知的 base（不传则用该模态解析出的，可能不准，故一般显式传）
 * @param explicitKey   已知的 key
 */
export async function probeModelModality(
  modelId: string,
  explicitBase?: string,
  explicitKey?: string,
): Promise<ProbeResult> {
  // 取文本模态的凭证即可：base/key 在同一账号下通用
  const p = explicitBase && explicitKey
    ? { apiBase: explicitBase, apiKey: explicitKey }
    : await resolveProvider('text');

  if (!p.apiKey) {
    return { modelId, modality: inferModality(modelId), source: 'name', detail: '无可用 Key，按命名推断' };
  }

  const base = String(p.apiBase).replace(/\/+$/, '');
  try {
    const r = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${p.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelId,
        messages: [{ role: 'user', content: 'hi' }],
        max_tokens: 1,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const text = await r.text();
    let body: { error?: { message?: string } } | null = null;
    try {
      body = JSON.parse(text);
    } catch {
      /* 非 JSON，落到下面的兜底 */
    }

    const msg = body?.error?.message ?? '';

    // ① 上游明确说「这个模型是 X 模型」—— 权威
    const declared = parseModalityFromError(msg);
    if (declared) return { modelId, modality: declared, source: 'ability', detail: msg.slice(0, 120) };

    // ② 调用成功 —— 说明它就是文本模型
    if (r.ok) return { modelId, modality: 'text', source: 'ability', detail: 'chat 端点调用成功' };

    // ③ 限流 / 余额 / 超时等临时故障：不要拿名字硬猜，标记为 error 让上层重试或告警
    if (isTransient(r.status, msg)) {
      return { modelId, modality: inferModality(modelId), source: 'error', detail: `临时故障 ${r.status}: ${msg.slice(0, 100)}` };
    }

    // ④ 其它确定性错误：退回命名推断
    return {
      modelId,
      modality: inferModality(modelId),
      source: 'name',
      detail: msg ? msg.slice(0, 120) : `HTTP ${r.status}`,
    };
  } catch (e) {
    return { modelId, modality: inferModality(modelId), source: 'error', detail: (e as Error).message };
  }
}

/** 判断是否为可重试的临时故障（限流、过载、网关错误）。 */
function isTransient(status: number, msg: string): boolean {
  if (status === 429 || status === 503 || status === 502 || status === 504) return true;
  return /限流|频繁|队列已满|rate.?limit|too many|overload|timeout|稍后重试/i.test(msg);
}

/**
 * 批量探测。
 *
 * ⚠️ 实测：Agnes 免费档速率限制很紧，连续探测 11 个模型就会开始返回 429。
 *    因此这里做了三重保护：
 *      1. 串行，每个之间留 400ms 间隔；
 *      2. 一旦撞上限流就立即停止整批（继续打只会让限流持续更久），已拿到的结果照常返回；
 *      3. 单个模型的失败重试只做一次。
 *
 *    调用方拿到结果后，应当用 inferModality 补齐没探到的模型 —— 命名规则在当前
 *    Agnes 模型集上是 100% 准确的，探测只是用来兜住未来的例外情况。
 */
export async function probeModels(
  modelIds: string[],
  apiBase?: string,
  apiKey?: string,
): Promise<Map<string, ProbeResult>> {
  const out = new Map<string, ProbeResult>();

  for (const id of modelIds) {
    let r = await probeModelModality(id, apiBase, apiKey);

    // 撞上限流：整批停下，别再浪费额度
    if (r.source === 'error' && isRateLimited(r.detail ?? '')) {
      out.set(id, r);
      break;
    }

    // 没拿到权威答案就再试一次
    if (r.source !== 'ability') {
      await sleep(500);
      const retry = await probeModelModality(id, apiBase, apiKey);
      if (retry.source === 'ability') r = retry;
      if (retry.source === 'error' && isRateLimited(retry.detail ?? '')) {
        out.set(id, r);
        break;
      }
    }

    out.set(id, r);
    await sleep(400);
  }
  return out;
}

/** 从探测详情里判断是否是限流。 */
function isRateLimited(detail: string): boolean {
  return /429|速率限制|限流|rate.?limit/i.test(detail);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ---------------------------------------------------------------------------
// 文本
// ---------------------------------------------------------------------------
export async function chatText(prompt: string, model?: string): Promise<string> {
  if (MOCK) return `[MOCK] 这是针对「${prompt.slice(0, 30)}…」的示例回复。`;
  const useModel = await resolveModel('text', model);
  // 该模型由哪个厂商提供 —— 决定用哪一组 Key 请求、以及在哪一组里轮换
  const vend = await vendorOfModel(useModel);

  // 文本免费档 RPM 10，高峰期同样会撞限流 —— 号池轮换 + 退避重试。
  const res = await withUpstreamRetry(
    async () =>
      poolFetch(
        'text',
        '/chat/completions',
        {
          method: 'POST',
          body: JSON.stringify({ model: useModel, messages: [{ role: 'user', content: prompt }], stream: false }),
        },
        async (r) => {
          const j = await r.json();
          return String(j.choices?.[0]?.message?.content ?? '');
        },
        vend,
      ),
    defaultRetryOptions('text'),
  );
  return res.value;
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
  const vend = await vendorOfModel(useModel);

  const urls: string[] = [];
  for (let i = 0; i < opts.count; i++) {
    // 图片免费档 1K/2K RPM 20/10，3K/4K 仅 RPM 1 —— 同样走号池 + 退避重试。
    const res = await withUpstreamRetry(
      async () =>
        poolFetch(
          'image',
          '/images/generations',
          {
            method: 'POST',
            body: JSON.stringify({
              model: useModel,
              prompt: opts.prompt,
              size: opts.resolution, // 1K / 2K / 3K / 4K —— 实测 1K 直接可用
              ratio: opts.ratio,
              n: 1,
            }),
          },
          async (r) => {
            const j = await r.json();
            // 实测返回：{ data: [{ url, b64_json, revised_prompt }], created, task_id }
            const u = j.data?.[0]?.url ?? j.url;
            if (!u) throw new Error('Agnes image 返回缺少 url');
            return String(u);
          },
          vend,
        ),
      defaultRetryOptions('image'),
    );
    urls.push(res.value);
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
export interface VideoCreateResult {
  id: string;
  model: string;
  /** 排队重试统计（无重试时为 null），供前端解释等待过程 */
  queue: { retried: number; totalWaitSec: number; lastAhead: number } | null;
}

export async function createVideo(opts: {
  model?: string;
  prompt: string;
  resolution: string;
  duration: number;
  negative?: string;
  aspectRatio?: string;
}, retryOpts?: RetryOptions): Promise<VideoCreateResult> {
  const useModel = await resolveModel('video', opts.model);
  if (MOCK) return { id: `mock-video-${Date.now()}`, model: useModel, queue: null };

  const isLegacy = /video-v2\.0/i.test(useModel);

  const buildBody = (): Record<string, unknown> => {
    if (isLegacy) {
      // 旧版：宽高 + 帧数
      const d = LEGACY_VIDEO_DIMS[opts.resolution] ?? LEGACY_VIDEO_DIMS['480p'];
      const target = Math.max(1, Math.round(opts.duration * 24));
      const n = Math.round((target - 1) / 8);
      return {
        model: useModel,
        prompt: opts.prompt,
        height: d.height,
        width: d.width,
        num_frames: 8 * n + 1,
        frame_rate: 24,
        negative_prompt: opts.negative ?? '',
      };
    }
    // 2.5 系列：新契约
    return {
      model: useModel,
      prompt: opts.prompt,
      mode: 'text',
      seconds: normalizeVideoSeconds(opts.duration),
      size: normalizeVideoSize(useModel, opts.resolution),
      aspect_ratio: opts.aspectRatio || '16:9',
      n: 1,
    };
  };

  // 【两级容错】
  //   第 1 级 poolFetch：号池轮换 —— 同厂商内主号撞限流立刻切备用号，不等待。
  //   第 2 级 withUpstreamRetry：该厂商所有 Key 都被限流时，
  //          才进入指数退避排队（视频 RPM=1，基数 8s 起，覆盖 60s 窗口）。
  const vend = await vendorOfModel(useModel);
  const res = await withUpstreamRetry(
    async () =>
      poolFetch(
        'video',
        '/videos',
        { method: 'POST', body: JSON.stringify(buildBody()), signal: retryOpts?.signal },
        async (r) => {
          const j = await r.json();
          // 官方说明：id / task_id 是任务 ID，video_id 才是查询用的 ID
          const id = j.video_id ?? j.id ?? j.task_id;
          if (!id) throw new Error('Agnes video 返回缺少 video_id');
          return String(id);
        },
        vend,
      ),
    { ...defaultRetryOptions('video'), ...retryOpts },
  );

  return {
    id: res.value,
    model: useModel,
    queue: res.retries.length
      ? {
          retried: res.retries.length,
          totalWaitSec: Math.round(res.retries.reduce((s, r) => s + r.waitMs, 0) / 1000),
          lastAhead: res.retries[res.retries.length - 1]?.queue.ahead ?? 0,
        }
      : null,
  };
}

export async function getVideo(
  id: string,
  model?: string,
): Promise<{ status: string; url?: string; error?: string; progress?: number }> {
  if (MOCK) return { status: 'completed', url: 'https://placehold.co/832x448?text=mock+video' };

  const useModel = await resolveModel('video', model);
  // 官方推荐：video_id + model_name 一起传，三种模式都适用
  const qs = new URLSearchParams({ video_id: id, model_name: useModel }).toString();

  // ⚠️ `/agnesapi` 是 Agnes 特有的查询端点，第三方厂商没有对应实现。
  //    这里仍按模型归属把请求发给正确的厂商（凭证/地址不会串），但对第三方
  //    视频模型来说该端点通常会 404 —— 属于上游能力差异，不是号池的问题。
  const vend = await vendorOfModel(useModel);
  const j = await poolFetch('video', `/agnesapi?${qs}`, { method: 'GET' }, async (r) => r.json(), vend);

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
