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
