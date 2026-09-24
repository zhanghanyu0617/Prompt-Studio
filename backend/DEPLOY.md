# 部署说明

> Supabase 项目 ID：`afyeslpcmqyzajasxssh`
>
> **当前状态：后端已全部部署完成**（2026-09-24）。
> 本文档既是部署记录，也是今后改动的操作手册。

---

## ✅ 已完成的工作

### 1. 数据库（迁移 `model_api_admin` 已应用）

| 对象 | 作用 |
|---|---|
| `api_providers` | 每个模态（text/image/video）各一条记录，独立存 Base URL 与 API Key |
| `model_catalog` | 从上游 `/v1/models` 自动识别到的模型，含启用状态、是否默认 |
| `app_settings` | 记录每个模态前端默认使用哪个模型 |
| `public_model_options` | 安全视图，供前端只读，**不包含 api_key** |

建表脚本在 [`sql/01_model_admin.sql`](./sql/01_model_admin.sql)（幂等，可重复执行）。

已把原有的 `AGNES_API_KEY` 迁移进三条 `api_providers` 记录（均为 active，base 为国内站）。
`model_catalog` 已预置 **11 个实测可用的模型**：

| 模态 | 数量 | 模型 |
|---|---|---|
| text | 6 | `agnes-2.0-flash` `agnes-2.5-flash` `agnes-2.5-pro` `agnes-2.5-pro-alpha` `agnes-2.5-pro-beta` `agnes-3.0-flash` |
| image | 2 | `agnes-image-2.1-flash` `agnes-image-2.5-flash` |
| video | 3 | `agnes-video-2.5` `agnes-video-2.5-flash` `agnes-video-v2.0` |

前端默认模型：`agnes-3.0-flash` / `agnes-image-2.5-flash` / `agnes-video-2.5-flash`。

> ⚠️ `agnes-image-2.0-flash` 对这把 Key **不存在**，所以没有预置。

### 2. Edge Functions（全部已部署）

| 函数 | 版本 | verify_jwt | 说明 |
|---|---|---|---|
| `model-options` | v1 | ❌ false | 公共只读，前端拉模型列表（不回传 key） |
| `admin-providers` | v1 | ✅ true | 后台保存 Key + 自动识别模型 |
| `admin-models` | v1 | ✅ true | 后台启停 / 设默认模型 |
| `chat` | v10 | ✅ true | 文本生成（已改为按模态取 Key） |
| `image` | v9 | ✅ true | 图片生成 |
| `polish` | v7 | ✅ true | 提示词润色 |
| `translate` | v7 | ✅ true | 中文提示词翻译 |
| `video-create` | v11 | ✅ true | 视频任务创建（2.5 新契约） |
| `video-status` | v9 | ✅ true | 视频进度查询（带 `model_name`） |

> `chat` / `image` / `polish` / `translate` 原先引用的是**旧版 `agnes.ts`**，
> 本次一并重新部署，现在四个函数都走新的「按模态取 Key + 按模态取默认模型」逻辑。

### 3. 本地重新部署脚本

[`build_payload.py`](./build_payload.py) 负责把 `functions/<name>/index.ts`
与其依赖的 `_shared/*.ts` 组装成扁平结构（`../_shared/x.ts` → `./x.ts`），
再喂给 Supabase 的部署接口。新增函数时先在脚本顶部的 `DEPS` 里登记依赖即可：

```bash
python3 build_payload.py chat          # 生成 /tmp/payload_chat.json
```

---

## 🔧 日常操作

### 改 API Key / 切默认模型

1. 用管理员账号登录 → 左侧菜单 **「模型与 API」**
2. 切到 **文本** / **图片** / **视频** 标签，各自独立填写
3. 粘贴 Key → 点「保存并识别模型」→ 系统调 `GET /v1/models` 自动筛选本模态模型写入目录
4. 列表里 ★ 设为前端默认，⚡ 停用不想暴露给用户的模型

三种模态的 Key 与模型列表完全独立。

### 重新部署某个函数

```bash
python3 build_payload.py <name>
# 再把 /tmp/payload_<name>.json 交给部署工具
```

---

## 🛡 类型隔离是怎么保证的

四重保险，任意一层都能拦住串类型：

1. **识别阶段**：`admin-providers` 只把 `inferModality() === 当前type` 的模型写入数据库。
2. **保存阶段**：`admin-models` 的 `assertModality()` 拒绝对不匹配的 `model_id` 设默认模型。
3. **读取阶段**：`model-options` 只返回请求的那个 `type`。
4. **前端**：`loadModels(type)` 先按 type 请求，拿到结果后再 `filter(m => m.type === type)` 一次。

判断依据是模型名前缀（`agnes-image-` → 图片，`agnes-video-` → 视频，其余 → 文本），
规则**只写在 `_shared/modality.ts` 一个文件里**。以后 Agnes 改名只改那一处。

已实测验证：`model-options?type=text|image|video` 三组返回**零交叉**。

---

## ⚠️ 域名注意事项（踩过的坑）

线上这把 Key 属于 **国内站**，必须用 `https://api.agnes-ai.cn/v1`。

| 域名 | 结果 |
|---|---|
| `https://api.agnes-ai.cn/v1` | ✅ 200 |
| `https://apihub.agnes-ai.com/v1` | ❌ 401 Invalid token |

**两站的 Key 不通用**，换域名必须同时换 Key。详见 [`PROBE_FINDINGS.md`](./PROBE_FINDINGS.md)。

---

## 🔍 排查

| 现象 | 原因 / 处理 |
|---|---|
| 保存 Key 后提示「上游返回 401」 | Key 无效，或站点选错了（国内站 Key 不能用国际站域名） |
| 提示「其中没有属于「X」类型的模型」 | 该 Key 的账号权限不覆盖这个模态，换一把 Key |
| 前端下拉框显示内置兜底模型 | `model-options` 没部署成功，或该模态没配 Key |
| 视频一直排队不出结果 | 确认 `video-status` 带了 `model_name`（新版已带） |
| 视频报分辨率错误 | 2.5 Flash 只接受 `720P`，前后端都已强制 |
| 视频报 `seconds` 字段错误 | 2.5 系列只接受 `seconds`（字符串 4–12），**不接受 `duration` / `num_frames` / `frame_rate`** |
| 报「「text」模态还没有配置 API Key」 | 去后台「模型与 API」对应标签页填 Key |

---

## 🧹 待清理

`tmp-probe` 这个临时探测函数**仍在项目里**（已被替换为空壳，返回 410）。

当前可用的工具集不提供「删除 Edge Function」的能力，需要你手动删：

> Supabase Dashboard → Edge Functions → `tmp-probe` → Delete

---

## ↩️ 回滚

- **前端**：`git revert` 对应提交（后端改动与前端解耦）。
- **后端**：`_shared/providers.ts` 在数据库没有可用 Key 时会自动回落到
  环境变量 `AGNES_API_KEY` / `app_secrets` 表，所以即使清空后台 Key，旧逻辑仍能跑。
- **数据库**：`drop table public.model_catalog, public.api_providers, public.app_settings cascade;`
