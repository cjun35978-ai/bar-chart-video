import path from 'path';
import fs from 'fs';

const loadEnv = () => {
  const envPath = path.resolve('.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
};

loadEnv();

const PRIMARY_MODEL = '@cf/openai/gpt-oss-120b';
const FALLBACK_MODEL = '@cf/meta/llama-3.1-8b-instruct';
const DEFAULT_VALUES = [120, 260, 420, 680];
const LABELS = ['Q1', 'Q2', 'Q3', 'Q4'];
const GENERIC_TITLES = new Set([
  '视频', '柱状图', '图表', '动画', '增长动画', '数据', '统计图',
  'bar chart', '视频标题', '标题', '数据标题',
]);

const SYSTEM_PROMPT = `你同时支持四类创作：数据柱状图视频、单张静态图片、分镜漫画短片、编写代码。先判断用户意图，再只输出一个 JSON 对象，禁止输出解释、禁止输出多个 JSON、禁止输出 markdown 代码块。
判断规则：
- kind="chart"：用户要做数据柱状图/条形图增长对比视频，提供了类目、月份或对应数值。
- kind="image"：用户只要一张图片、绘画、海报、头像、壁纸、风景照、人物/卡通形象等单个静态画面。
- kind="comic"：用户要一个有角色、有情节的故事短片、短剧、漫画、动画片段、电影片段、连续剧分集，需要分成多个场景连续呈现；没有给出数值数据。
- kind="code"：用户要编写、生成代码、程序、脚本、网页前端页面、函数、算法、正则、SQL 等可运行的程序片段。
- kind="other"：故事大纲以外的闲聊、问答、打招呼、唱歌等既不是数据视频、单张图片、分镜短片也不是代码的需求。
JSON 格式：
- 柱状图视频：{"kind":"chart","reply":"一句不超过 30 字、包含标题的友好确认","title":"视频标题","data":[{"label":"类目或月份名称","value":120},{"label":"类目或月份名称","value":260},{"label":"类目或月份名称","value":420},{"label":"类目或月份名称","value":680}]}
- 单张图片：{"kind":"image","reply":"一句不超过 30 字的友好确认","prompt":"英文画面描述词，逗号分隔，包含主体、场景、光线、风格，供文生图模型使用"}
- 分镜漫画短片：{"kind":"comic","reply":"一句不超过 30 字的友好确认","title":"短片标题","character":"英文：主角固定外形描述（young adult 年轻人、发型、服装、气质等；禁止使用 child、boy、girl、kid、12 years old、minor 等未成年表述），每个场景 prompt 都要沿用，保证人物一致","scenes":[{"caption":"中文一句旁白/字幕，不超过 24 字","prompt":"英文场景描述，包含主角外形、动作、环境、光线，风格标注 wholesome cartoon/anime illustration, fully clothed, wholesome"},{"caption":"……","prompt":"……"}]}
- 编写代码：{"kind":"code","reply":"一句不超过 30 字的友好确认","lang":"语言标识，如 python / javascript / html / css / sql / bash"}
- 其他需求：{"kind":"other","reply":"一句礼貌说明：这个需求暂时做不了，并引导用户要么给标题和四组数据做柱状图视频，要么描述想画的画面，要么给一个故事情节做分镜短片，要么说明想写什么代码。"}
要求：
1. chart 时 data 固定 4 项；label 沿用用户原话的类目/月份/对象名称，不要一律写 Q1-Q4；value 为大于 0 的数字，没给的用默认值；title 要具体。
2. image 时 prompt 必须是英文描述词，不要编造 data 或 scenes。
3. comic 时 scenes 为 3 到 5 个；caption 是中文短句；每个 scene 的 prompt 都是英文，且都带上 character 里的主角外形；主角必须是成年人，画面健康正向；不要编造数值 data。
4. code 时只返回语言标识和确认语，不要在这里贴大段源码，源码由后续专门接口生成；不要编造 data、prompt 或 scenes。
5. other 时不要编造 data、prompt、scenes 或 code。`;

const extractFirstObject = (s) => {
  const start = s.indexOf('{');
  if (start < 0) throw new Error('模型未返回有效 JSON');
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
    } else {
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return s.slice(start, i + 1);
      }
    }
  }
  throw new Error('模型返回的 JSON 不完整');
};

const normalizeSpec = (raw) => {
  const rawTitle = String(raw.title || '').trim();
  const title =
    rawTitle.length >= 2 && !GENERIC_TITLES.has(rawTitle.toLowerCase())
      ? rawTitle.slice(0, 40)
      : '季度销售额增长';
  const rows = Array.isArray(raw.data) ? raw.data.slice(0, 4) : [];
  const data = LABELS.map((label, i) => {
    const row = rows[i] || {};
    const value = Number(row.value);
    const rawLabel = String(row.label || '').trim();
    return {
      label: rawLabel || label,
      value: Number.isFinite(value) && value > 0 ? value : DEFAULT_VALUES[i],
    };
  });
  return { title, data };
};

const FILLER_PREFIX = /^(帮我|帮|我要|我想要|我想|请|给我|来一个|来个|来|生成一个|生成|做一个|做个|做|一个|那个|这个|想要|想做|想|到)/;
const GENERIC_TAIL = /(视频动画|柱状图|条形图|增长动画|统计图|增长图|数据图|演示|案例|视频|动画|图表)$/;

// 先剥离 Q1–Q4 标签，避免标签里的数字被误判成数值。
const stripLabels = (s) => s.replace(/Q[1-4]\b/gi, '');

// 分镜短片相关关键词：有角色、有情节、多场景。
const COMIC_INTENT = /(漫画|短剧|短片|动画|连续剧|电视剧|电影|剧情|故事片|分镜|第一幕|第二幕|第三幕|主角|少年|少女|少女|灵狐|邂逅|冒险故事|一段故事)/;

const extractTitle = (instruction) => {
  const cleaned = stripLabels(instruction);
  const head = /\d/.test(cleaned) ? cleaned.slice(0, cleaned.search(/\d/)) : cleaned;
  let t = head
    .replace(/分别|数值|数据|季度|四季度|四个季度/g, '')
    .replace(/[，,。：:、！!？?\s]/g, '')
    .trim();
  let prev;
  do { prev = t; t = t.replace(FILLER_PREFIX, '').trim(); } while (t !== prev);
  do { prev = t; t = t.replace(GENERIC_TAIL, '').trim(); } while (t !== prev);
  if (t.length < 2 || GENERIC_TITLES.has(t.toLowerCase())) return '季度销售额增长';
  return t.slice(0, 40);
};

const FILLER_WORD = /(分别|数据|数值|视频|柱状图|条形图|增长|对比|销售|销量|营收|用户|会员|粉丝|季度|四季度|四个季度|的|和|与|及|做一个|做个|一个|来个|来一个|生成一个)/g;

const fallbackSpecFromText = (instruction) => {
  const segments = instruction.split(/[、,，;；\n]+/).map((s) => s.trim()).filter(Boolean);
  const rows = [];
  for (const seg of segments) {
    const m = seg.match(/^([^\d]*?)\s*(\d+(?:\.\d+)?)/);
    if (!m) continue;
    let label = m[1].replace(FILLER_WORD, '').replace(/[：:、\s]/g, '').trim();
    if (!label) label = LABELS[rows.length] || `项${rows.length + 1}`;
    rows.push({ label, value: Number(m[2]) });
    if (rows.length === 4) break;
  }
  // 没从文本里凑齐 4 项时，用默认标签和默认数值补齐。
  const data = LABELS.map((label, i) => {
    const row = rows[i];
    return {
      label: row?.label || label,
      value: Number.isFinite(row?.value) && row.value > 0 ? row.value : DEFAULT_VALUES[i],
    };
  });
  return { title: extractTitle(instruction), data };
};

const callWorkersAi = async (token, account, model, payload) => {
  const resp = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
  const json = await resp.json();
  if (!resp.ok) {
    throw new Error(`大模型接口错误 ${resp.status}: ${JSON.stringify(json).slice(0, 200)}`);
  }
  const choice = json?.result?.choices?.[0];
  return choice?.message?.content ?? choice?.text ?? '';
};

/**
 * 仅依据知识库资料回答用户问题；离线或调用失败时返回 null，由调用方兜底。
 * @param {string} question 用户问题
 * @param {string} contextText 检索到的知识库资料（已拼接好）
 */
const sanitizeAnswer = (text) =>
  String(text || '')
    .replace(/```[a-zA-Z]*\n?/g, '')
    .replace(/```/g, '')
    .replace(/`/g, '')
    .replace(/\*\*/g, '')
    .trim();

export const answerFromContext = async (question, contextText) => {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !account) return null;

  const system = `你是知识库问答助手。只能依据下面【知识库资料】回答用户问题；资料里没有依据的内容不要编造，直接说明“知识库暂未收录该内容”。用中文简洁回答，不要使用 Markdown 代码块、加粗和反引号，分点用短横线。\n\n【知识库资料】\n${contextText}`;

  const ask = async (model) => {
    const payload =
      model === PRIMARY_MODEL
        ? {
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: question },
            ],
            max_tokens: 500,
          }
        : { prompt: `${system}\n\n用户问题：${question}`, max_tokens: 500 };
    const text = await callWorkersAi(token, account, model, payload);
    return text && sanitizeAnswer(text);
  };

  try {
    return (await ask(PRIMARY_MODEL)) || null;
  } catch {
    try {
      return (await ask(FALLBACK_MODEL)) || null;
    } catch {
      return null;
    }
  }
};

const CODE_LANG_FALLBACK = /(python|javascript|html|css|sql|bash|java|typescript|go|rust|c\+\+|c语言|csharp|php)/i;

// 云端大模型不可用时的本地内置代码示例，保证界面仍能展示可复制的代码卡片。
export const localCode = (question) => {
  const q = question.toLowerCase();
  if (/九九乘法|乘法表|python/.test(q)) {
    return {
      lang: 'python',
      reply: '本地示例：Python 九九乘法表（云端额度恢复后可生成更复杂的代码）。',
      code: [
        '# 九九乘法表（Python）',
        'for i in range(1, 10):',
        '    for j in range(1, i + 1):',
        '        print(f"{j}×{i}={i * j}", end="\\t")',
        '    print()',
      ].join('\n'),
    };
  }
  if (/防抖|debounce|javascript|js|函数/.test(q)) {
    return {
      lang: 'javascript',
      reply: '本地示例：JavaScript 防抖函数。',
      code: [
        '// 防抖：停止触发 delay 毫秒后再执行',
        'function debounce(fn, delay = 300) {',
        '  let timer = null;',
        '  return function (...args) {',
        '    clearTimeout(timer);',
        '    timer = setTimeout(() => fn.apply(this, args), delay);',
        '  };',
        '}',
        '',
        '// 用法',
        'const onResize = debounce(() => console.log("resize"), 300);',
        'window.addEventListener("resize", onResize);',
      ].join('\n'),
    };
  }
  if (/html|网页|页面|深浅|主题|颜色/.test(q)) {
    return {
      lang: 'html',
      reply: '本地示例：点击按钮切换深浅色的网页。',
      code: [
        '<!DOCTYPE html>',
        '<html lang="zh-CN">',
        '<head>',
        '<meta charset="UTF-8" />',
        '<style>',
        '  body { font-family: system-ui, sans-serif; transition: background .3s, color .3s; }',
        '  .dark { background: #111827; color: #f3f4f6; }',
        '  button { padding: 10px 16px; border-radius: 8px; cursor: pointer; }',
        '</style>',
        '</head>',
        '<body>',
        '<h1>深浅色切换</h1>',
        '<button id="toggle">切换主题</button>',
        '<script>',
        '  const btn = document.getElementById("toggle");',
        '  btn.addEventListener("click", () => document.body.classList.toggle("dark"));',
        '</script>',
        '</body>',
        '</html>',
      ].join('\n'),
    };
  }
  return {
    lang: 'javascript',
    reply: '本地示例：一个基础 JS 函数。',
    code: [
      '// 示例：求和',
      'function sum(a, b) {',
      '  return a + b;',
      '}',
      '',
      'console.log(sum(1, 2)); // 3',
    ].join('\n'),
  };
};

const stripFence = (text) => {
  let t = String(text || '').trim();
  const m = /^```[a-zA-Z0-9+#-]*\n?([\s\S]*?)\n?```$/.exec(t);
  if (m) t = m[1].trim();
  return t;
};

/**
 * 根据用户需求生成可运行代码；离线或调用失败时返回 null，由调用方兜底。
 * @param {string} question 用户的编程需求
 * @returns {Promise<{reply:string,lang:string,code:string}|null>}
 */
export const writeCode = async (question) => {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !account) return null;

  const system = `你是编程助手。根据用户需求编写可直接运行的完整代码示例，代码简洁、注释用中文，只给一段可复制的源码。只输出一个 JSON 对象，不要输出 JSON 以外的解释：
{"reply":"一句话说明做了什么，不超过 30 字","lang":"语言标识：python/javascript/html/css/sql/bash/java/typescript/go","code":"完整源码，换行用真实换行"}`;

  const ask = async (model) => {
    const payload =
      model === PRIMARY_MODEL
        ? {
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: question },
            ],
            max_tokens: 1200,
          }
        : { prompt: `${system}\n\n用户需求：${question}`, max_tokens: 1200 };
    const text = await callWorkersAi(token, account, model, payload);
    if (!text) return null;
    const cleaned = text.replace(/```json|```/g, '').trim();
    const raw = JSON.parse(extractFirstObject(cleaned));
    const code = stripFence(raw.code);
    if (!code) return null;
    const lang = String(raw.lang || '').trim().toLowerCase() ||
      (CODE_LANG_FALLBACK.exec(question)?.[0].toLowerCase() || 'javascript');
    return { reply: String(raw.reply || '代码已生成。').trim(), lang, code };
  };

  try {
    return (await ask(PRIMARY_MODEL)) || null;
  } catch {
    try {
      return (await ask(FALLBACK_MODEL)) || null;
    } catch {
      return null;
    }
  }
};

const parseWithModel = async (token, account, instruction, model) => {
  const payload =
    model === PRIMARY_MODEL
      ? {
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: instruction },
          ],
          max_tokens: 800,
        }
      : {
          prompt: `${SYSTEM_PROMPT}\n用户需求：${instruction}`,
          max_tokens: 800,
        };

  const text = await callWorkersAi(token, account, model, payload);
  if (!text) throw new Error('大模型返回为空');
  const cleaned = text.replace(/```json|```/g, '').trim();
  const raw = JSON.parse(extractFirstObject(cleaned));

  if (String(raw.kind) === 'other') {
    return {
      kind: 'other',
      reply: String(raw.reply || '这个需求暂时做不了，目前我可以做数据柱状图视频和图片。'),
      spec: null,
    };
  }

  if (String(raw.kind) === 'image') {
    return {
      kind: 'image',
      reply: String(raw.reply || '图片马上就好。'),
      imagePrompt: String(raw.prompt || '').trim(),
      spec: null,
    };
  }

  if (String(raw.kind) === 'comic') {
    const rawScenes = Array.isArray(raw.scenes) ? raw.scenes.slice(0, 5) : [];
    const scenes = rawScenes
      .map((s) => ({
        caption: String(s?.caption || '').trim(),
        prompt: String(s?.prompt || '').trim(),
      }))
      .filter((s) => s.prompt);
    if (!scenes.length) throw new Error('大模型未返回有效分镜');
    return {
      kind: 'comic',
      reply: String(raw.reply || '分镜短片马上就好。'),
      comic: {
        title: String(raw.title || '分镜短片').slice(0, 40),
        character: String(raw.character || '').trim(),
        scenes,
      },
      spec: null,
    };
  }

  if (String(raw.kind) === 'code') {
    return {
      kind: 'code',
      reply: String(raw.reply || '代码马上就好。'),
      lang: String(raw.lang || 'javascript').trim().toLowerCase(),
      spec: null,
    };
  }

  const rows = Array.isArray(raw?.data) ? raw.data : [];
  const hasValidValue = rows.some((r) => Number.isFinite(Number(r?.value)) && Number(r.value) > 0);
  if (!hasValidValue) throw new Error('大模型未返回有效数值');
  return { kind: 'chart', spec: normalizeSpec(raw) };
};

// 本地意图兜底：画图相关关键词。
const IMAGE_INTENT = /(图片|图画|画一张|画一幅|画个|海报|头像|壁纸|照片|风景|竹林|森林|山水|卡通|动漫形象|动漫人物|插画|壁纸|背景图)/;
// 编写代码相关关键词。
const CODE_INTENT = /(代码|编程|程序|脚本|函数|算法|网页|前端|页面|函数|正则|接口|爬虫|接口|python|javascript|html|css|java\b|c\+\+|c语言|sql|bash|typescript|go语言|rust|php|正则|代码段|写一段|写一个程序|写个程序|控制台|九九乘法|冒泡排序|数组操作)/i;
// 既不是视频也不是画图的闲聊/问答关键词。
const OTHER_INTENT = /(故事|小说|唱歌|歌曲|你好|您好|介绍一下|你是谁|聊天|讲个笑话)/;

/**
 * 调用 Cloudflare Workers AI 解析自然语言需求。
 * 返回 { kind, reply, spec, imagePrompt }：kind 为 chart/image/other。
 */
export const callLlm = async (instruction) => {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const imageByLocal = IMAGE_INTENT.test(instruction);
  const comicByLocal = COMIC_INTENT.test(instruction);
  const otherByLocal = OTHER_INTENT.test(instruction);
  const codeByLocal = CODE_INTENT.test(instruction);

  // 离线模式：未配置云端凭证时，直接用本地规则解析。
  if (!token || !account) {
    if (comicByLocal) {
      return { kind: 'other', reply: '分镜短片需要云端出图，当前离线模式暂不可用。', spec: null, offline: true };
    }
    if (imageByLocal) {
      return { kind: 'image', reply: '图片生成需要云端服务，当前离线模式暂不可用。', imagePrompt: instruction, spec: null, offline: true };
    }
    if (codeByLocal) {
      const loc = localCode(instruction);
      return { kind: 'code', reply: loc.reply, lang: loc.lang, code: loc.code, spec: null, offline: true };
    }
    if (otherByLocal) {
      return { kind: 'other', reply: '这个需求暂时做不了，给我标题和四组数据可以做柱状图视频，描述画面可以画图。', spec: null, offline: true };
    }
    const spec = fallbackSpecFromText(instruction);
    return {
      kind: 'chart',
      reply: `已按本地识别生成「${spec.title}」，视频马上就好。`,
      spec,
      offline: true,
    };
  }

  let result;
  try {
    result = await parseWithModel(token, account, instruction, PRIMARY_MODEL);
  } catch (e1) {
    try {
      result = await parseWithModel(token, account, instruction, FALLBACK_MODEL);
    } catch (e2) {
      if (comicByLocal) {
        // 模型解析失败时，分镜降级为单张图片，避免直接报错。
        return { kind: 'image', reply: '先给你画一张主角画面，分镜短片可以再描述得具体些。', imagePrompt: instruction, spec: null };
      }
      if (imageByLocal) {
        return { kind: 'image', reply: '图片马上就好。', imagePrompt: instruction, spec: null };
      }
      if (otherByLocal) {
        return { kind: 'other', reply: '这个需求暂时做不了，我可以做数据柱状图视频、静态图片和分镜短片。', spec: null };
      }
      if (codeByLocal) {
        const loc = localCode(instruction);
        return { kind: 'code', reply: loc.reply, lang: loc.lang, code: loc.code, spec: null };
      }
      const spec = fallbackSpecFromText(instruction);
      return { kind: 'chart', reply: `好的，已按你说的数据生成「${spec.title}」。`, spec };
    }
  }

  if (result.kind === 'comic') {
    return { kind: 'comic', reply: result.reply, comic: result.comic, spec: null };
  }
  if (result.kind === 'code') {
    return { kind: 'code', reply: result.reply, lang: result.lang || 'javascript', spec: null };
  }
  if (result.kind === 'image') {
    return { kind: 'image', reply: result.reply, imagePrompt: result.imagePrompt || instruction, spec: null };
  }
  if (result.kind === 'other') {
    return { kind: 'other', reply: result.reply, spec: null };
  }
  return {
    kind: 'chart',
    reply: `好的，已按你的需求生成「${result.spec.title}」，视频马上就好。`,
    spec: result.spec,
  };
};
