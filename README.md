# 语音视频助手（柱状图增长动画）

在 Remotion 柱状图视频机器人基础上，增加了浏览器网页聊天界面与语音对话能力：
语音/文字输入 → Cloudflare Workers AI 理解需求 → Remotion 自动渲染柱状图增长动画 → 网页播放并语音播报回复。

## 运行

前置：Node 20+。安装依赖：

```bash
npm install
```

把 `.env.example` 复制为 `.env` 并填入 Cloudflare 凭证：

```
CLOUDFLARE_API_TOKEN=...
CLOUDFLARE_ACCOUNT_ID=...
```

启动网页服务：

```bash
npm run server
```

打开 http://127.0.0.1:8787 ：

- 文字：在输入框写需求（标题 + 四个季度数值），点发送或回车。
- 语音：点 🎤 开始说话，再点一次停止；录音经 Whisper 转成文字后自动发送。
- 视频在右侧面板播放，下方显示标题与 Q1–Q4 数值；可勾选/关闭“语音播报回复”。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/` | 聊天网页 |
| POST | `/api/chat` | JSON `{text}` → `{reply, spec, videoUrl, videoFile}` |
| POST | `/api/stt` | 录音二进制（header `X-Audio-Mime`）→ `{text}` |
| GET | `/video/:file` | 播放已渲染的 mp4（支持 Range） |
| GET | `/api/health` | 健康检查 |

## 链路与文件

- `server/llm.mjs`：Workers AI 自然语言解析。主模型 `@cf/openai/gpt-oss-120b`，备用 `@cf/meta/llama-3.1-8b-instruct`；解析失败时从指令中提取数字兜底。
- `server/voice.mjs`：Whisper `@cf/openai/whisper` 语音转文字。
- `server/render.mjs`：Remotion 打包缓存 + 串行渲染，输出到 `out/gen-<时间戳>.mp4`。
- `server.mjs`：内置 http 服务，路由、静态资源、视频 Range 响应、渲染队列。
- `public/index.html`：聊天界面、录音采集、语音播报（浏览器 speechSynthesis）。
- `src/BarChartGrowth.tsx`：柱状图增长动画组件。

## 质量约定

- 标题、Q1–Q4 标签与数值一一对应；数值为非正数时回退默认值。
- 中文使用 Noto Sans CJK SC 字体栈；柱高比例与数值一致，动画结束后数值稳定无跳变。
