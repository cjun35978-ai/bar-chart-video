import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { callLlm, answerFromContext, writeCode, localCode } from './server/llm.mjs';
import { transcribe } from './server/voice.mjs';
import { renderSpec, renderComic } from './server/render.mjs';
import { generateImage } from './server/image.mjs';
import { generateComicImages } from './server/comic.mjs';
import { listEntries, addEntry, removeEntry, search } from './server/kb.mjs';
import { saveUpload, renderClips } from './server/clip.mjs';

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const envPath = path.resolve('.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const ROOT = path.resolve('.');
const PUBLIC_DIR = path.join(ROOT, 'public');
const OUT_DIR = path.join(ROOT, 'out');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mp4': 'video/mp4',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const readBody = (req, limit = 25 * 1024 * 1024) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });

const sendJson = (res, status, obj) => {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
};

// 渲染串行队列，避免并发渲染抢占 Chrome / CPU
let renderChain = Promise.resolve();
const enqueueRender = (job) => {
  const run = renderChain.then(() => job());
  renderChain = run.catch(() => {});
  return run;
};

const serveVideo = (req, res, name) => {
  const safeName = path.basename(name);
  const filePath = path.join(OUT_DIR, safeName);
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return sendJson(res, 404, { error: '视频不存在' });
  }
  const stat = fs.statSync(filePath);
  const range = req.headers.range;
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let start = m?.[1] ? Number(m[1]) : 0;
    let end = m?.[2] ? Number(m[2]) : stat.size - 1;
    if (Number.isNaN(start)) start = 0;
    if (Number.isNaN(end) || end >= stat.size) end = stat.size - 1;
    if (start > end) return sendJson(res, 416, { error: 'Range 不合法' });
    res.writeHead(206, {
      'Content-Type': 'video/mp4',
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, {
    'Content-Type': 'video/mp4',
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
  });
  fs.createReadStream(filePath).pipe(res);
};

const serveImage = (req, res, name) => {
  const safeName = path.basename(name);
  const filePath = path.join(OUT_DIR, safeName);
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return sendJson(res, 404, { error: '图片不存在' });
  }
  const stat = fs.statSync(filePath);
  res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': stat.size });
  fs.createReadStream(filePath).pipe(res);
};

const serveStatic = (res, urlPath) => {
  const rel = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath.slice(1));
  const filePath = path.join(PUBLIC_DIR, path.basename(rel));
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return sendJson(res, 404, { error: '页面不存在' });
  }
  const type = MIME[path.extname(filePath)] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type });
  fs.createReadStream(filePath).pipe(res);
};

const serveUpload = (req, res, name) => {
  const safeName = path.basename(name);
  const filePath = path.join(OUT_DIR, 'uploads', safeName);
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return sendJson(res, 404, { error: '素材不存在' });
  }
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || (ext === '.webp' ? 'image/webp' : 'application/octet-stream');
  const range = req.headers.range;
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let start = m?.[1] ? Number(m[1]) : 0;
    let end = m?.[2] ? Number(m[2]) : stat.size - 1;
    if (Number.isNaN(start)) start = 0;
    if (Number.isNaN(end) || end >= stat.size) end = stat.size - 1;
    res.writeHead(206, {
      'Content-Type': type,
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes' });
  fs.createReadStream(filePath).pipe(res);
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = url.pathname;

  try {
    if (process.env.PUBLIC_PASSWORD) {
      const key = req.headers['x-access-key'] || new URL(req.url, 'http://localhost').searchParams.get('key') || '';
      const expected = Buffer.from(process.env.PUBLIC_PASSWORD, 'utf8');
      const given = Buffer.from(String(key), 'utf8');
      const ok = given.length === expected.length && crypto.timingSafeEqual(given, expected);
      if (!ok) {
        res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('需要访问密码');
      }
    }

    if (req.method === 'GET' && p === '/api/health') {
      const offline = !process.env.CLOUDFLARE_API_TOKEN || !process.env.CLOUDFLARE_ACCOUNT_ID;
      return sendJson(res, 200, { ok: true, offline });
    }

    if (req.method === 'POST' && p === '/api/chat') {
      const body = await readBody(req);
      const parsed = JSON.parse(body.toString('utf8') || '{}');
      const text = String(parsed.text || '').trim();
      if (!text) return sendJson(res, 400, { error: '请输入或说出你的需求' });

      const result = await callLlm(text);
      if (result.kind === 'other') {
        const hits = search(text, 3);
        if (hits.length) {
          const contextText = hits
            .map((h, i) => `${i + 1}. 【${h.entry.title}】${h.entry.content}`)
            .join('\n');
          const answer = await answerFromContext(text, contextText);
          if (answer) {
            return sendJson(res, 200, {
              kind: 'kb',
              reply: answer,
              sources: hits.map((h) => h.entry.title),
            });
          }
        }
        return sendJson(res, 200, { reply: result.reply, kind: 'other' });
      }
      if (result.kind === 'code') {
        const generated = result.code ? result : (await writeCode(text)) || localCode(text);
        return sendJson(res, 200, {
          reply: generated.reply,
          kind: 'code',
          lang: generated.lang,
          code: generated.code,
        });
      }
      if (result.kind === 'image') {
        const img = await generateImage(result.imagePrompt);
        return sendJson(res, 200, {
          reply: result.reply,
          kind: 'image',
          imageUrl: img.imageUrl,
          imageFile: img.file,
        });
      }
      if (result.kind === 'comic') {
        const comic = await generateComicImages(result.comic);
        const output = await enqueueRender(() => renderComic(comic));
        const fileName = path.basename(output);
        return sendJson(res, 200, {
          reply: result.reply,
          kind: 'comic',
          title: comic.title,
          videoUrl: `/video/${fileName}`,
          videoFile: fileName,
          scenes: comic.scenes,
        });
      }
      const output = await enqueueRender(() => renderSpec(result.spec));
      const fileName = path.basename(output);
      return sendJson(res, 200, {
        reply: result.reply,
        kind: 'chart',
        spec: result.spec,
        videoUrl: `/video/${fileName}`,
        videoFile: fileName,
      });
    }

    if (req.method === 'POST' && p === '/api/clips/upload') {
      const body = await readBody(req, 60 * 1024 * 1024);
      const parsed = JSON.parse(body.toString('utf8') || '{}');
      const { name, mime, data } = parsed;
      if (!name || !data) return sendJson(res, 400, { error: '缺少素材数据' });
      const buffer = Buffer.from(String(data), 'base64');
      const saved = saveUpload(buffer, String(name), String(mime || ''));
      return sendJson(res, 200, saved);
    }

    if (req.method === 'POST' && p === '/api/clips/render') {
      const body = await readBody(req);
      const parsed = JSON.parse(body.toString('utf8') || '{}');
      const items = Array.isArray(parsed.items) ? parsed.items : [];
      if (!items.length) return sendJson(res, 400, { error: '请先添加至少一个素材' });
      const clean = items.map((it) => ({
        type: it.type === 'video' ? 'video' : 'image',
        src: String(it.src || ''),
        caption: String(it.caption || ''),
        durationSec: Number(it.durationSec) || (it.type === 'video' ? 5 : 3),
      })).filter((it) => it.src);
      if (!clean.length) return sendJson(res, 400, { error: '素材地址无效' });
      const output = await enqueueRender(() => renderClips({ title: parsed.title, transition: parsed.transition, items: clean }));
      const fileName = path.basename(output);
      return sendJson(res, 200, {
        kind: 'clip',
        videoUrl: `/video/${fileName}`,
        videoFile: fileName,
      });
    }

    if (req.method === 'POST' && p === '/api/stt') {
      const audio = await readBody(req);
      if (!audio.length) return sendJson(res, 400, { error: '未收到录音' });
      const mime = req.headers['x-audio-mime'] || 'audio/webm';
      const text = await transcribe(audio, mime);
      return sendJson(res, 200, { text });
    }

    if (req.method === 'GET' && p === '/api/kb') {
      return sendJson(res, 200, { entries: listEntries() });
    }

    if (req.method === 'POST' && p === '/api/kb') {
      const body = await readBody(req);
      const parsed = JSON.parse(body.toString('utf8') || '{}');
      const entry = addEntry(parsed);
      return sendJson(res, 200, { entry });
    }

    if (req.method === 'DELETE' && p.startsWith('/api/kb/')) {
      const id = decodeURIComponent(p.slice('/api/kb/'.length));
      const ok = removeEntry(id);
      return sendJson(res, ok ? 200 : 404, ok ? { ok: true } : { error: '条目不存在' });
    }

    if (req.method === 'GET' && p.startsWith('/image/')) {
      return serveImage(req, res, p.slice('/image/'.length));
    }

    if (req.method === 'GET' && p.startsWith('/video/')) {
      return serveVideo(req, res, p.slice('/video/'.length));
    }

    if (req.method === 'GET' && p.startsWith('/uploads/')) {
      return serveUpload(req, res, p.slice('/uploads/'.length));
    }

    if (req.method === 'GET') {
      return serveStatic(res, p);
    }

    return sendJson(res, 404, { error: '接口不存在' });
  } catch (e) {
    console.error('[server]', e.message);
    return sendJson(res, 500, { error: e.message || '服务器内部错误' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`语音视频助手已启动: http://${HOST}:${PORT}`);
});
