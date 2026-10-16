import { invokeGet } from './api'
import { FALLBACK_MODELS, type Modality, type PublicModel } from './types'

export interface LoadedModels {
  models: PublicModel[]
  defaultModel: string
  /** 数据来源：'server' = 后台已配置；'fallback' = 用了内置兜底列表 */
  source: 'server' | 'fallback'
  /** 兜底时的原因，便于在界面上给出提示 */
  reason?: string
}

const cache = new Map<Modality, { at: number; data: LoadedModels }>()
const TTL = 60_000

/**
 * 免费模型白名单（前端防线）。
 *
 * 与 backend 的 FREE_MODELS 保持一字不差。后端即使被误操作放开了付费模型，
 * 前端这里也会再拦一道，保证用户永远选不到会烧钱的模型。
 * 依据 Agnes 官方定价页现价为 $0 的模型（详见 types.ts 的 FALLBACK_MODELS 注释）。
 */
const FREE_MODEL_IDS: Record<Modality, Set<string>> = {
  text: new Set(FALLBACK_MODELS.text.map((m) => m.model_id)),
  image: new Set(FALLBACK_MODELS.image.map((m) => m.model_id)),
  video: new Set(FALLBACK_MODELS.video.map((m) => m.model_id)),
}

/**
 * 按模态加载前端可选模型。
 *
 * 严格隔离：只请求自己这一类的模型，后端 model-options 也只返回该 type，
 * 因此在图片模块里永远不可能出现文本模型。
 *
 * 再叠加免费白名单：付费模型（agnes-2.5-pro 系列、agnes-video-2.5）
 * 即使后台误开，也会在这里被过滤掉，绝不进入下拉框。
 *
 * ⚠️ 白名单只对 Agnes 官方模型生效。第三方厂商的模型（deepseek-chat、
 *    gpt-4o…）不在 Agnes 的定价体系里，用这份名单去卡会导致「后台配好了
 *    Key，页面上却一个模型都选不到」。所以先看 is_agnes 标记。
 *
 * 失败时回退到内置列表，保证界面始终可用。
 */
export async function loadModels(type: Modality, force = false): Promise<LoadedModels> {
  if (!force) {
    const hit = cache.get(type)
    if (hit && Date.now() - hit.at < TTL) return hit.data
  }

  const allowed = FREE_MODEL_IDS[type]

  // 第三方模型放行；Agnes 模型（含未标记的历史数据）必须落在白名单内
  const passWhitelist = (m: PublicModel) => m.is_agnes === false || allowed.has(m.model_id)

  try {
    const r = await invokeGet<{ models: PublicModel[]; default_model: string | null }>('model-options', { type })
    // ① 模态隔离；② 免费白名单过滤（仅 Agnes）
    const models = (r.models ?? []).filter((m) => m.type === type && passWhitelist(m))
    if (models.length === 0) throw new Error('后台尚未为该类型配置可用模型')

    let def = r.default_model ?? models.find((m) => m.is_default)?.model_id ?? ''
    // 默认模型也必须通过同样的过滤，否则退回第一个可用模型
    const defModel = models.find((m) => m.model_id === def)
    if (!defModel || !passWhitelist(defModel)) def = models[0].model_id

    const data: LoadedModels = {
      models,
      defaultModel: def,
      source: 'server',
    }
    cache.set(type, { at: Date.now(), data })
    return data
  } catch (e) {
    const data: LoadedModels = {
      models: FALLBACK_MODELS[type].map((m) => ({ ...m, type, is_default: false })),
      defaultModel: FALLBACK_MODELS[type][0].model_id,
      source: 'fallback',
      reason: (e as Error).message,
    }
    cache.set(type, { at: Date.now(), data })
    return data
  }
}

/** 后台改完配置后清缓存，让前端下一次进入页面能拿到新数据。 */
export function clearModelCache(type?: Modality) {
  if (type) cache.delete(type)
  else cache.clear()
}

/** 把模型列表转成下拉组件需要的选项格式。 */
export function toSelectOptions(models: PublicModel[]) {
  return models.map((m) => ({
    value: m.model_id,
    label: m.display_name || m.model_id,
    desc: m.is_default ? '当前默认' : undefined,
  }))
}
