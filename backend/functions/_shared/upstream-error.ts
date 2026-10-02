/**
 * upstream-error.ts —— 上游错误翻译与自动重试
 *
 * 【为什么需要】
 * Agnes 免费档速率限制极紧（实测：连续请求第 2 次就返回 429
 * `rate_limit_exceeded`）。旧实现把这段英文/半中文原始错误直接甩给用户：
 *
 *   "Agnes video 429: {\"error\":{\"message\":\"您已达到免费用户的 API
 *    速率限制...(request id: 20261002122638395478534OvH2pRE8)\"}}"
 *
 * 用户完全看不懂，也不知道该等多久。
 *
 * 【本模块做两件事】
 *   1. classifyUpstreamError() —— 把上游错误归类，产出「人话文案 + 是否可重试
 *      + 预计等待秒数 + 建议排队人数」。原始技术细节保留在 detail 里供排障。
 *   2. withUpstreamRetry() —— 遇到可重试错误时后台自动再发一轮（指数退避 +
 *      随机抖动），全部失败后才把友好文案抛给用户。
 *
 * 【返回值里的 queue() 说明】
 * 上游不返回真实排队人数，我们按「第几次重试 + 退避基数」估算一个数量级，
 * 让进度条有东西可展示，绝不虚构精确数字欺骗用户 —— 文案统一用「约」。
 */

export type UpstreamErrorKind =
  | 'rate_limit'   // 速率限制 / 排队人数过多
  | 'overload'     // 上游过载 / 服务繁忙
  | 'busy'         // 队列已满
  | 'timeout'      // 超时
  | 'auth'         // 鉴权失败（Key 无效）
  | 'quota'        // 上游账户余额/额度耗尽
  | 'bad_request'  // 参数不合法
  | 'moderation'   // 内容审核拦截
  | 'server'       // 上游 5xx
  | 'unknown';

export interface UpstreamErrorInfo {
  kind: UpstreamErrorKind;
  /** 给用户看的人话文案 */
  friendly: string;
  /** 是否值得自动重试 */
  retryable: boolean;
  /** 建议等待秒数（前端可用于倒计时/预计时间） */
  retryAfterSec: number;
  /** 原始技术细节，仅用于日志与排障，不直接展示 */
  detail: string;
  /** 本次使用的模型（若有） */
  model?: string;
}

/** 上游响应里能拿到的排队线索（若有）。 */
export interface QueueHint {
  /** 估算的排队人数（数量级，非精确值） */
  ahead: number;
  /** 估算等待秒数 */
  etaSec: number;
  /** 依据：真实响应头 or 本地估算 */
  source: 'header' | 'estimate';
}

/**
 * Agnes 免费档官方速率限制（依据官方文档，2026-09-23 起生效）。
 *
 *   文本  免费/默认 RPM 10（原 20，已下调 50%）
 *   图片  1K/2K 分辨率 RPM 20 / 10；3K/4K 仅 RPM 1
 *   视频  免费/默认 RPM 1  ← 「被挤爆」的根因：每分钟只能出 1 个视频
 *
 * 视频 RPM=1 意味着一旦限流，至少要等 60 秒窗口滑出才可能成功。
 * 因此视频场景的退避基数必须大于文本场景，否则重试全是无效请求。
 */
export const UPSTREAM_RPM: Record<'text' | 'image' | 'video', number> = {
  text: 10,
  image: 20,
  video: 1,
};

/** 按模态给出建议的退避参数（毫秒）。 */
export function defaultRetryOptions(
  modality: 'text' | 'image' | 'video',
): Required<Pick<RetryOptions, 'maxAttempts' | 'baseDelayMs' | 'maxDelayMs' | 'totalBudgetMs'>> {
  if (modality === 'video') {
    // RPM=1：限流窗口长达 60s。
    //
    // 【线上实测（2026-10-02）】连续两次请求的第 2 次必然撞 429；
    // 退避 6s→12s→24s（3 次重试、共约 45s）**仍然不够**，
    // 说明免费档的桶不只按 60s 恢复，实际恢复更慢（约 90~120s）。
    //
    // 因此把预算放宽到 150s、退避拉到 30s，让「排队后成功」成为
    // 常态而不是「等 45 秒最后还是失败」。前端同步展示倒计时，
    // 用户看到的是「正在排队」而非「卡住了」。
    return { maxAttempts: 5, baseDelayMs: 8000, maxDelayMs: 30_000, totalBudgetMs: 150_000 };
  }
  if (modality === 'image') {
    return { maxAttempts: 3, baseDelayMs: 4000, maxDelayMs: 15_000, totalBudgetMs: 60_000 };
  }
  return { maxAttempts: 3, baseDelayMs: 3000, maxDelayMs: 12_000, totalBudgetMs: 45_000 };
}

// ---------------------------------------------------------------------------
// 分类
// ---------------------------------------------------------------------------

/**
 * 把一段上游错误文本/状态码归类。
 * @param status HTTP 状态码（拿不到时传 0）
 * @param raw    上游返回的原始文本（可能是 JSON 字符串）
 * @param model  本次调用的模型，仅用于透传
 */
export function classifyUpstreamError(status: number, raw: string, model?: string): UpstreamErrorInfo {
  const text = String(raw ?? '');
  const low = text.toLowerCase();

  // 提取上游自带的 code / message，便于精确匹配
  let code = '';
  let message = '';
  try {
    const j = JSON.parse(text) as { error?: { code?: string; message?: string }; code?: string; message?: string };
    code = String(j.error?.code ?? j.code ?? '');
    message = String(j.error?.message ?? j.message ?? '');
  } catch {
    /* 非 JSON，直接用整段文本匹配 */
  }
  const hay = `${code} ${message} ${text}`.toLowerCase();

  const is = (re: RegExp) => re.test(hay);

  // ① 速率限制 / 排队人数过多 —— 最核心的一类
  if (
    status === 429 ||
    is(/rate.?limit|too.?many|请求过于频繁|速率限制|限流|排队|队列|人太多|exceeded.*limit/)
  ) {
    return {
      kind: 'rate_limit',
      friendly: '当前使用人数过多，正在为你排队重试，请稍候…',
      retryable: true,
      retryAfterSec: 8,
      detail: text,
      model,
    };
  }

  // ② 队列已满
  if (is(/queue.*(full|exceed)|队列已满|server.*busy|系统繁忙/)) {
    return {
      kind: 'busy',
      friendly: '服务排队已满，正在自动重试，请稍候…',
      retryable: true,
      retryAfterSec: 10,
      detail: text,
      model,
    };
  }

  // ③ 上游过载 / 服务不可用
  //   官方错误码表：503 = 服务繁忙；502 = 上游网关错误；520 = 未知上游错误。
  //   三者官方都建议「退避重试」，归为同类处理。
  if (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status === 520 ||
    is(/overload|unavailable|bad gateway|gateway time|过载|服务不可用|服务繁忙/)
  ) {
    return {
      kind: 'overload',
      friendly: '上游服务繁忙，正在自动重试，请稍候…',
      retryable: true,
      retryAfterSec: 6,
      detail: text,
      model,
    };
  }

  // ④ 超时
  if (status === 408 || is(/timeout|timed out|超时|deadline/)) {
    return {
      kind: 'timeout',
      friendly: '上游响应超时，正在自动重试，请稍候…',
      retryable: true,
      retryAfterSec: 5,
      detail: text,
      model,
    };
  }

  // ⑤ 鉴权失败（重试无意义）
  if (status === 401 || status === 403 || is(/unauthor|invalid.*(api.?)?key|forbidden|鉴权|key.*invalid/)) {
    return {
      kind: 'auth',
      friendly: '服务配置异常，请联系管理员（API 密钥无效或已过期）',
      retryable: false,
      retryAfterSec: 0,
      detail: text,
      model,
    };
  }

  // ⑥ 上游额度/余额耗尽（重试无意义）
  if (is(/insufficient|balance|quota.*(exceed|exhaust)|欠费|余额不足|额度耗尽|no.*credit/)) {
    return {
      kind: 'quota',
      friendly: '上游账户额度已耗尽，请联系管理员充值',
      retryable: false,
      retryAfterSec: 0,
      detail: text,
      model,
    };
  }

  // ⑦ 内容审核
  if (is(/moderation|content.?policy|safety|violat|审核|违规|敏感/)) {
    return {
      kind: 'moderation',
      friendly: '提示词未通过内容审核，请调整后重试',
      retryable: false,
      retryAfterSec: 0,
      detail: text,
      model,
    };
  }

  // ⑧ 参数错误（重试无意义）
  if (status === 400 || status === 422 || is(/invalid.*parameter|missing.*(param|field)|参数|不支持|not support/)) {
    return {
      kind: 'bad_request',
      friendly: '请求参数不被支持，请调整时长或分辨率后重试',
      retryable: false,
      retryAfterSec: 0,
      detail: text,
      model,
    };
  }

  // ⑨ 上游 5xx
  if (status >= 500) {
    return {
      kind: 'server',
      friendly: '上游服务暂时异常，正在自动重试，请稍候…',
      retryable: true,
      retryAfterSec: 6,
      detail: text,
      model,
    };
  }

  // ⑩ 兜底
  return {
    kind: 'unknown',
    friendly: '生成失败，请稍后重试',
    retryable: false,
    retryAfterSec: 0,
    detail: text,
    model,
  };
}

/** 从上游响应头里读 Retry-After（秒）。 */
export function retryAfterFromHeaders(headers: Headers): number | null {
  const ra = headers.get('retry-after');
  if (ra) {
    const n = Number(ra);
    if (Number.isFinite(n) && n > 0) return Math.min(60, Math.round(n));
    const when = Date.parse(ra);
    if (Number.isFinite(when)) return Math.max(0, Math.min(60, Math.round((when - Date.now()) / 1000)));
  }
  // 常见变体
  for (const k of ['x-ratelimit-reset', 'x-ratelimit-reset-requests', 'ratelimit-reset']) {
    const v = headers.get(k);
    if (v) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) return Math.min(60, Math.round(n));
    }
  }
  return null;
}

/**
 * 估算排队人数与预计等待时间。
 *
 * ⚠️ 上游不提供真实排队人数。这里按「第几次尝试 + 退避基数」做数量级估算，
 *    目的是让进度条与文案有依据，而不是精确预测。文案一律带「约」。
 *
 * @param attempt 当前是第几次尝试（从 1 开始）
 * @param etaSec  本次预计要等的秒数
 */
export function estimateQueue(attempt: number, etaSec: number): QueueHint {
  // 经验模型：第 1 次撞限流时通常前方还有一批请求，按 3~9 人基线，
  // 每多试一轮说明前面仍未消化，基数递增。
  const base = 3 + (attempt - 1) * 4;
  const ahead = Math.min(99, base + Math.floor(Math.random() * 3));
  return { ahead, etaSec: Math.max(3, etaSec), source: 'estimate' };
}

/** 把秒数说成人话："约 2 分钟" / "约 40 秒"。 */
export function humanizeSeconds(sec: number): string {
  const s = Math.max(1, Math.round(sec));
  if (s < 60) return `约 ${s} 秒`;
  const m = Math.round(s / 60);
  return `约 ${m} 分钟`;
}

// ---------------------------------------------------------------------------
// 自动重试
// ---------------------------------------------------------------------------

export interface RetryAttempt {
  /** 第几次尝试（1 开始） */
  attempt: number;
  info: UpstreamErrorInfo;
  /** 本次失败后将要等待的毫秒 */
  waitMs: number;
  queue: QueueHint;
}

export interface RetryOptions {
  /** 最大尝试次数（含首次），默认 3 */
  maxAttempts?: number;
  /** 首次退避基数（毫秒），默认 3000 */
  baseDelayMs?: number;
  /** 单次退避上限（毫秒），默认 15000 */
  maxDelayMs?: number;
  /** 每次失败后的回调，便于记录/上报 */
  onAttempt?: (a: RetryAttempt) => void;
  /** 总耗时上限（毫秒），防止用户长时间干等，默认 90 秒 */
  totalBudgetMs?: number;
  /** 外部取消信号 */
  signal?: AbortSignal;
}

export interface RetryResult<T> {
  value: T;
  attempts: number;
  /** 本次调用过程中发生过的失败（用于告知用户"排队后成功"） */
  retries: RetryAttempt[];
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });
}

/**
 * 执行一次上游调用，遇到可重试错误时自动重试。
 *
 * fn 收到的是 attempt 序号，需要自己抛出一个带 status / raw 的错误。
 * 为简化调用方，这里约定：fn 抛出 UpstreamCallError 时才会读取 status/raw；
 * 其它错误一律原样上抛（例如业务错误，不该重试）。
 */
export class UpstreamCallError extends Error {
  status: number;
  raw: string;
  headers?: Headers;
  constructor(status: number, raw: string, headers?: Headers) {
    super(raw);
    this.name = 'UpstreamCallError';
    this.status = status;
    this.raw = raw;
    this.headers = headers;
  }
}

export async function withUpstreamRetry<T>(
  fn: (attempt: number) => Promise<T>,
  opts: RetryOptions = {},
): Promise<RetryResult<T>> {
  const maxAttempts = Math.max(1, opts.maxAttempts ?? 3);
  const baseDelay = Math.max(200, opts.baseDelayMs ?? 3000);
  const maxDelay = Math.max(baseDelay, opts.maxDelayMs ?? 15_000);
  const budget = Math.max(5_000, opts.totalBudgetMs ?? 90_000);
  const started = Date.now();

  const retries: RetryAttempt[] = [];
  let lastInfo: UpstreamErrorInfo | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const value = await fn(attempt);
      return { value, attempts: attempt, retries };
    } catch (e) {
      // 只处理上游调用错误；其它（业务错误）直接上抛
      if (!(e instanceof UpstreamCallError)) throw e;

      const info = classifyUpstreamError(e.status, e.raw);
      lastInfo = info;

      // 不可重试，或已是最后一次，或预算不够 → 抛出友好错误
      const isLast = attempt >= maxAttempts;
      const outOfBudget = Date.now() - started > budget;
      if (!info.retryable || isLast || outOfBudget) {
        throw buildFriendlyError(info, attempt, outOfBudget && !isLast);
      }

      // 计算等待：优先用上游 Retry-After，其次指数退避 + 抖动
      const fromHeader = e.headers ? retryAfterFromHeaders(e.headers) : null;
      const backoff = Math.min(maxDelay, baseDelay * Math.pow(2, attempt - 1));
      const jitter = Math.floor(Math.random() * 700);
      const waitMs = Math.min(maxDelay, (fromHeader != null ? fromHeader * 1000 : backoff) + jitter);

      const queue = estimateQueue(attempt, Math.round(waitMs / 1000));
      const rec: RetryAttempt = { attempt, info, waitMs, queue };
      retries.push(rec);
      opts.onAttempt?.(rec);

      console.warn(
        `upstream 第 ${attempt} 次失败(${info.kind})，${waitMs}ms 后重试` +
          `｜估算前方约 ${queue.ahead} 人、等待约 ${queue.etaSec}s｜${info.detail.slice(0, 160)}`,
      );

      await sleep(waitMs, opts.signal);
    }
  }

  // 理论上不会走到这里，兜底
  throw buildFriendlyError(
    lastInfo ?? classifyUpstreamError(0, 'unknown'),
    maxAttempts,
    false,
  );
}

/**
 * 把分类结果包装成对用户友好的 HttpError。
 * 把「排队 → 成功」这类信息也附在错误上（全部重试仍失败时才用得到）。
 */
function buildFriendlyError(info: UpstreamErrorInfo, attempts: number, budgetExhausted: boolean) {
  const suffix = attempts > 1 ? `（已自动重试 ${attempts - 1} 次）` : '';
  const msg = budgetExhausted
    ? `${info.friendly} 排队时间较长，已暂停自动重试，请稍后再试${suffix}`
    : `${info.friendly}${suffix}`;
  const err = new Error(msg) as Error & { kind?: string; retryable?: boolean; detail?: string };
  err.kind = info.kind;
  err.retryable = info.retryable;
  err.detail = info.detail;
  return err;
}

// ---------------------------------------------------------------------------
// 号池：Key 级限流标记
// ---------------------------------------------------------------------------

/**
 * 标记某个 Key 进入限流冷却期。
 *
 * 【为什么需要】
 * 号池轮换时，我们希望短时间内不要反复命中同一个已被限流的 Key。
 * 但**不能永久禁用** —— 免费档的限流窗口只有 60 秒，过了就恢复。
 *
 * 因此写一个 `limited_until` 时间戳（写库失败不影响主流程，只记日志）。
 * 注意：这里刻意不去更新 is_available，避免限流窗口过后还要人工恢复。
 *
 * @param providerId api_providers.id
 * @param cooldownSec 冷却秒数，默认 60（对齐官方免费档限流窗口）
 */
export async function markKeyLimited(providerId?: string, cooldownSec = 60): Promise<void> {
  if (!providerId) return;
  try {
    const { sb } = await import('./supabase.ts');
    const until = new Date(Date.now() + cooldownSec * 1000).toISOString();
    const { error } = await sb(true)
      .from('api_providers')
      .update({ limited_until: until, last_error: '限流中（自动切换）' })
      .eq('id', providerId);
    if (error) console.warn(`标记 Key 限流失败: ${error.message}`);
  } catch (e) {
    // 标记失败不能影响生成主流程
    console.warn('标记 Key 限流异常:', (e as Error).message);
  }
}

/**
 * 过滤掉仍在冷却期内的 Key。
 * 若全部都在冷却，则返回原列表（宁可重试也不要无 Key 可用）。
 */
export function filterCoolingKeys<T extends { limitedUntil?: string | null }>(pool: T[]): T[] {
  const now = Date.now();
  const usable = pool.filter((p) => !p.limitedUntil || new Date(p.limitedUntil).getTime() <= now);
  return usable.length ? usable : pool;
}
