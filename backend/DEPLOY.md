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
| `model-options` | v2 | ❌ false | 公共只读，前端拉模型列表（不回传 key），**已加免费模型白名单过滤** |
| `admin-providers` | v6 | ✅ true | 后台保存 Key + 自动识别模型（含付费模型拦截） |
| `admin-models` | v1 | ✅ true | 后台启停 / 设默认模型 |
| `chat` | v14 | ✅ true | 文本生成（按模态取 Key + 限流自动重试） |
| `image` | v14 | ✅ true | 图片生成（同上） |
| `polish` | v12 | ✅ true | 提示词润色（同上） |
| `translate` | v11 | ✅ true | 中文提示词翻译（同上） |
| `video-create` | v18 | ✅ true | 视频任务创建（2.5 新契约 + **排队自动重试**） |
| `video-status` | v14 | ✅ true | 视频进度查询（带 `model_name` + **终态回写**） |
| `payment-create` | v9 | ✅ true | 支付下单（易支付 V1，支付宝/微信双通道） |
| `payment-notify` | v4 | ❌ false | 支付异步回调（验签 + 幂等发货） |
| `payment-status` | v1 | ✅ true | 订单状态轮询 |

---

## 🚦 上游限流与自动排队（重要）

Agnes 免费档速率限制**极紧**，这是「上游被挤爆」的根因（官方文档 2026-09-23 起）：

| 模态 | 免费/默认 RPM | 说明 |
|---|---|---|
| 文本 | **10** | 原 20，官方下调 50% |
| 图片 | **20**（1K/2K）；3K/4K 仅 **1** | 按分辨率档位 |
| 视频 | **1** | 每分钟只能提交 1 个视频 |

实测：视频连续请求**第 2 次必现** 429：

```json
{"error":{"message":"您已达到免费用户的 API 速率限制。升级 Token Plan 即可解锁更高限额。",
          "code":"rate_limit_exceeded"}}
```

### 处理方式（`_shared/upstream-error.ts`）

1. **错误翻译**：按官方错误码表映射成人话给用户，原始技术细节只进日志。

   | 上游 | 用户看到 |
   |---|---|
   | 429 限流 | 当前使用人数过多，正在为你排队重试，请稍候… |
   | 502/503/504/520 | 上游服务繁忙，正在自动重试，请稍候… |
   | 401/403 | 服务配置异常，请联系管理员（API 密钥无效或已过期） |
   | 402 | 上游账户额度已耗尽，请联系管理员充值 |
   | 400 | 请求参数不被支持，请调整时长或分辨率后重试 |
   | 审核拦截 | 提示词未通过内容审核，请调整后重试 |

2. **自动重试**：撞限流时后台静默重发（指数退避 + 抖动），
   全部失败才抛友好文案。退避参数**按模态区分**（`defaultRetryOptions`）：

   | 模态 | 最大尝试 | 退避基数 | 单次上限 | 总预算 |
   |---|---|---|---|---|
   | 视频 | 4 | 6s | 25s | 100s |
   | 图片 | 3 | 4s | 15s | 60s |
   | 文本 | 3 | 3s | 12s | 45s |

   视频 RPM=1 意味着窗口长达 60s，退避基数必须足够大，否则重试全是无效请求。

3. **前端排队 UI**（`VideoGen.tsx`）：展示「前方约 N 人」「预计还需约 X 分钟」+
   滑动进度条 + 每秒倒计时；重试成功后提示「已为你排队 N 次后成功提交」。

   排队人数为**数量级估算**（上游不提供真实队列数据），文案统一带「约」。

> ⚠️ 视频排队最长约 90 秒。升级付费档后可将 `defaultRetryOptions('video')`
> 的 `totalBudgetMs` 调回 60s 内。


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
| 用户反馈「生成很慢」 | 正常：视频 RPM=1，撞限流会自动排队重试（最长约 90s）。属预期行为 |
| 视频生成记录查不到 | 已修复。历史 Bug：写入用了不存在的列 `provider_task_id`（实际是 `task_id`），Supabase insert 失败不抛异常导致记录被静默丢弃。**写库后务必检查返回值** |
| 历史列表拿不到成片地址 | 已修复。`video-status` 原先不回写终态，记录永远停在 `processing` |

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
