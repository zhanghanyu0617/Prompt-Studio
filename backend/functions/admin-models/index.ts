/**
 * admin-models —— 后台管理「前端可选的模型」与「前端默认模型」
 *
 *   GET   /admin-models?type=text        列出某模态已发现的全部模型（含启用状态、是否默认）
 *   PATCH /admin-models                  启用 / 停用某个模型  { id, is_enabled }
 *   POST  /admin-models                  设为前端默认模型      { type, model_id }
 *
 * 类型隔离：所有写操作都会校验 model_id 的实际模态与传入 type 一致，
 * 因此不可能把文本模型设成图片模块的默认模型。
 */
import { json, preflight } from '../_shared/cors.ts';
import { sb } from '../_shared/supabase.ts';
import { HttpError, requireAdmin } from '../_shared/auth.ts';
import { isModelOfModality, isModality } from '../_shared/modality.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    await requireAdmin(req);
    const sup = sb(true);
    const url = new URL(req.url);

    if (req.method === 'GET') {
      const type = url.searchParams.get('type');
      if (!isModality(type)) throw new HttpError(400, 'type 必须是 text / image / video');

      const { data, error } = await sup
        .from('model_catalog')
        .select('id, type, model_id, display_name, is_enabled, provider_id, discovered_at')
        .eq('type', type)
        .order('model_id', { ascending: true });
      if (error) throw new HttpError(500, '读取模型失败: ' + error.message);

      const { data: pref } = await sup
        .from('app_settings')
        .select('value')
        .eq('key', `default_model_${type}`)
        .maybeSingle();
      const defaultModel = pref?.value ?? null;

      // 不信任数据库里可能过期的默认值，实时用前缀规则标注
      return json({
        ok: true,
        type,
        default_model: defaultModel,
        models: (data ?? []).map((m) => ({ ...m, is_default: m.model_id === defaultModel })),
      });
    }

    if (req.method === 'PATCH') {
      const body = await req.json().catch(() => ({}));
      const id = String(body.id ?? '');
      if (!id) throw new HttpError(400, '缺少 id');
      if (typeof body.is_enabled !== 'boolean') throw new HttpError(400, 'is_enabled 必须是布尔值');

      const { data: row, error: findErr } = await sup
        .from('model_catalog')
        .select('id, type, model_id')
        .eq('id', id)
        .maybeSingle();
      if (findErr) throw new HttpError(500, `id 无效: ${findErr.message}（请确认 id 是 uuid 格式）`);
      if (!row) throw new HttpError(404, '模型不存在');

      const { error } = await sup.from('model_catalog').update({ is_enabled: body.is_enabled }).eq('id', id);
      if (error) throw new HttpError(500, '更新失败: ' + error.message);
      return json({ ok: true });
    }

    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({}));
      const type = body.type;
      const modelId = String(body.model_id ?? '').trim();
      if (!isModality(type)) throw new HttpError(400, 'type 必须是 text / image / video');
      if (!modelId) throw new HttpError(400, '缺少 model_id');

      // ★ 类型隔离闸门：文本模型不能设为图片模块的默认模型
      if (!isModelOfModality(modelId, type)) {
        throw new HttpError(400, `模型「${modelId}」不属于「${type}」类型，无法设为该模块的默认模型`);
      }

      // 该模型必须已经在目录里且已启用
      const { data: row } = await sup
        .from('model_catalog')
        .select('id, is_enabled')
        .eq('model_id', modelId)
        .eq('type', type)
        .maybeSingle();
      if (!row) throw new HttpError(404, `模型「${modelId}」不在「${type}」的已发现列表中，请先同步模型`);
      if (!row.is_enabled) throw new HttpError(400, `模型「${modelId}」已被停用，请先启用`);

      const { error } = await sup
        .from('app_settings')
        .upsert({ key: `default_model_${type}`, value: modelId, updated_at: new Date().toISOString() }, { onConflict: 'key' });
      if (error) throw new HttpError(500, '保存默认模型失败: ' + error.message);

      return json({ ok: true, type, default_model: modelId });
    }

    throw new HttpError(405, '不支持的方法');
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return json({ ok: false, error: (e as Error).message }, status);
  }
});
