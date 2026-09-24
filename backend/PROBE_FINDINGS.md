# 线上实测结果（重要）

> 记录本次联调中所有靠「猜」会踩坑的地方。改 Agnes 相关代码前请先读这份。

---

## 一、域名：当前生效的是 `api.agnes-ai.cn`

| 域名 | 结果 |
|---|---|
| `https://apihub.agnes-ai.com/v1` | **401 Invalid token** ✗ |
| `https://api.agnes-ai.cn/v1` | **200 正常** ✓ |

**→ 「`.cn` 是过期域名」这个判断是错的。** 这把 Key 属于**国内站**（`.cn`），
国际站（`.com`）不认。所以 `agnes.ts` 与 SQL 种子里的 `.cn` **必须保留**。

> 两站的 Key **不通用**。切域名必须同时换 Key。

---

## 二、该 Key 实际可用的模型（11 个，全部实测通过）

```
agnes-2.0-flash        text
agnes-2.5-flash        text
agnes-2.5-pro          text
agnes-2.5-pro-alpha    text
agnes-2.5-pro-beta     text
agnes-3.0-flash        text
agnes-image-2.1-flash  image
agnes-image-2.5-flash  image
agnes-video-2.5        video
agnes-video-2.5-flash  video
agnes-video-v2.0       video
```

注意：**没有** `agnes-image-2.0-flash`（`public.models` 表里那条是失效的），
所以 `model_catalog` 里没有预置它。

---

## 三、`/v1/models` 返回格式

```json
{ "data": [ { "id": "agnes-2.0-flash", "object": "model", "created": 1626777600,
              "owned_by": "custom", "supported_endpoint_types": ["openai"] } ],
  "object": "list", "success": true }
```

⚠️ **没有类型字段** —— 印证了必须靠模型名前缀推断类型，
所以有了 `_shared/modality.ts` 这个唯一真相源。

---

## 四、三种模态的请求契约

### 文本 `POST /chat/completions` → 200 ✓

```json
{ "model": "agnes-3.0-flash", "messages": [{"role":"user","content":"说 ok"}], "max_tokens": 16 }
→ {"choices":[{"message":{"content":"ok","role":"assistant"}}], "usage":{...}}
```

### 图片 `POST /images/generations` → 200 ✓

```json
{ "model": "agnes-image-2.5-flash", "prompt": "a red cube", "size": "1K", "ratio": "1:1", "n": 1 }
→ {"data":[{"url":"https://cos-platform-outputs.agnes-ai.cn/images/t2i/task_xxx/output_xxx.png"}],
   "task_id":"task_xxx"}
```

- `size: "1K"` 直接可用 ✓
- **不需要** `extra_body.response_format`（之前是瞎猜的，实测去掉才对）

### 视频 `POST /videos` —— 踩坑最多的地方

**2.5 系列用的是全新的 OpenAI Videos 风格契约**，与旧版 v2.0 完全不同：

| 字段 | 2.5 系列 | 旧版 v2.0 |
|---|---|---|
| `mode` | ✅ **必填** `text`\|`keyframe`\|`reference` | ✗ |
| `seconds` | ✅ 字符串 `"4"`–`"12"` | ✗ |
| `duration` | ❌ **禁止字段** | ✗ |
| `num_frames` / `frame_rate` | ❌ **禁止字段** | ✅ 用它 |
| `width` / `height` | ❌ | ✅ |
| `size` | `720P` / `1080P` / `1K` / `2K`（Flash 固定 `720P`） | ✗ |
| `aspect_ratio` | 默认 `16:9` | ✗ |

实测被拒的两种写法：

```json
// 第一次尝试
{ "size":"720P", "duration":5 }
→ 400 {"message":"duration 不是允许的请求字段","data":{"param":"duration"}}

// 第二次尝试
{ "size":"720P", "num_frames":121, "frame_rate":24 }
→ 400 {"message":"frame_rate 不是允许的请求字段","data":{"param":"frame_rate"}}

// 正确写法
{ "model":"agnes-video-2.5-flash", "prompt":"...", "mode":"text",
  "seconds":"5", "size":"720P", "aspect_ratio":"16:9", "n":1 }
```

`agnes.ts` 里 `createVideo()` 会按模型名分流：
匹配 `/video-v2\.0/` 走旧契约，其余走新契约。

### 视频查询 `GET /agnesapi?video_id=...&model_name=...`

```json
→ {"status":"processing", "progress": 40, "url": null}
```

**必须带 `model_name`**，否则排队时间会异常延长。
另外要用 `video_id` 查询，**不要用 `task_id`** —— 虽然创建时两个 ID 都会返回。

> `internal_status` / `internal_progress` 是内部字段，以 `status` / `progress` 为准。

---

## 五、遗留风险

- 免费档有速率限制，探测时触发了 `429 rate_limit_exceeded`，
  所以视频接口的**成功路径只在文档层面核对过**，未做完整端到端跑通。
  正式上线后建议用真实 prompt 跑一次确认。
- `tmp-probe` 临时探测函数仍在项目里（已换成返回 410 的空壳），
  请在 Dashboard 里手动删除：Edge Functions → `tmp-probe` → Delete。
