// ============================================================================
//  模型类型推断 —— 全系统唯一的一处「按名字猜类型」逻辑
//
//  为什么需要：Agnes 的 GET /v1/models 只返回模型 id 字符串，不带类型字段。
//  因此必须靠命名前缀区分。这样做有风险，所以：
//    1. 规则集中在这一处，平台改名只需改这一个文件；
//    2. 后台保存模型时还会做一次二次校验，防止文本模型混进图片列表。
//
//  如果以后 /v1/models 返回了带类型的字段（例如 object 或 type），
//  优先使用返回字段，只有缺失时才回退到前缀规则。
// ============================================================================

export type Modality = 'text' | 'image' | 'video';

export const MODALITIES: Modality[] = ['text', 'image', 'video'];

export const MODALITY_LABEL: Record<Modality, string> = {
  text: '文本',
  image: '图片',
  video: '视频',
};

export function isModality(v: unknown): v is Modality {
  return v === 'text' || v === 'image' || v === 'video';
}

/** 断言并返回合法模态，非法值直接抛错。 */
export function assertModality(v: unknown): Modality {
  if (!isModality(v)) throw new Error('无效的模态：' + String(v));
  return v;
}

/**
 * 兼容旧调用：`assertModality(modelId, expected)` 形式做归属校验，
 * 不传 expected 时退化为「断言并返回该模态」。
 */
export function modalityMatches(modelId: string, expected: Modality): boolean {
  return inferModality(modelId) === expected;
}

/**
 * 强特征前缀，按优先级从高到低匹配。
 *
 * ⚠️ 规则必须「锚定」，不能裸用 /image/i 这种子串匹配。
 *    旧写法把任何名字含 image 的模型都归为图片，于是 agnes-image-caption
 *    这类「图片理解」文本模型会被塞进图片下拉框 —— 正是要杜绝的模态串门。
 *    现在只认两种位置：模态词紧跟 agnes 品牌前缀，或模态词位于名字开头。
 */
const PREFIX_RULES: { re: RegExp; type: Modality }[] = [
  { re: /^agnes[-_]image(n)?([-_]|$)/i, type: 'image' },
  { re: /^agnes[-_]video([-_]|$)/i, type: 'video' },
  { re: /^image(n)?([-_]|$)/i, type: 'image' },
  { re: /^video([-_]|$)/i, type: 'video' },
];

/**
 * 推断单个模型的模态（**仅基于命名**，可能出错）。
 *
 * 优先用上游显式给出的类型字段（hint）；其次按命名规则；
 * 都不命中时归为文本，避免污染图片 / 视频列表。
 *
 * ⚠️ 命名推断只是「第一猜测」。要拿到权威答案，请用 probeModality()，
 *    它会直接问上游这个模型到底吃哪个接口。
 */
export function inferModality(modelId: string, hint?: unknown): Modality {
  if (isModality(hint)) return hint;

  const id = String(modelId ?? '').trim();
  for (const rule of PREFIX_RULES) {
    if (rule.re.test(id)) return rule.type;
  }
  // 未命中任何规则的一律归为文本，避免污染图片 / 视频列表
  return 'text';
}

/**
 * 从上游报错文案里解析模型真实模态。
 *
 * Agnes 在「用错端点」时会明确告诉你这个模型属于哪类，例如：
 *   模型 agnes-image-caption 是 image 模型，请使用 /v1/images/generations
 * 这是**平台自己给出的权威判定**，比猜名字可靠得多。
 */
export function parseModalityFromError(msg: string): Modality | null {
  const m = /是\s*(image|video|text)\s*模型/.exec(String(msg ?? ''));
  if (!m) return null;
  const v = m[1].toLowerCase();
  return isModality(v) ? v : null;
}

/** 校验某个 model_id 是否属于指定模态，用于保存前的二次校验。 */
export function isModelOfModality(modelId: string, expected: Modality): boolean {
  return inferModality(modelId) === expected;
}

/** 由 model_id 生成一个人类可读的展示名，例如 agnes-3.0-flash → Agnes 3.0 Flash */
export function prettyName(modelId: string): string {
  const id = String(modelId ?? '').trim();
  if (!id) return '';
  const tail = id.replace(/^agnes[-_]?/i, '');
  const parts = tail.split(/[-_]/).filter(Boolean);
  const pretty = parts
    .map((p) => {
      if (/^\d/.test(p)) return p.toUpperCase(); // 3.0 / 2.5
      return p.charAt(0).toUpperCase() + p.slice(1);
    })
    .join(' ');
  return `Agnes ${pretty}`.trim();
}

// ============================================================================
//  免费模型白名单 —— 全站唯一真相源
//
//  背景：本项目的 Agnes 账号是**免费档**（余额极低）。实测发现上游 /v1/models
//  会把付费模型一并列出，但真正调用时才会被拒。例如：
//      agnes-video-2.5  → 403 insufficient_user_quota
//                         预扣费失败，用户剩余额度: ￥0.093558，需要预扣: ￥0.600000
//  也就是说：**「出现在 /v1/models 列表里」≠「能用」**。
//  如果不过滤，用户在前端选中付费模型后只会拿到 403，体验极差。
//
//  因此这里维护一份「实测确认免费可用」的白名单，前后端共同遵守：
//    - 后端后台保存时，只写白名单内的模型；
//    - 后端 model-options 返回前再过滤一次；
//    - 前端 loadModels() 拿到结果后再过滤一次（防线前移，防止后台误开）。
//
//  ⚠️ 更新时机：Agnes 放新模型 / 调整免费范围后，需重新实测并同步三处：
//      backend/functions/_shared/modality.ts  （本文件）
//      src/lib/types.ts                       （前端兜底列表）
//      数据库 model_catalog 表                （用后台「保存并识别模型」）
// ============================================================================

/**
 * 实测 + 官方价格文档确认免费档可用的模型（每个模态的 model_id 清单）。
 *
 * 依据 Agnes 官方定价页（agnes-ai.com/docs/pricing）当前现价均为 $0 的模型：
 *   - 文本免费：agnes-2.0-flash（永久免费）、agnes-2.5-flash、agnes-3.0-flash
 *   - 图片免费：agnes-image-2.1-flash、agnes-image-2.5-flash（全分辨率 $0）
 *   - 视频免费：agnes-video-v2.0（$0/秒）、agnes-video-2.5-flash（限时 $0/秒）
 *
 * ⚠️ 注意区分「能返回 200」和「免费」：本项目账号里有一毛钱代金券，
 *    付费的 pro 系列文本模型也能被代金券垫着返回 200，但那是在烧钱，
 *    余额耗尽即报 insufficient_user_quota。所以免费判定**只以官方价格为唯一依据**。
 */
export const FREE_MODELS: Record<Modality, string[]> = {
  text: ['agnes-3.0-flash', 'agnes-2.5-flash', 'agnes-2.0-flash'],
  image: ['agnes-image-2.5-flash', 'agnes-image-2.1-flash'],
  video: ['agnes-video-2.5-flash', 'agnes-video-v2.0'],
};

/** 官方定价非 $0 的**付费**模型黑名单，即使上游列出也要挡掉。 */
export const PAID_MODELS: string[] = [
  'agnes-2.5-pro', // $0.45/$0.90 per M
  'agnes-2.5-pro-alpha', // ¥3/¥6 per M
  'agnes-2.5-pro-beta', // ¥0.7/¥2.1 per M
  'agnes-video-2.5', // $0.025/秒 起
];

/** 判断某个 model_id 是否在免费白名单内。 */
export function isFreeModel(modelId: string, type?: Modality): boolean {
  const id = String(modelId ?? '').trim();
  if (!id) return false;
  if (PAID_MODELS.includes(id)) return false;
  if (type) return FREE_MODELS[type].includes(id);
  return MODALITIES.some((m) => FREE_MODELS[m].includes(id));
}

/** 按模态过滤出全部免费模型（顺序保留白名单定义的顺序）。 */
export function filterFreeModels<T extends { id?: string; model_id?: string }>(
  items: T[],
  type: Modality,
): T[] {
  const allow = new Set(FREE_MODELS[type]);
  return items.filter((it) => allow.has(String(it.model_id ?? it.id ?? '').trim()));
}

/**
 * 各模态在完全没有配置时的兜底模型，保证前端不会空列表崩溃。
 * ⚠️ 必须与 Agnes 国内站实际提供的**免费**模型一致。
 *    agnes-image-2.0-flash 仅国际站有，国内站无，故不列入。
 *    agnes-2.5-pro / pro-alpha / pro-beta 是付费模型，勿加回。
 *    agnes-video-2.5 是付费模型（$0.025/秒），勿加回。
 */
export const FALLBACK_MODELS: Record<Modality, string[]> = {
  text: ['agnes-3.0-flash', 'agnes-2.5-flash', 'agnes-2.0-flash'],
  image: ['agnes-image-2.5-flash', 'agnes-image-2.1-flash'],
  video: ['agnes-video-2.5-flash', 'agnes-video-v2.0'],
};

export const DEFAULT_API_BASE = 'https://api.agnes-ai.cn/v1';

/** 平台默认地址：国内站。国际站为 https://apihub.agnes-ai.com/v1，但两站的 Key 不通用。 */
export const API_BASE_OPTIONS = [
  { value: 'https://api.agnes-ai.cn/v1', label: '国内站 api.agnes-ai.cn' },
  { value: 'https://apihub.agnes-ai.com/v1', label: '国际站 apihub.agnes-ai.com' },
];

/**
 * 视频时长归一化。
 * 2.5 系列（含 Flash）要求 `seconds` 为字符串且范围 4–12；
 * 旧版 v2.0 则用 num_frames / frame_rate，由调用方另行处理。
 */
export function normalizeVideoSeconds(seconds: number | string): string {
  const n = Math.round(Number(seconds) || 5);
  return String(Math.min(12, Math.max(4, n)));
}

/** 视频尺寸归一化（仅 2.5 系列用）。 */
export function normalizeVideoSize(modelId: string, size: string): string {
  const id = String(modelId ?? '');
  const upper = String(size ?? '').toUpperCase();
  // Flash 只接受 720P
  if (/video-2\.5-flash/i.test(id)) return '720P';
  if (/video-2\.5/i.test(id)) {
    const allowed = ['720P', '1080P', '1K', '2K'];
    return allowed.includes(upper) ? upper : '720P';
  }
  return size;
}
