import path from 'path';
import fs from 'fs';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { getServeUrl } from './render.mjs';

const UPLOAD_DIR = path.resolve('out/uploads');
const VIDEO_EXT = ['mp4', 'webm', 'mov', 'm4v'];
const IMG_EXT = ['jpg', 'jpeg', 'png', 'webp'];
const ALL_EXT = [...VIDEO_EXT, ...IMG_EXT];

/**
 * 保存上传的素材到 out/uploads/，返回可访问的本地地址。
 * @param {Buffer} buffer 文件字节
 * @param {string} name 原始文件名
 * @param {string} mime MIME 类型
 * @returns {{ url: string, file: string, name: string, type: 'video'|'image' }}
 */
export const saveUpload = (buffer, name, mime) => {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (!ALL_EXT.includes(ext)) {
    throw new Error('不支持的素材类型：' + name + '（支持 mp4/webm/mov/jpg/png/webp）');
  }
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const stamp = Date.now().toString(36);
  const safe = name.replace(/[^\w.-]+/g, '_').slice(0, 60);
  const file = `${stamp}-${safe}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, file), buffer);
  const type = VIDEO_EXT.includes(ext) || String(mime || '').startsWith('video/') ? 'video' : 'image';
  return { url: `/uploads/${file}`, file, name, type };
};

/**
 * 把本地素材按顺序拼成成片 mp4，返回输出文件绝对路径。
 * @param {{title:string, transition:'none'|'fade', items:{type:'video'|'image', src:string, caption:string, durationSec:number}[]}} payload
 * @returns {Promise<string>}
 */
export const renderClips = async ({ title, transition, items }) => {
  const serveUrl = await getServeUrl();
  const inputProps = { title: title || '', transition: transition || 'fade', items };
  const composition = await selectComposition({
    serveUrl,
    id: 'ClipEditor',
    inputProps,
  });

  const outDir = path.resolve('out');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const output = path.join(outDir, `clip-${stamp}.mp4`);

  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    outputLocation: output,
    inputProps,
  });

  return output;
};
