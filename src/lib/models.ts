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
 * 按模态加载前端可选模型。
 *
 * 严格隔离：只请求自己这一类的模型，后端 model-options 也只返回该 type，
 * 因此在图片模块里永远不可能出现文本模型。
 *
 * 失败时回退到内置列表，保证界面始终可用。
 */
export async function loadModels(type: Modality, force = false): Promise<LoadedModels> {
  if (!force) {
    const hit = cache.get(type)
    if (hit && Date.now() - hit.at < TTL) return hit.data
  }

  try {
    const r = await invokeGet<{ models: PublicModel[]; default_model: string | null }>('model-options', { type })
    const models = (r.models ?? []).filter((m) => m.type === type)
    if (models.length === 0) throw new Error('后台尚未为该类型配置可用模型')

    const data: LoadedModels = {
      models,
      defaultModel: r.default_model ?? models.find((m) => m.is_default)?.model_id ?? models[0].model_id,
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
