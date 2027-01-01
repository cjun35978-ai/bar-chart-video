import path from 'path';
import fs from 'fs';

const IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell';

const saveImage = (base64, prefix) => {
  const outDir = path.resolve('out');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const file = `${prefix}-${stamp}.jpg`;
  fs.writeFileSync(path.join(outDir, file), Buffer.from(base64, 'base64'));
  return { file, imageUrl: `/image/${file}` };
};

/**
 * 调用 Cloudflare Workers AI 文生图模型，返回 base64 图片。
 * @param {string} prompt 画面描述词
 * @returns {Promise<string>} base64 jpeg
 */
export const callImageModel = async (prompt) => {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !account) throw new Error('图片生成需要云端凭证，当前离线模式请改用文字数据生成柱状图视频');

  const resp = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${IMAGE_MODEL}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt, steps: 8 }),
    }
  );
  const json = await resp.json();
  if (!resp.ok) {
    throw new Error(`图片接口错误 ${resp.status}: ${JSON.stringify(json).slice(0, 200)}`);
  }
  const base64 = json?.result?.image;
  if (!base64) throw new Error('图片生成结果为空，请换个描述词重试');
  return base64;
};

/**
 * 生成一张静态图片并保存到 out/ 目录。
 * @param {string} prompt 画面描述词
 * @param {string} [prefix] 文件名前缀
 * @returns {Promise<{ file: string, imageUrl: string }>}
 */
export const generateImage = async (prompt, prefix = 'gen-img') => {
  const base64 = await callImageModel(prompt);
  return saveImage(base64, prefix);
};
