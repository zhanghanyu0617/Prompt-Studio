# 部署结果清单

部署时间：2026-09-24
Supabase 项目：`afyeslpcmqyzajasxssh`（Prompt-Studio）

---

## 一、本次做了什么

把「后台可配置 API Key + 模型，且文本/图片/视频严格隔离」这套功能
**真正部署到了线上**，而不是只交付源码。

之前遗留的问题：`chat` / `image` / `polish` / `translate` 四个函数
引用的还是**旧版 `agnes.ts`**，导致线上处于「半更新」状态
（新后台已就绪，但生成接口仍走旧逻辑、旧模型默认值）。
本次把这四个函数一并重新部署，全链路打通。

---

## 二、数据库

迁移 `model_api_admin` 已应用。

| 表 / 视图 | 说明 |
|---|---|
| `api_providers` | 3 条记录（text / image / video），各自独立 Base URL + API Key |
| `model_catalog` | 11 个实测可用模型，带启用状态与默认标记 |
| `app_settings` | 各模态前端默认模型 |
| `public_model_options` | 只读安全视图，**不含 api_key** |

原有 `AGNES_API_KEY` 已迁移进三条 provider 记录，base 均为国内站 `https://api.agnes-ai.cn/v1`。

---

## 三、Edge Functions

### 第一轮（2026-09-24）

| 函数 | 版本 | verify_jwt | 本次动作 |
|---|---|---|---|
| `model-options` | v1 | false | 新建 |
| `admin-providers` | v1 | true | 新建 |
| `admin-models` | v1 | true | 新建 |
| `chat` | **v10** | true | **重新部署**（旧→新 agnes.ts） |
| `image` | **v9** | true | **重新部署** |
| `polish` | **v7** | true | **重新部署** |
| `translate` | **v7** | true | **重新部署** |
| `video-create` | v11 | true | 重写为新契约 |
| `video-status` | v9 | true | 重写为新契约 |

### 第二轮（2026-10-02）—— 上游错误翻译 + 排队自动重试

新增 `_shared/upstream-error.ts`（把 429/限流/过载的原始英文错误翻译成
人话文案，并做指数退避自动重试），六个生成类函数全部重新部署以带上它。

| 函数 | 版本 | verify_jwt | files | 本次动作 |
|---|---|---|---|---|
| `video-create` | **v16** | true | 11 | 带 `upstream-error.ts` 重发 |
| `video-status` | **v13** | true | 10 | 同上 |
| `chat` | **v14** | true | 10 | 同上 |
| `polish` | **v12** | true | 10 | 同上 |
| `translate` | **v11** | true | 10 | 同上 |
| `image` | **v14** | true | 11 | 同上（另含 `storage.ts`） |

> 说明：`video-create` / `image` 因依赖 `storage.ts`（结果转存）为 11 个文件，
> 其余四个为 10 个。所有函数均 `verify_jwt: true`。

**构建器修复**：`backend/build_payload.py` 原先不输出 `project_id`，
导致重新生成的 payload 缺该必填字段。已改为在文件顶部定义
`PROJECT_ID` 常量并写入返回值，避免每次手工补。

**探活验证**（无 Authorization 头，应被网关拦在 401 —— 证明模块解析成功）：

```
video-create   HTTP 401 | Missing authorization header
video-status   HTTP 401 | Missing authorization header
chat           HTTP 401 | Missing authorization header
image          HTTP 401 | Missing authorization header
polish         HTTP 401 | Missing authorization header
translate      HTTP 401 | Missing authorization header
```

若任一函数模块缺失，返回的会是 500 + `Module not found`，而非 401。

---

## 四、验证结果

### 1. 类型隔离（核心需求）✅

```
=== text ===
default: agnes-3.0-flash
  agnes-2.0-flash / agnes-2.5-flash / agnes-2.5-pro
  agnes-2.5-pro-alpha / agnes-2.5-pro-beta / agnes-3.0-flash ★
  隔离校验: PASS

=== image ===
default: agnes-image-2.5-flash
  agnes-image-2.1-flash / agnes-image-2.5-flash ★
  隔离校验: PASS

=== video ===
default: agnes-video-2.5-flash
  agnes-video-2.5 / agnes-video-2.5-flash ★ / agnes-video-v2.0
  隔离校验: PASS
```

三组返回**零交叉** —— 图片列表里不可能出现文本模型。

### 2. 函数加载 ✅

四个重新部署的函数都能正确解析模块依赖并返回预期的鉴权错误（而非 500 模块找不到）：

```
chat          → 401
polish        → {"ok":false,"error":"未登录或登录已过期"}
image         → {"ok":false,"error":"未登录或登录已过期"}
video-status  → {"ok":false,"error":"未登录或登录已过期"}
```

### 3. 前端构建 ✅

```
tsc --noEmit && vite build
✓ 2007 modules transformed
dist/assets/index-CSVAro4b.js  642.03 kB │ gzip: 184.41 kB
✓ built in 2.31s
```

### 4. 前端接入 ✅

`Chat.tsx` / `ImageGen.tsx` / `VideoGen.tsx` 三个页面都已移除硬编码模型列表，
改为 `loadModels('text'|'image'|'video')` 动态拉取，且各自只请求自己那一类。

---

## 五、安全清理

`tmp-probe` 是联调期临时部署的探测函数，原本 `verify_jwt: false` 且会
把上游接口的原始返回（含 request id、错误详情）直接吐出来。

**已替换为空壳**：现在固定返回 `410 gone`。

```
$ curl -X POST .../tmp-probe
gone
HTTP 410
```

⚠️ **仍需你手动删除**（当前工具集不提供删除函数的能力）：
> Supabase Dashboard → Edge Functions → `tmp-probe` → Delete

---

## 六、遗留事项

1. **删除 `tmp-probe`** —— 见上。
2. **视频成功路径未端到端跑通** —— 探测期间触发了免费档 `429 rate_limit_exceeded`，
   新契约（`mode` + `seconds` + `size` + `aspect_ratio`）是依据官方文档
   + 400 报错信息反推的，建议上线后用真实 prompt 跑一次确认。
3. **CNB 未登录** —— `cnb status` 显示未授权。若需要读 CNB 私有仓库里的
   Cloudflare 密钥，需要你先执行 `cnb login`。

---

## 七、第三轮：视频排队重试实测 + 生成记录落库修复

### 7.1 排队重试：从「等 45 秒还是失败」到「排队后成功」

线上压测发现 Agnes 免费档视频 `RPM=1` 的实际恢复窗口比文档写的 60 秒更长。

**修复前**（退避 6→12→24s，3 次重试，总预算 100s）：

```
第 2 次请求 → HTTP 429
{"ok":false,"error":"当前使用人数过多，正在为你排队重试，请稍候…（已自动重试 3 次）"}
耗时 45.4s —— 用户白等 45 秒拿到失败
```

**修复后**（`maxAttempts:5, baseDelayMs:8000, maxDelayMs:30000, totalBudgetMs:150000`）：

| 请求 | 耗时 | 排队重试 | 结果 |
|---|---|---|---|
| 第 1 次 | 27s | 2 次 | ✓ 成功 |
| 第 2 次 | 87s | 4 次 | ✓ 成功 |

最终回归（连发 3 次，间隔数秒）：

| 请求 | 耗时 | 排队重试 | 累计排队 | 结果 |
|---|---|---|---|---|
| 第 1 次 | 2s | 0 | — | ✓ 直接成功 |
| 第 2 次 | 86s | 4 | 85s | ✓ 排队后成功 |
| 第 3 次 | 88s | 4 | 85s | ✓ 排队后成功 |

**3/3 全部成功**。被限流的两次各自动重试 4 轮、静默等待 85 秒后仍拿到 `video_id`。

关键：用户全程只看到「当前使用人数过多，正在排队…前方约 N 人，预计还需约 X 秒」，
不会看到任何 429 英文原文。

### 7.2 修复生成记录静默丢失（严重）

`generation_records` 表里 **video 类型行数为 0**，尽管已成功生成多个视频。

**根因**：`video-create` 的 insert 用了不存在的列 `provider_task_id`。
Supabase 的 insert 失败时不抛异常、只在返回值里带 `error` 字段，而代码没有检查，
于是每条记录都被静默丢弃 —— 后果是视频不进历史、额度扣减失去审计线索。

**修复**：
1. `video-create`：字段改为正确的 `task_id`，显式检查 `error` 并打日志，
   同时补写 `negative_prompt` / `params`。
2. `video-status`：原先只查上游、**从不落库**，导致记录永远停在 `processing`。
   现按 `task_id + user_id + status='processing'` 三条件安全回写
   `result_url` / `completed_at`（完成）或 `error_message`（失败）。
   三重条件同时保证「不重复写」与「不越权改他人记录」。

**修复后实测**：

```
task_id          task_fxOSN2sRkyHfBSMFfqIy2s1OdAkzZLrQ
type             video
status           completed
credits_used     8
has_url          true
has_completed_at true
```

### 7.3 本轮部署版本

| 函数 | 版本 | 状态 |
|---|---|---|
| `video-create` | **v18** | ACTIVE |
| `video-status` | **v14** | ACTIVE |

### 7.4 遗留事项（更新）

1. **`tmp-probe` 仍需手动删除** —— 见第五节。
2. ~~视频端到端未跑通~~ → **已跑通**：创建 → 轮询至 `completed` →
   拿到 MP4 → 记录落库，全链路验证通过。
3. 前端 `prompt-studio-7fc.pages.dev` 已通过 CNB 流水线部署，线上 bundle
   确认含排队 UI 文案。

---

## 八、号池轮换（多 Key 容灾）

### 8.1 背景

Agnes 免费档限流极紧（官方文档：文本 RPM 10、图片 1K/2K RPM 20/10、
3K/4K RPM 1、**视频 RPM 1**）。单账号跑视频基本是「每分钟只能出 1 个」，
高峰期直接表现为「上游被挤爆」。

解决方案：**一个模态配多把 Key 组成号池**。注册第二个账号后，
把新 Key 作为「备用号」加入，主号撞限流时立刻切备用号，
可用容量翻倍，且不增加用户等待。

### 8.2 两级容错

```
用户请求
   │
   ├─ 第 1 级：poolFetch —— 号池轮换（不等待）
   │     用「主号」发请求
   │       ├─ 成功 → 返回
   │       └─ 429 / 502 / 503 / 504 / 520（可重试类）
   │             ├─ markKeyLimited() 标记该 Key 冷却 60s
   │             └─ 立刻改用「备用号」重发   ← 无等待
   │
   └─ 第 2 级：withUpstreamRetry —— 指数退避排队
         仅当号池里**所有** Key 都被限流时触发
         视频：5 次尝试 / 基数 8s / 上限 30s / 总预算 150s
```

**设计取舍**：非限流类错误（401 鉴权、402 额度、400 参数、内容审核）
**不切换 Key** —— 换一把 Key 也是同样的结果，直接抛错更省钱省时。

### 8.3 冷却机制

- `api_providers.limited_until` 记录冷却截止时间，默认 60 秒（对齐官方限流窗口）。
- **冷却中的 Key 排到队尾，而不是被剔除**：
  - 排在队尾 → 优先用健康 Key，省掉一次「发出去被拒再切换」的往返；
  - 不剔除 → 万一全部冷却，仍有 Key 可试，交给第 2 级排队重试，
    而不是直接报「没配置 API Key」。
- 冷却到期自动恢复参与轮换，**无需人工干预**。
- 后台可点「立即恢复」手动清除冷却（`PATCH { reset_limit: true }`）。

### 8.4 当前号池

| 模态 | 主号（priority 10） | 备用号（priority 20） |
|---|---|---|
| 文本 | `sk-RIsgC****` | `sk-Oqrz4****` |
| 图片 | `sk-RIsgC****` | `sk-Oqrz4****` |
| 视频 | `sk-RIsgC****` | `sk-Oqrz4****` |

> 之前阻止「同一模态多条 is_active」的唯一索引
> `api_providers_one_active_per_type` 已 **drop** —— 多把同时启用正是号池的前提。

### 8.5 后台管理

`admin-providers` 新增能力：

| 接口 | 说明 |
|---|---|
| `POST ?action=add` | 强制新增一条（不覆盖已有），用于加备用号 |
| `PATCH { priority }` | 调整优先级（越小越优先） |
| `PATCH { label }` | 改备注名 |
| `PATCH { reset_limit: true }` | 清除限流冷却，立刻回归号池 |

`GET` 返回新增字段：`label`、`priority`、`pool_index`（实际顺位）、
`in_use`、`cooling`、`cooldown_sec`、`limited_until`、`last_used_at`、`is_available`。

后台「模型与 API」页面已改为号池面板，支持：查看顺位、上下移、
启停、编辑换 Key、删除、冷却「立即恢复」、添加 Key。

### 8.6 验证记录

| 验证项 | 结果 |
|---|---|
| 错误分类（含 520） | 14/14 通过 |
| 号池排序（冷却让位、全冷却不丢 Key、三 Key 中间冷却） | 5/5 通过 |
| 7 个函数 `deno check` | 全部 exit 0 |
| 两把 Key 实测可用 | chat 200 + `/v1/models` 200 |

### 8.7 本次部署版本

| 函数 | 版本 | 状态 |
|---|---|---|
| `admin-providers` | **v9** | ACTIVE |
| `chat` | **v17** | ACTIVE |
| `image` | **v17** | ACTIVE |
| `polish` | **v15** | ACTIVE |
| `translate` | **v14** | ACTIVE |
| `video-create` | **v21** | ACTIVE |
| `video-status` | **v17** | ACTIVE |

前端 `prompt-studio-7fc.pages.dev` 已通过 CNB 流水线重新构建部署，
线上 bundle 确认含号池界面文案（「号池」「顺位」「立即恢复」「添加 Key 到号池」）。

### 8.8 部署事故复盘：BOOT_ERROR（已修复）

**现象**：号池第一轮部署后，7 个函数全部返回
`503 {"code":"BOOT_ERROR","message":"Function failed to start"}`，
而未被改动的函数（`model-options` 200、`admin-stats` / `admin-models` / `cleanup` 401）完全正常。

**根因**：`deploy_edge_function` 的 `files[].content` 参数期望的是**文件内容本身**，
我误把**文件路径字符串**（如 `"/tmp/dep/chat/index.ts"`）传了进去。
Supabase 收到路径后无法解析模块，运行时启动即失败。

**定位方法**：做了一次对照实验 —— 对比「我改过的函数」与「我没碰过的函数」，
前者全 503、后者全正常，从而排除平台故障，锁定为自己的部署问题。

**修复**：用 `mk_deploy.py` 读取真实文件内容后重新部署。
脚本内置自检：若任一 `content` 以 `/tmp/` 开头即报错退出，防止同样的错误再次发生。

**修复后验证**：7/7 函数全部返回 `401 {"ok":false,"error":"未登录或登录已过期"}`，
即「函数在线 + 匿名被正确拦截」的健康状态。

### 8.9 号池运行态

| 模态 | 主号（priority 10） | 备用号（priority 20） | 冷却状态 |
|---|---|---|---|
| text | `sk-RIsgC****` | `sk-Oqrz4****` | 均无冷却 |
| image | `sk-RIsgC****` | `sk-Oqrz4****` | 均无冷却 |
| video | `sk-RIsgC****` | `sk-Oqrz4****` | 均无冷却 |

6 条记录的 `limited_until`、`last_error` 均为 `null`，`is_available` 均为 `true`。

---

## 九、厂商隔离（第三方 Key 支持）

### 9.1 背景

号池最初只服务单一厂商（Agnes 的多个账号）。当需要在后台「模型与 API」中
接入**第三方**（OpenAI / DeepSeek / 中转聚合平台等）的 Key 时，暴露出三处
把「Agnes 专属规则」误当成「所有厂商通用」的硬冲突。

### 9.2 冲突清单

| # | 位置 | 冲突表现 | 根因 |
|---|---|---|---|
| 1 | `admin-providers` 的 `discoverAndStore` | 第三方 Key 保存成功，但**一个模型都识别不出来**，报「均为付费模型，已全部排除」 | `FREE_MODELS` 白名单是按 Agnes 官方定价页写的模型 id，第三方模型名（`deepseek-chat`、`gpt-4o`…）全部不在名单内，被当成付费模型拦掉 |
| 2 | `model-options` + `src/lib/models.ts` | 即使模型进了目录，前端下拉框里也**看不见** | 两层白名单过滤，同样的 Agnes 专属名单 |
| 3 | `agnes.ts` 的 `poolFetch` | 请求**提前失败**，备份机制形同虚设 | 轮换在整池内进行，而模型名只在同一厂商内通用；跨厂商换 Key 会被上游以 400/404 拒绝，而这两类错误分类为「不可重试」，`poolFetch` 直接抛出、不再继续切 |

**结论**：换 Key 的前提是「换个凭证，请求还能被理解」。同厂商内模型 id 通用，
跨厂商完全不成立 —— 所以轮换必须锁死在厂商边界内。

### 9.3 修复设计

以 **`api_base` 作为厂商标识**（同一厂商的所有账号共享模型 id）：

```
用户选中模型
   ↓
vendorOfModel(model_id)   读 model_catalog.provider_id → api_providers.api_base
   ↓
pickVendorPool(池, api_base)   只取该厂商的 Key，冷却中的排后
   ↓
poolFetch 在该厂商内轮换 → 全被限流才进入 withUpstreamRetry 退避排队
```

关键改动：

| 文件 | 变更 |
|---|---|
| `_shared/modality.ts` | 新增 `isAgnesBase()`（含防域名伪装）；新增 `inferModalityOrNull()` 区分「猜不出」与「真的是文本」；修复 `prettyName()` 硬编码 `Agnes ` 前缀；新增 `isNonGenerationModel()` 过滤 embedding/whisper/rerank |
| `_shared/providers.ts` | 新增 `pickVendorPool()`、`vendorList()`、`vendorOfModel()`（60s 缓存，随 `invalidateProviderCache` 失效） |
| `_shared/agnes.ts` | `poolFetch` 增加 `apiBase` 参数；四个调用方先解析厂商再请求 |
| `admin-providers` | 白名单改为仅当 `isAgnesBase(base)` 时生效；模态判定在「命名推断失败」时对第三方厂商回退到用户所选标签页 |
| `model-options` | 同样按厂商过滤；新增 `is_agnes` 字段供前端判断 |
| 前端 `Models.tsx` | 号池面板显示厂商主机名（第三方用靛蓝色标识）；多厂商时提示轮换边界；说明可填任意 OpenAI 兼容地址 |

### 9.4 行为对照

| 场景 | 修复前 | 修复后 |
|---|---|---|
| Agnes 多个账号互为备份 | 正常轮换 | **完全不变**（同 api_base 同组） |
| 第三方多个账号互为备份 | 正常轮换 | 正常轮换（各自同组） |
| Agnes + 第三方并存 | 跨厂商切换 → 400/404 提前失败 | 各成一池、互不切换；按模型归属自动选路 |
| Agnes 单厂商 + 付费模型 | 被白名单过滤 | **完全不变** |
| 第三方模型名 | 被当付费模型拦掉 | 放行（不做 Agnes 白名单过滤） |

### 9.5 验证记录

| 验证项 | 结果 |
|---|---|
| `deno check` 8 个函数 | 8/8 exit 0 |
| 厂商识别（含域名伪装防护） | 9/9 通过 |
| 轮换范围锁定 | 6/6 通过 |
| 模态推断与品牌前缀 | 7/7 通过 |
| 服务型模型过滤 | 6/6 通过 |
| **合计** | **32/32 通过** |
| Agnes 配置回归（模型列表、默认模型、付费过滤） | 与修复前完全一致 |

### 9.6 本次部署版本

| 函数 | 版本 |
|---|---|
| `admin-providers` | **v10** |
| `chat` | **v18** |
| `image` | **v18** |
| `polish` | **v16** |
| `translate` | **v15** |
| `video-create` | **v22** |
| `video-status` | **v18** |
| `model-options` | **v3** |

### 9.7 使用方式

1. 后台 →「模型与 API」→ 选模态（文本 / 图片 / 视频）标签页
2. 点「添加到号池」，填 **API Key** 与 **接口地址**（Base URL）
   - Agnes：点预设按钮，或手填 `https://api.agnes-ai.cn/v1`
   - 第三方：直接填该平台的 OpenAI 兼容地址，如 `https://api.deepseek.com/v1`
3. 点「保存并识别模型」，系统自动拉取该平台的 `/v1/models` 并写入目录
4. 用「上移 / 下移」调整顺位 —— **只在同一厂商内比较才有意义**
5. 前端用户在下拉框中看到的是所有厂商的模型汇总，选中后自动用对应厂商的 Key

**注意事项**：
- 第三方平台需兼容 OpenAI 格式（`/chat/completions`、`/images/generations`）
- 视频查询端点 `/agnesapi` 是 Agnes 专有的，第三方视频模型无法查询进度
- 不同厂商之间**不互为备份**：一家挂了不会自动切到另一家

---

## 十、同域反向代理（修复国内网络登录失败）

### 10.1 现象

登录页输入账号密码后提示 **`Failed to fetch`**，反复重试均如此；
浏览器 Network 面板里那条 `POST /auth/v1/token` 是红色失败，**没有任何 HTTP 状态码**。

### 10.2 根因

`Failed to fetch` 是浏览器 **fetch 在传输层就失败了**，不是服务器返回的错误。
拿不到状态码，说明请求根本没到服务器。

前端原本直连：

```
https://afyeslpcmqyzajasxssh.supabase.co
```

该域名在部分网络（尤其国内移动网络）下无法直连 —— DNS 污染或连接被重置。
于是登录、加载模型、读写数据**全线失败**，而用户只能看到一个毫无信息量的
`Failed to fetch`。

> 注意区分：这不是 Supabase 项目被暂停、也不是密钥过期。
> 项目本身健康（服务端调用均可正常返回），失败发生在用户到服务器之间的链路上。

### 10.3 修复思路

站点本身跑在 Cloudflare Pages 上，用户能打开页面 → 说明**站点域名是通的**。
因此把 Supabase 请求也搬到同一个域名下，由 Pages Function 转发：

```
浏览器 → https://prompt-studio-7fc.pages.dev/sb/auth/v1/token
              ↓  Cloudflare Pages Function（同域，不被拦截）
         https://afyeslpcmqyzajasxssh.supabase.co/auth/v1/token
```

同域请求还顺带免掉了跨域预检，比直连更快。

### 10.4 实现

| 文件 | 作用 |
|---|---|
| `functions/sb/[[path]].ts` | 代理本体。转发 `/sb/*` → 上游；保留 `Authorization`/`apikey` 等全部头，仅归一 `Origin`；透传请求体（含 Storage multipart 上传）；剥离 `content-encoding`/`content-length`/`transfer-encoding`；3xx 的 `Location` 改回同域；`/sb/__health` 供自检 |
| `src/lib/supabase.ts` | 新增 `SUPABASE_URL`：生产用 `${location.origin}/sb`，开发直连上游 |
| `src/lib/api.ts` | 三处手工拼 URL 与 Storage 地址统一改用 `SUPABASE_URL`；`publicStorageUrl()` 额外把历史 `supabase.co` 绝对地址改写为代理地址 |

**为什么用 `location.origin` 而不是写死域名**：将来绑定自有域名时无需改代码。

**为什么保留直连分支**：本地 `vite dev` 没有 Pages Function，强行走 `/sb` 会全挂。

### 10.5 分两步上线（关键）

直接切前端有风险：万一 Pages Function 没被部署（例如 wrangler 未识别
`functions/` 目录），全站会立刻 404。因此分两次提交：

1. **先只加代理**，部署后验证 `/sb/__health` 返回 200、`/sb/auth/v1/token`
   能返回正常业务响应 —— 确认代理真实生效；
2. **再切前端 baseURL**，部署。

### 10.6 验证记录

| 验证项 | 结果 |
|---|---|
| `/sb/__health` | 200，返回 `{ok:true, proxying:...}` |
| `/sb/auth/v1/token`（错误密码） | 400 `invalid_credentials` —— 链路通，业务响应正常 |
| `/sb/functions/v1/model-options` | 200，正常返回模型列表（含 `is_agnes` 标记） |
| `/sb/rest/v1/...` | 200 |
| **浏览器端到端**（Playwright 真实点击登录） | 请求 URL 为 `https://prompt-studio-7fc.pages.dev/sb/auth/v1/token`，**零失败请求**，页面提示「邮箱或密码错误」而非 `Failed to fetch` |
| `index.html` 缓存头 | `max-age=0, must-revalidate` —— 刷新即拿新版本，无需清缓存 |

### 10.7 排障提示

以后再遇到 `Failed to fetch`，按这个顺序查：

1. 打开 `https://<站点域名>/sb/__health`
   - 返回 200 → 代理正常，问题在别处
   - 404 → Pages Function 没部署成功（检查 `functions/` 是否被 wrangler 识别）
   - 502 → 代理在，但上游不可达（Supabase 项目被暂停 / 上游故障）
2. 看 Network 里失败请求的域名
   - 是 `supabase.co` → 前端没走代理（旧缓存或构建变量没更新）
   - 是本站域名 → 看 `/sb/__health` 的判断结果
3. 若 `Failed to fetch` 变成「邮箱或密码错误」，说明**网络已通**，剩下的是账号问题

---

## 十一、支付网关停运与「可配置化」改造

### 11.1 现象

点「请作者喝奶茶 ¥199」后提示 **`支付网关异常（HTTP 405），请稍后再试`**。

### 11.2 根因：网关本身已经停运

逐层探测 `pay.flwi.top`：

| 探测 | 结果 | 含义 |
|---|---|---|
| `GET /` | 200，内容是 `<h1>403 Forbidden</h1>` | 首页就是一张**静态** 403 页 |
| `GET /mapi.php` | 200，内容与首页**完全相同**，`last-modified: 2025-06-05` | `mapi.php` 不是 PHP 脚本，是同一张静态文件 |
| `POST /mapi.php` | **405** | nginx 拒绝一切 POST |

结论：这个域名现在只是个空壳静态站，**没有任何支付能力**。
代码里再怎么改也救不回来 —— 请求发过去注定被 405。

> 教训：代码里曾把 `https://pay.flwi.top/mapi.php` 写成 fallback 默认值。
> 网关一旦停运，用户只会看到一个莫名其妙的 405。已移除该硬编码。

### 11.3 修复：把网关配置搬进后台

换网关本来要改代码 → 提交 → 等构建 → 部署，对非技术使用者不现实。
现在收敛成后台四个字段，保存即生效。

| 配置项 | 说明 |
|---|---|
| `PAY_MAPI_URL` | 网关下单接口，通常 `https://网关域名/mapi.php` |
| `PAY_MERCHANT_ID` | 商户号 PID |
| `PAY_MERCHANT_KEY` | 商户密钥（读接口返回脱敏值，留空表示不修改） |
| `PUBLIC_SITE_URL` | 支付完成后的回跳地址 |

新增 `payment-config` 函数：

```
GET                → 当前配置（密钥脱敏）+ 一次连通性探测
POST ?action=test  → 仅探测，不改配置
PATCH              → 保存指定字段，返回保存后的探测结果
```

### 11.4 自检怎么判读

探测**不会**创建真实订单，只发最小参数（pid + sign_type）看对方如何响应，
再据此定性：

| 响应 | 判定 | 意味着 |
|---|---|---|
| JSON 且状态 200 | ✅ 正常 | 接口活着，下单失败多半是密钥/签名 |
| HTML 且状态 200 | ❌ 地址错 | **最常见的「假通」**：200 但返回的是网页，请求不会生成订单（flwi 即如此） |
| 405 | ❌ 地址错 | 该路径不接受 POST，可能端点不叫 mapi.php |
| 404 | ❌ 路径错 | 接口不存在 |
| 403 | ❌ 被拒 | IP 白名单，或整站停用 |
| 401 | ❌ 认证失败 | 商户号或密钥不对 |
| 超时 / 连不上 | ❌ 网络 | 对方宕机或域名不通 |

### 11.5 换网关操作步骤

1. 后台 →「订单与支付」→ 顶部「支付网关」卡片
2. 填 **接口地址**、**商户号 PID**、**商户密钥**
3. 点「测试连接」→ 看提示是不是绿色「接口可达」
   - 若提示「返回的是网页，不是接口数据」→ 地址填错了，去网关后台复制准确地址
   - 若提示「被网关拒绝（403）」→ 让网关方把你的服务器 IP 加白名单
4. 点「保存配置」→ 提示「已保存 N 项配置」即生效
5. 回前端点一次支付，确认能弹出二维码

### 11.6 选网关时的注意点

- 必须提供 **异步通知**（能配 `notify_url`），否则付款成功也不会自动到账
- 接口需兼容易支付 V1 协议（`pid / type / out_trade_no / money / sign / sign_type`）
- 优先选有实际运营年限、能查到主体的；这类小网关跑路率不低
- 先在后台点「测试连接」验通，再上线收钱

### 11.7 本次部署版本

| 函数 | 版本 | 变更 |
|---|---|---|
| `payment-config` | **v1** | 新增：配置读写 + 网关自检 |
| `payment-create` | **v10** | 移除 flwi 硬编码兜底；错误文案按状态码细化；修复网关返回 HTML 时静默失败 |

## 十二、暂停在线支付：改为「联系管理员开通」

### 12.1 背景

ezfp.cn 的 PID 7522 验签一直失败（`api.php?act=query` 返回「商户密钥错误」），
说明地址与商户号没错，是 MD5 密钥对不上。又找了一圈，没有稳定可用的易支付
服务商 —— 这类平台停运是常态。于是**先不接在线支付**，用户端改为人工开通，
把「付款 → 开通」这段交给管理员手动处理。

### 12.2 设计：开关放后台，不写死在前端

如果把「支付关闭」硬编码进前端，将来接上可用网关时又得改代码发版。
所以做成运行时配置：

| 配置项（`app_secrets`） | 含义 | 默认 |
|---|---|---|
| `PAYMENTS_ENABLED` | `1/true/on/yes` 为开放在线支付，其余一律关闭 | 未配置 = 关闭 |
| `CONTACT_EMAIL` | 关闭支付时展示的联系邮箱 | `3766253251@qq.com` |

读取走新函数 **`site-config`**（`verify_jwt = false`，未登录页面也能读）：
读接口只输出这两个白名单字段，密钥不经过这条路径；写接口自己做
`requireAdmin`（验 JWT + `is_admin()`），不依赖平台层强制鉴权。

### 12.3 用户端表现

- 「我的」页：顶部提示「在线支付暂未开放。需要开通套餐请联系管理员 xxx」，
  付费套餐按钮文案变为「联系管理员开通」
- 点按钮 → 弹出开通引导：套餐名 + 金额 + 邮箱（可一键复制）+「发邮件申请」
  （mailto 预填标题和正文，自动带上用户的注册邮箱）+「复制申请」+ QQ 号
- 「给作者回血」「请作者喝奶茶」同样改为「联系管理员」
- 无论 `site-config` 是否请求成功，前端都默认按「关闭支付」处理 ——
  宁可让用户去找管理员，也不要把他丢进一个必然失败的下单流程

### 12.4 管理员怎么给用户开通

**后台 → 用户管理 → 点用户 → 选套餐**，切换后额度自动同步（后端
`admin-users` 会按套餐重算 `user_quotas`）。临时加减次数用「调整额度（正加负减）」。
收到转账后按这个流程操作即可，无需再碰支付接口。

### 12.5 以后接上可用网关怎么办

1. 后台 →「订单与支付」→「支付网关」填地址 / PID / 密钥，点「测试连接」，
   要看到绿色「商户号与密钥均正确」
2. 同一页「开通方式」切到「开放在线支付」→ 保存
3. 用户端下一次进入页面即恢复下单，**不需要重新发版**

### 12.6 本次部署版本

| 函数 | 版本 | 变更 |
|---|---|---|
| `site-config` | **v2** | 新增：公开读支付开关/联系邮箱；管理员 PATCH 写入 |
| 前端 | `index-CsWxxJqg.js` | 「我的」「赞助」页占位引导 + 后台「开通方式」卡片 |

## 十三、注册邮箱验证码

### 13.1 为什么加

原来注册只校验邀请码，邮箱可以随便填（`a@b.c` 也能建号）。邮箱错了不影响当下使用，
但之后找回密码就彻底废了 —— 而且批量注册的成本几乎为零。

### 13.2 链路

```
注册页「获取验证码」
   ↓ POST /functions/v1/send-code { email }
send-code：频控 → 生成 6 位码 → 写 email_codes → SMTP 发信
   ↓ POST /functions/v1/register { ..., code }
register：邀请码预检 → 校验并消费验证码 → 建号 → 核销邀请码发额度
```

新表 `email_codes`（RLS 无策略，仅 service_role 可读写）：

| 字段 | 说明 |
|---|---|
| email / code / scene | 收件人、六位码、场景（register） |
| ip | 请求来源，用于同 IP 频控 |
| attempts | 输错次数，≥5 直接作废 |
| consumed_at | 非空 = 已用掉；条件更新保证并发下只能用一次 |
| expires_at | 下单时间 + 10 分钟 |

### 13.3 发信：手写 SMTP，凭据放数据库

Supabase Edge Runtime 支持 `Deno.connectTls`，实测 `smtp.qq.com:465` 握手正常
（认证方式含 LOGIN/PLAIN），所以没有引入任何邮件 SDK，`send-code` 里手写了
180 行 SMTP 客户端：握手 → EHLO → AUTH LOGIN → MAIL/RCPT/DATA。
邮件为 multipart/alternative，纯文本 + HTML 两版，中文主题走 encoded-word。

凭据全部存在 `app_secrets`，**换服务商不用改代码**：

| key | 当前值 |
|---|---|
| `SMTP_HOST` | smtp.qq.com |
| `SMTP_PORT` | 465 |
| `SMTP_USER` | 3766253251@qq.com |
| `SMTP_PASS` | QQ 邮箱「授权码」（非登录密码） |
| `SMTP_FROM_NAME` | Prompt Studio |

注意 QQ 邮箱不允许伪造发件人，`From` 必须是登录账号本身，改发件地址要连账号一起换。

### 13.4 频控

| 维度 | 上限 | 目的 |
|---|---|---|
| 同邮箱 | 60 秒 1 封 | 防连点 |
| 同邮箱 | 1 小时 5 封 | 防换号试探 |
| 同 IP | 1 小时 20 封 | 防批量刷 |

已注册的邮箱直接 409（不再发信）；发信失败会自动删掉刚写的码，不占冷却。

### 13.5 顺带修掉的坑：代理把所有人算成同一个 IP

前端走 `/sb/*` 同域反代，Cloudflare 转发时不带真实客户端 IP，Supabase 只看到
Cloudflare 的出口地址（实测记录为 `2a06:98c0:3600::103`）。这意味着「同 IP 20 封/小时」
会变成**全站共享 20 封**，第 21 个注册的人就被拦。

修法分两步，第一步不够：

1. 代理转发时把 `cf-connecting-ip` 写进 `x-forwarded-for` —— **无效**。
   实测上游记录仍是 `2a06:98c0:3600::103`，因为 Supabase 网关会用自己的连接地址
   覆盖 `cf-connecting-ip`，而函数当时优先读的就是它。
2. 代理另外写一个自定义头 `x-client-ip`（网关不会动它），`send-code` 改为
   `x-client-ip > x-forwarded-for > cf-connecting-ip`。实测记录变成真实出口 IP。

结论：**别指望从上游拿 `cf-connecting-ip`**，经过一层代理就失真。

### 13.6 开关

`app_secrets.EMAIL_VERIFY_ENABLED`，未配置视为开启。设为 `0` 后 `register` 跳过校验、
注册页自动隐藏验证码行（`site-config` 会下发 `email_verify: false`）。
邮件服务故障时可以临时关掉，不至于全员注册不了。

### 13.7 实测

- 真实发信到 3766253251@qq.com：收件箱正常收到，主题「【Prompt Studio】注册验证码 xxxxxx」，
  正文中文正常，未被判为垃圾邮件
- 错误码 → 400「验证码不正确」；不填 → 400；正确 → 建号成功；同码复用 → 400
- 已注册邮箱 → 409；不存在的 QQ 号 → SMTP 550 被拒 → 400「该邮箱地址不存在，请检查后重试」
- 注册页：验证码行、倒计时按钮、错误提示均正常

### 13.8 本次部署版本

| 函数 | 版本 | 变更 |
|---|---|---|
| `send-code` | **v3** | 生成并发送验证码；v2 改从 `x-client-ip` 取真实来源，v3 区分「地址不存在」与「发信故障」 |
| `register` | **v4** | 增加验证码校验与消费 |
| `site-config` | **v3** | 新增 `email_verify` 读写 |
| 前端 | `index-BIcMdIU0.js` | 注册页验证码行 + 倒计时 |

## 十四、用户端视觉重做与平板适配

### 14.1 改了什么

只动用户日常使用的三处入口页（首页 / 对话 / 我的）与赞助页；图片、视频、历史记录
保持原样 —— 那三页的信息密度和交互已经合适，重做只会增加学习成本。

| 页面 | 主要变化 |
|---|---|
| 首页 | Bento 四段式：额度、今日视频池、快捷入口、套餐；共享池补通栏消耗进度 |
| 对话 | 空状态三张建议卡、输入框随内容长高、移动端复制按钮常显 |
| 我的 | 浅色封面 + 头像与昵称同行；套餐 1→2→4 列；主次按钮分级 |
| 赞助 | 双栏：左侧价格与行动，右侧「正在加速」清单 |

### 14.2 平板为什么之前难受

- 侧栏在 <1024px 时直接收成 80px，但没有中间态，标签全丢
- 内容容器固定 `px-8`，网格只在 `lg` 起三列，768–1023 全变单列，横向空间浪费
- 底部没有移动端导航，手机上只能点左上角汉堡

现在三档：手机（顶栏 + 底部五个高频入口 + 抽屉）、平板（76px 图标栏）、
桌面（264px 完整栏，可折叠）。Bento 在 `lg`(1024) 就切成 7/5 双栏。

### 14.3 动效来源

按你的要求，直接用开源实现，不自己造轮子：

- **BorderBeam / NumberTicker / ShinyText** —— Magic UI（MIT）的经典组件，改成纯 CSS + framer-motion
- **SpotlightCard / Card3D** —— Aceternity 风格，项目里原本就有，继续沿用
- 全部动效只碰 `transform` / `opacity`，不触发 layout；`prefers-reduced-motion` 时自动关闭

### 14.4 性能改动

| 项 | 之前 | 现在 |
|---|---|---|
| 首屏 JS | 单包 530KB（gzip 157KB） | 入口 30KB + 按需分包；落地页不加载 supabase |
| 第三方依赖 | 与业务代码混在一个包 | react / motion / supabase 独立 chunk，可长期缓存 |
| 卡片背景 | 每张卡 `backdrop-filter: blur(16px)` | 纯白 surface，仅导航条保留毛玻璃 |
| Layout | 内联组件 `RouteScopeMain` 每次渲染都重建 → Outlet 整棵子树重挂载 | 改为 Suspense + 直接渲染，切页不再整块重建 |
| 进度条 | 动画 `width`（每帧 layout） | 动画 `scaleX`（合成层） |

### 14.5 线上校验

- `index-CylJcqel.js`（30KB 入口）+ `react-*` / `motion-*` / `supabase-*` 三个 vendor chunk
- 1440 / 1024 / 820 / 390 / 360 五档宽度截图核对；360px 下七个页面均无横向溢出
- 线上真实账号登录 → 首页数据、对话模型列表、我的页额度均正常，无控制台报错

---

## 十五、侧栏对齐 / 展开按钮 / 下拉被裁切（2026-11-14）

### 15.1 三处症状与根因

| 症状 | 根因 |
|---|---|
| 图标栏的 logo、导航图标、底部头像不在一条竖线上 | 各块内边距不一致：logo 居中于 76px（中心 38），导航项 `px-2.5 + px-3` 后图标中心落在 31，头像 32 |
| 窗口 <1280 时找不到展开按钮 | 按钮写死 `xl:flex`，1091 这类常见平板/小笔记本宽度永远不显示 |
| 模型下拉只露出一半 | 面板 `absolute` 向下展开，而选择器位于视口底部，`max-h-64` 的内容被视口下沿裁掉 |

### 15.2 改法

- 导航项在折叠态改为 `justify-center px-0`，展开态 `lg:justify-start lg:px-3`；logo、头像同步居中，
  三者中轴实测统一在 37.5px（76/2）
- 导航项高度统一 `h-10`（此前"待上线"按钮与 NavLink 行高不同，间距在 38/42 之间跳动）
- 折叠/展开断点从 `xl`(1280) 下调到 `lg`(1024)，按钮在 1024–1279 也可用；展开宽度 264px
- 侧栏状态存 `localStorage('ps.sidebar')`，首次进入按 `innerWidth < 1280` 决定默认值
- `Select` 改为挂在 `body` 上的 `fixed` 浮层：按上下可用空间自动向上/向下展开，
  高度取 `min(340, 可用空间)`，滚动/缩放时重算；外部点击判断同时看按钮与浮层

### 15.3 校验

- Playwright 量测：390 / 820 / 1024 / 1091 / 1280 / 1440 六档，折叠态三处中心均为 37.5
- 1091×656 与 1024×768：展开后 `aside=264`，无横向溢出
- 8 个模型的下拉在各档均完整可见（`bottom ≤ innerHeight`，`scrollHeight == clientHeight`）
- 顺手修 `NumberTicker`：接口少字段时 `undefined.toLocaleString` 会让整页白屏，现兜底为 0

---

## 十六、密钥泄露报告的核查与加固（2026-11-17）

### 16.1 事件

有人用外部 AI 扫描项目，截图报告「README.md 硬编码了 4 个真实生产密钥」
（AGNES_API_KEY、PAYMENT_MERCHANT_KEY、PAYMENT_SOFTWARE_KEY、PAYMENT_MERCHANT_ID），
并称攻击者可用商户密钥伪造支付回调白嫖额度。

### 16.2 核查结论：不在本仓库

| 检查项 | 结果 |
|---|---|
| 仓库内是否存在 README.md | 否（`git ls-files` 92 个文件中没有；全部历史 `--diff-filter=A` 也没有） |
| 工作区是否出现这 4 个密钥 | 否（全盘 grep 命中 0） |
| 全部 git 历史是否出现 | 否（`git log --all -p` 里 `sk-` 命中 0，私钥 0） |
| 构建产物 / 文档是否含密钥 | 否 |
| 远端分支 | 只有 `main`，与本地一致 |

且报告里的技术栈与本项目不符：它提到 `src/app/api/payment/notify/route.ts`（Next.js App Router），
本项目是 Vite + Cloudflare Pages Functions + Supabase Edge Functions，回调在
`backend/functions/payment-notify/index.ts`。结论：**对方扫的是另一个仓库**。

### 16.3 顺带做的真实体检

| 项 | 结论 |
|---|---|
| 前端 bundle 是否含密钥 | 无（只有公开的 anon key，本来就在客户端） |
| anon 身份能否读 `app_secrets` | 不能，`GET /rest/v1/app_secrets?select=key` 返回 `200 []`，RLS 生效 |
| `chat` / `image` / `video` 是否免登录可调 | 否，入口即 `requireUser(req)` |
| `payment-notify` 验签 | 用 `PAY_MERCHANT_KEY` 重算 MD5 比对，另有金额校验、幂等、订单存在性校验 |
| `.env.production` 是否被提交 | 是，但只含 `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`，属公开信息 |

### 16.4 一处需要人工核对的地方

`app_secrets` 里有一把废弃的 `PAY_COMMUNICATE_KEY`（32 位，代码零引用），
其前 8 位与报告里 `PAYMENT_SOFTWARE_KEY` 的前 8 位只差一个 `0` / `O` 的字形。
高度怀疑是同一把（OCR 把字母 O 认成了数字 0）。

处理建议：这把 key 在本项目已无任何调用点，可直接在易支付后台重置后作废；
若确认无关，也可从 `app_secrets` 删除，减少存量攻击面。

### 16.5 已落地的加固

1. **CI 凭证扫描**：`.cnb.yml` 在构建前新增 stage，对 `*.ts/tsx/js/json/md/yml/sh/html/css`
   匹配 `sk-` 长串、AWS AccessKey、私钥头，命中即 `exit 1` 阻断部署（已本地试跑，零误报）。
2. **`.gitignore` 明确边界**：写清 `.env.production` 为什么留在仓库、哪些值绝对不许写进去，
   并补 `*.pem` / `*.key` / `*.p12` / `secrets/` 兜底。
3. 密钥继续只存 `app_secrets`，后台改完即时生效，不需要发版。

---

## 十七、发信通道从 QQ 换成 163（2026-11-17）

### 17.1 起因与一个误区

需求是「改用新绑定的 163 邮箱发信」。需要说明：在 QQ 邮箱里「添加其他邮箱」只是
网页端/客户端的代收代发，凭证保存在腾讯服务器上；程序直连 SMTP 时拿不到，
而且 QQ 的 SMTP 会拒绝 `From` 写成他人地址（550）。所以要真正换发件人，
必须直接走 163 的 SMTP。

### 17.2 切换内容（只改配置，未改代码）

| key | 旧值 | 新值 |
|---|---|---|
| SMTP_HOST | smtp.qq.com | smtp.163.com |
| SMTP_PORT | 465 | 465（SSL） |
| SMTP_USER | 3766253251@qq.com | 18780320617@163.com |
| SMTP_PASS | QQ 授权码 | 163 客户端授权码 |
| SMTP_FROM_NAME | Prompt Studio | Prompt Studio（不变） |

`send-code` 本身是配置驱动的，`From` 与 `MAIL FROM` 都取 `SMTP_USER`，
163 同样要求发件人必须等于登录账号，逻辑直接复用。

### 17.3 踩到的两个点

1. **地址必须完整**：第一次只有 QQ 号，猜 `3766253251@163.com` 直接 `535 authentication failed`。
   163 的 535 也覆盖「账号不存在」和「SMTP 服务未开启」两种原因，光看返回码无法区分。
2. **密钥缓存是进程内的**：`getSecret` 的 `Map` 没有 TTL，直接改 `app_secrets` 后，
   仍在运行的函数实例还会用旧值。本次因为距上次调用已隔三天、实例已回收，改完立即生效；
   **以后再改 SMTP / API Key，如果 1 分钟内没生效，重新部署该函数即可**。

### 17.4 验证

- 裸 SMTP 握手：`220 163.com Anti-spam GT`，`250-AUTH LOGIN PLAIN XOAUTH2`，`235 Authentication successful`
- 调 `send-code` 发到 18780320617@163.com，用 IMAP 回读收件箱确认：
  ```
  From: Prompt Studio <18780320617@163.com>
  Subject: 【Prompt Studio】注册验证码 321479
  ```
- 另发一封到 3766253251@qq.com，163 侧 `refused recipients: {}`，外部投递未被拒

### 17.5 限额提醒

163 免费邮箱对 SMTP 发信的限制比 QQ 更严（新账号常被压到 50 封/天量级，且可能被要求绑定手机）。
注册量上来后换专业邮件服务，仍然只改这 5 个 `app_secrets`，不需要发版。

---

## 十八、发信提速与「已发送」提示（2026-11-17）

### 18.1 慢在哪

发一封信要跨两段网络：`函数 → Postgres` 和 `函数 → SMTP`。改之前实测：

| 场景 | 耗时 |
|---|---|
| 冷启动（实例被回收后首次） | 4.5–5.2s |
| 热实例 | 2.7s |

拆开看，函数内有一堆可以合并的往返：

- `getSecret` 逐个读 6 个配置 → 6 次 PostgREST 往返，约 600ms
- 「已注册 / 冷却 / 每小时计数」4 次查询全部串行 → 又 400ms
- `AUTH LOGIN` 认证要 3 个往返
- 末尾清理 24 小时旧记录还要等一个 DELETE

### 18.2 改了五处

| 改动 | 省下的往返 |
|---|---|
| 6 个配置改成一次 `IN` 查询（`loadSecrets`） | 5 次 PostgREST |
| 四类校验 + 读配置用 `Promise.all` 并发 | 4 → 1 RTT |
| `AUTH PLAIN` 优先，不支持才回落 `AUTH LOGIN` | 2 个 SMTP 往返 |
| TLS 握手与写库并行 | 1 个 RTT |
| `QUIT` 不等 221、旧记录清理交给 `waitUntil` | 2 个 RTT |

结果（直连 Supabase，连测三次）：**2.71s / 1.34s / 4.12s**。
最好情况比原来快一半，但 163 的 SMTP 响应本身波动很大（1.3–4.1s），尾部延迟由上游决定，代码层面已经压不动了。

### 18.3 冷启动：预热

`send-code` 冷启动 4–5 秒，而用户填邮箱 / 密码 / 邀请码要十几秒。注册页挂载 400ms 后发一个
`POST { warmup: true }`，函数里这一支直接返回，不查库、不发信、不计频控。
真点「获取验证码」时实例已经被叫醒。

### 18.4 前端反馈

- 引入 **Sonner**（MIT，shadcn 默认的 toast 库）：顶部滑入、自动堆叠、可堆多条
- `icons.success` 换成**绿色圆底白勾**，`icons.error` 换成红色圆底 ×
- 按钮四态：`获取验证码` → `发送中`（转圈）→ `已发送`（绿勾，2.2 秒）→ `58s 后重发`
- 按钮文案切换用 `AnimatePresence` 做淡入淡出，宽度固定 104px 不抖动
- Sonner 只打进 `Register` 的分包，入口包仍是 30.9KB（9.36KB gzip）

### 18.5 后续

如果哪天觉得高峰时段还是慢，根因是 163 免费邮箱的 SMTP 排队，换 Resend / 阿里云邮件推送
（纯 HTTPS API，单次 200–400ms）即可彻底解决 —— 仍然只改 `app_secrets`。

### 18.6 提示条的比例返工（2026-11-17 晚）

第一版提示条有三个问题，都是量出来的：

| 问题 | 实测 | 原因 |
|---|---|---|
| 圆角和表单不一样 | toast 14px，输入框/按钮 16px，卡片 24px | 手写的 14 谁都不挨着 |
| 图标太小 | 16×16（对勾只有 12） | Sonner 的 `[data-icon]` 写死 16px，`h-5 w-5` 被压回去 |
| 标题与描述同字号 | 都是 13px / 500 与 400 | 两行一样大，读起来发平 |

改法：

- 抽成 `src/components/ui/AppToaster.tsx`，圆角取 **20px**（卡片 24、控件 16 的中间值；
  90px 高的条用 24 会变成药丸，用 16 又和卡片差得明显），内边距 14/18
- 图标在 `classNames.icon` 强制 **22×22**，并对齐标题首行（`alignItems: flex-start` + 上提 2px）
- 标题 13.5px/600，描述 12.5px/400 灰，行高 1.45；描述改为显式两行，避免窄宽度下折出「有效」这种孤字
- 宽度：桌面 `--width: 336`（比 384 的卡片内缩 24，中心对齐），手机 `calc(100vw - 48px)`
  与卡片边缘齐平
- 桌面端浮层水平位置从整页 50% 挪到 **75%**（右侧表单列中心），不再飘在左侧配图上

- 另补一行常驻小字（验证码框下方）：「已发送至 1******7@163.com，10 分钟内有效」，
  因为 toast 只停 4.2 秒，用户回头核对收件地址时不能什么都没有
- 手机端宽度：Sonner 自己算的是「100% - mobileOffset×2」，比卡片窄一圈（366 vs 342）。
  在 `@media (max-width: 600px)` 里用 `min(384px, 100vw - 48px)` 锁死宽度，
  left 补上 toaster 的 12px 内缩，实测 390/600 两档与卡片左右边缘完全重合

验证：1280×860 与 390×844 两档截图核对；错误态（409 已注册）同样居中、图标对齐。
