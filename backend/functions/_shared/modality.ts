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

/**
 * 各模态在完全没有配置时的兜底模型，保证前端不会空列表崩溃。
 * ⚠️ 必须与 Agnes 国内站实际提供的模型一致（实测 11 个：文本 6 / 图片 2 / 视频 3）。
 *    agnes-image-2.0-flash 仅国际站有，国内站无，故不列入。
 */
export const FALLBACK_MODELS: Record<Modality, string[]> = {
  text: ['agnes-3.0-flash', 'agnes-2.5-pro', 'agnes-2.5-flash', 'agnes-2.0-flash'],
  image: ['agnes-image-2.5-flash', 'agnes-image-2.1-flash'],
  video: ['agnes-video-2.5-flash', 'agnes-video-2.5', 'agnes-video-v2.0'],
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
