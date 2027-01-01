# 语音视频助手（柱状图 / 图片 / 分镜短片）

在 Remotion 柱状图机器人基础上，增加了网页聊天界面与语音对话能力，支持五类创作：

- **数据柱状图视频**：给标题和四组数据 → 柱状图增长动画。
- **静态图片**：描述画面 → 一张静态图（FLUX schnell）。
- **分镜漫画短片**：给有人物、有情节的故事 → LLM 拆 3–5 幕，逐幕出静帧，Remotion 推拉镜头 + 中文字幕拼成 mp4。
- **编程代码助手**：描述编程需求（脚本、网页、函数、算法等）→ 大模型生成可复制的源码，按语言展示在代码卡片；云端额度不可用时回退到内置示例。
- **知识库问答**：把资料存成本地条目，提问时先本地检索相关条目，再由大模型依据资料回答，不训练模型权重。
- **本地剪辑台（离线可用，不依赖云端模型）**：上传本地视频 / 图片，调整顺序、逐条加字幕、设时长、选淡入淡出或硬切，Remotion 拼成 mp4 成片。
- **屏幕跟随小球**：页面任意位置点击后，发光小球平滑移动到点击坐标。

链路：文字 / 语音输入 → 意图分类解析 → 出图 / 渲染 / 知识库检索 → 网页播放或作答。

## 运行

前置：Node 20+。安装依赖：

```bash
npm install
```

把 `.env.example` 复制为 `.env`：

```
CLOUDFLARE_API_TOKEN=...
CLOUDFLARE_ACCOUNT_ID=...
# 可选
PUBLIC_PASSWORD=...
PORT=8787
HOST=127.0.0.1
```

> **离线模式**：未填 Cloudflare 凭证时也能直接用——文字需求由本地规则解析（标题 + 四组数值），可正常出柱状图视频；此时语音识别与云端出图不可用。填好凭证后自动启用云端大模型解析、Whisper 语音转写与文生图。

启动网页服务：

```bash
npm run server
```

打开 http://127.0.0.1:8787 ：

- 文字：在输入框写需求，点「生成」或回车。
- 语音：配置云端凭证后，点 🎤 开始说话，再点一次停止；录音经 Whisper 转成文字后自动发送。
- 结果在右侧面板播放；分镜短片会同时展示各幕静帧与字幕。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/` | 聊天网页 |
| POST | `/api/chat` | JSON `{text}` → `{reply, kind, ...}`；kind 为 `chart` / `image` / `comic` / `code` / `kb` / `other` |
| POST | `/api/stt` | 录音二进制（header `X-Audio-Mime`）→ `{text}` |
| GET | `/video/:file` | 播放已渲染的 mp4（支持 Range） |
| GET | `/image/:file` | 查看已生成的图片 |
| GET | `/api/kb` | 列出知识库条目 |
| POST | `/api/kb` | 新增条目 `{title, content, tags}` |
| DELETE | `/api/kb/:id` | 删除条目 |
| POST | `/api/clips/upload` | 上传素材 `{name, mime, data(base64)}` → `{url, file, name, type}` |
| POST | `/api/clips/render` | 按序拼接成片 `{title, transition, items[]}` → `{videoUrl, videoFile}` |
| GET | `/uploads/:file` | 访问已上传的素材（支持 Range） |
| GET | `/api/health` | 健康检查 |

## 链路与文件

- `server/llm.mjs`：Workers AI 意图分类与解析；`answerFromContext` 仅依据知识库资料作答；`writeCode` 生成代码，`localCode` 在云端不可用时提供内置示例。主模型 `@cf/openai/gpt-oss-120b`，备用 `@cf/meta/llama-3.1-8b-instruct`；解析失败时从指令中提取数字兜底。
- `server/kb.mjs`：本地知识库，条目存 `data/knowledge.json`（已 gitignore），中文二元分词 + 词频余弦检索；内置 3 条示例条目，支持增删查。
- `server/voice.mjs`：Whisper `@cf/openai/whisper` 语音转文字。
- `server/image.mjs`：文生图 `@cf/black-forest-labs/flux-1-schnell`，base64 存盘到 `out/`。
- `server/comic.mjs`：分镜编排，提示词净化（未成年表述替换为 young adult，追加健康风格后缀），逐幕出图与友好报错。
- `server/render.mjs`：Remotion 打包缓存 + 串行渲染；柱状图输出 `out/gen-<时间戳>.mp4`，分镜短片输出 `out/gen-story-<时间戳>.mp4`。
- `server/clip.mjs`：本地素材上传存盘（`out/uploads/`，gitignore），`renderClips` 调用 Remotion `ClipEditor` 合成成片，输出 `out/clip-<时间戳>.mp4`。
- `server.mjs`：内置 http 服务，路由、静态资源、视频 / 图片响应、渲染队列。
- `public/index.html`：聊天界面、录音采集、四类结果分派展示（视频 / 图片 / 分镜短片 / 代码卡片）、本地剪辑台（素材列表、字幕、时长、转场）、知识库面板与屏幕跟随小球。
- `src/BarChartGrowth.tsx`：柱状图增长动画组件。
- `src/StoryboardComic.tsx`：分镜短片组件，推拉镜头 + 字幕 + 标题条，时长按场景数动态计算。
- `src/ClipEditor.tsx`：本地剪辑成片组件，按序播放视频 / 图片，逐条字幕、标题条与淡入淡出，时长按素材动态计算。
- `src/Root.tsx`：注册 Remotion 合成。

## 质量约定

- 标题、类目标签与数值一一对应；数值为非正数时回退默认值。
- 中文使用 Noto Sans CJK SC 字体栈；柱高比例与数值一致，动画结束后数值稳定无跳变。
- 分镜主角固定为成年人，画面健康正向；静帧风格统一，字幕不超过 24 字。
