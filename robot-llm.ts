import {bundle} from '@remotion/bundler';
import {renderMedia, selectComposition} from '@remotion/renderer';
import axios from 'axios';
import path from 'path';
import fs from 'fs';

type Bar = {label: string; value: number};
type VideoSpec = {title: string; data: Bar[]};

const loadEnv = () => {
  const envPath = path.resolve('.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
};

const callLlm = async (instruction: string): Promise<VideoSpec> => {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !account) throw new Error('缺少 Cloudflare 凭证');

  const prompt = `你是严格的 JSON 转换器。把下面的视频需求转成一个 JSON 对象。
只输出一个 JSON 对象，禁止输出解释、禁止输出多个 JSON、禁止输出 markdown 代码块。
格式：{"title":"标题","data":[{"label":"Q1","value":120},{"label":"Q2","value":250},{"label":"Q3","value":430},{"label":"Q4","value":720}]}
要求：4 个数据项，label 用 Q1-Q4，value 是数字。
需求：${instruction}`;

  const resp = await axios.post(
    `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/meta/llama-3.1-8b-instruct`,
    {prompt, max_tokens: 300},
    {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    }
  );
  const json: any = resp.data;
  const text: string = json?.result?.choices?.[0]?.text ?? '';
  const cleaned = text.replace(/```json|```/g, '').trim();
  const extractFirstObject = (s: string): string => {
    const start = s.indexOf('{');
    if (start < 0) throw new Error('模型未返回有效 JSON: ' + text.slice(0, 200));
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
    throw new Error('JSON 不完整: ' + text.slice(0, 200));
  };
  const spec: VideoSpec = JSON.parse(extractFirstObject(cleaned));
  console.log('解析出的 JSON:', JSON.stringify(spec));
  if (!spec.title || !Array.isArray(spec.data)) throw new Error('JSON 结构不正确');
  return spec;
};

const run = async () => {
  loadEnv();
  const instruction = process.argv.slice(2).join(' ') || '生成季度增长动画';
  console.log('收到指令:', instruction);

  const spec = await callLlm(instruction);
  console.log('大模型解析结果:', JSON.stringify(spec, null, 2));

  const outDir = path.resolve('out');
  fs.mkdirSync(outDir, {recursive: true});
  const output = path.join(outDir, 'robot-video.mp4');

  const serveUrl = await bundle({
    entryPoint: path.resolve('src/index.ts'),
    webpackOverride: (c) => c,
  });
  const composition = await selectComposition({
    serveUrl,
    id: 'BarChartGrowth',
    inputProps: spec,
  });
  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    outputLocation: output,
    inputProps: spec,
  });
  console.log('视频生成完成:', output);
};

run().catch((e) => {
  console.error('执行失败:', e.message);
  process.exit(1);
});
