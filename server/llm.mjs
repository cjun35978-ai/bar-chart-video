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

const SYSTEM_PROMPT = `你是严格的 JSON 转换器。把用户的视频需求转成一个 JSON 对象。
只输出一个 JSON 对象，禁止输出解释、禁止输出多个 JSON、禁止输出 markdown 代码块。
JSON 格式：
{"reply":"一句完整、不超过 30 字的友好确认说明，必须包含标题","title":"视频标题","data":[{"label":"Q1","value":120},{"label":"Q2","value":260},{"label":"Q3","value":420},{"label":"Q4","value":680}]}
要求：data 固定 4 项，label 用 Q1-Q4，value 是大于 0 的数字；用户没给的数值用默认值；title 要具体，不能只写"视频/图表"。`;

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
    return {
      label: String(row.label || label),
      value: Number.isFinite(value) && value > 0 ? value : DEFAULT_VALUES[i],
    };
  });
  return { title, data };
};

const fallbackSpecFromText = (instruction) => {
  const numbers = (instruction.match(/\d+/g) || []).map(Number);
  const values = numbers.length >= 4 ? numbers.slice(0, 4) : DEFAULT_VALUES.slice();
  return {
    title: '季度销售额增长',
    data: LABELS.map((label, i) => ({ label, value: values[i] ?? DEFAULT_VALUES[i] })),
  };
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

const parseWithModel = async (token, account, instruction, model) => {
  const payload =
    model === PRIMARY_MODEL
      ? {
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: instruction },
          ],
          max_tokens: 320,
        }
      : {
          prompt: `${SYSTEM_PROMPT}\n用户需求：${instruction}`,
          max_tokens: 320,
        };

  const text = await callWorkersAi(token, account, model, payload);
  if (!text) throw new Error('大模型返回为空');
  const cleaned = text.replace(/```json|```/g, '').trim();
  return normalizeSpec(JSON.parse(extractFirstObject(cleaned)));
};

/**
 * 调用 Cloudflare Workers AI 解析自然语言需求。
 * 返回 { reply, spec }：reply 是给用户的口语化确认，spec 是视频规格。
 */
export const callLlm = async (instruction) => {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !account) {
    throw new Error('缺少 Cloudflare 凭证（CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID）');
  }

  let spec;
  let usedFallback = false;
  try {
    spec = await parseWithModel(token, account, instruction, PRIMARY_MODEL);
  } catch (e1) {
    try {
      spec = await parseWithModel(token, account, instruction, FALLBACK_MODEL);
    } catch (e2) {
      spec = fallbackSpecFromText(instruction);
      usedFallback = true;
    }
  }

  const reply = usedFallback
    ? `好的，已按你说的数据生成「${spec.title}」。`
    : `好的，已按你的需求生成「${spec.title}」，视频马上就好。`;
  return { reply, spec };
};
