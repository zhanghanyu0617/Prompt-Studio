export interface UserProfile {
  id: string
  email: string | null
  nickname: string | null
  role: 'user' | 'personal' | 'creator' | 'studio' | 'admin' | 'super_admin'
  vip_expires_at: string | null
  created_at: string
}

export interface UserQuota {
  user_id: string
  text_remaining: number
  image_remaining: number
  video_remaining: number
  updated_at: string
}

export interface VideoPool {
  used: number
  limit: number
  remaining: number
}

export interface GenerationRecord {
  id: string
  type: 'text' | 'image' | 'video'
  prompt: string
  result_url: string | null
  status: string
  credits_used: number
  created_at: string
  expires_at: string | null
}

export interface ModelOption {
  id: string
  name: string
  model_id: string
  type: 'text' | 'image' | 'video'
  is_active: boolean
}

/** 三种模态，前端各模块严格按此分组，互不串门。 */
export type Modality = 'text' | 'image' | 'video'

/** 后台 provider（API Key）记录，key 已脱敏。同一模态可有多条，构成「号池」。 */
export interface ProviderRow {
  id: string
  type: Modality
  name: string
  api_base: string
  api_key_masked: string
  has_key: boolean
  is_active: boolean
  last_checked_at: string | null
  last_error: string | null
  created_at: string
  model_count: number
  /** —— 号池相关 —— */
  /** 显示名，如「主号」「备用号1」 */
  label: string | null
  /** 优先级，越小越先用 */
  priority: number
  /** 在号池中的顺序（1 开始）；未启用时为 null */
  pool_index: number | null
  /** 启用中且不在冷却里 —— 真正会被请求命中的 Key */
  in_use: boolean
  /** 是否因限流处于冷却中 */
  cooling: boolean
  /** 冷却剩余秒数，未冷却为 0 */
  cooldown_sec: number
  limited_until: string | null
  last_used_at: string | null
  is_available: boolean | null
}

/** 后台看到的单个模型（含启用状态）。 */
export interface CatalogModel {
  id: string
  type: Modality
  model_id: string
  display_name: string
  is_enabled: boolean
  provider_id: string
  discovered_at: string
  is_default?: boolean
}

/** 前端页面读到的模型选项（不含任何敏感信息）。 */
export interface PublicModel {
  type: Modality
  model_id: string
  display_name: string
  is_default: boolean
  /**
   * 该模型是否由 Agnes 官方提供。
   *
   * 用途：免费白名单（FREE_MODEL_IDS）是按 Agnes 官方定价页整理的，
   * **只对 Agnes 成立**。第三方厂商的模型（deepseek-chat、gpt-4o…）
   * 不能拿这份白名单去卡，否则用户在后台配好了 Key 却在页面上选不到模型。
   *
   * 未标记（undefined）时按 Agnes 处理，保证历史数据行为不变。
   */
  is_agnes?: boolean
}

export const MODALITY_LABEL: Record<Modality, string> = {
  text: '文本',
  image: '图片',
  video: '视频',
}

/**
 * 后端还没部署 / 还没填 key 时的兜底模型，保证前端下拉框不会空掉导致无法操作。
 *
 * ⚠️ 这份列表必须与 Agnes 国内站（api.agnes-ai.cn）实际提供的**免费**模型一致，
 *    否则会出现「选了模型但调用 403 insufficient_user_quota」的假象。
 *    依据官方定价页（agnes-ai.com/docs/pricing）现价 $0 的模型：
 *      文本 3（2.0-flash / 2.5-flash / 3.0-flash）、图片 2、视频 2。
 *    pro 系列（2.5-pro / pro-alpha / pro-beta）与 agnes-video-2.5 是付费模型，已剔除。
 *    注意 agnes-image-2.0-flash 只有国际站有，国内站没有，故不列入。
 *    每次 Agnes 调整价格或模型后，这个列表和 backend 的 FALLBACK_MODELS 都要同步。
 */
export const FALLBACK_MODELS: Record<Modality, { model_id: string; display_name: string }[]> = {
  text: [
    { model_id: 'agnes-3.0-flash', display_name: 'Agnes 3.0 Flash' },
    { model_id: 'agnes-2.5-flash', display_name: 'Agnes 2.5 Flash' },
    { model_id: 'agnes-2.0-flash', display_name: 'Agnes 2.0 Flash' },
  ],
  image: [
    { model_id: 'agnes-image-2.5-flash', display_name: 'Agnes Image 2.5 Flash' },
    { model_id: 'agnes-image-2.1-flash', display_name: 'Agnes Image 2.1 Flash' },
  ],
  video: [
    { model_id: 'agnes-video-2.5-flash', display_name: 'Agnes Video 2.5 Flash' },
    { model_id: 'agnes-video-v2.0', display_name: 'Agnes Video V2.0' },
  ],
}

export const IMAGE_RATIOS = ['1:1', '3:4', '4:3', '16:9', '9:16', '2:3', '3:2', '21:9']
export const IMAGE_RESOLUTIONS = [
  { key: '1K', cost: 1 },
  { key: '2K', cost: 2 },
  { key: '3K', cost: 4 },
  { key: '4K', cost: 8 },
]
export const VIDEO_RESOLUTIONS = [
  { key: '720P', costPerSec: 1 },
  { key: '1080P', costPerSec: 2 },
  { key: '1K', costPerSec: 4 },
  { key: '2K', costPerSec: 8 },
]
export const IMAGE_STYLES = {
  基础: ['写实', '动漫', '水彩', '油画', '素描'],
  氛围: ['赛博朋克', '电影质感', '梦幻', '复古'],
  设计: ['3D渲染', '扁平插画', '极简', '科技感'],
} as const
