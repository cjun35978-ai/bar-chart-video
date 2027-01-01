import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { callLlm } from './server/llm.mjs';
import { transcribe } from './server/voice.mjs';
import { renderSpec } from './server/render.mjs';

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
const enqueueRender = (spec) => {
  const run = renderChain.then(() => renderSpec(spec));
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
        res.writeHead(401, {'Content-Type': 'text/plain; charset=utf-8'});
        return res.end('需要访问密码');
      }
    }

    if (req.method === 'GET' && p === '/api/health') {
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST' && p === '/api/chat') {
      const body = await readBody(req);
      const parsed = JSON.parse(body.toString('utf8') || '{}');
      const text = String(parsed.text || '').trim();
      if (!text) return sendJson(res, 400, { error: '请输入或说出你的需求' });

      const { reply, spec } = await callLlm(text);
      const output = await enqueueRender(spec);
      const fileName = path.basename(output);
      return sendJson(res, 200, {
        reply,
        spec,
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

    if (req.method === 'GET' && p.startsWith('/video/')) {
      return serveVideo(req, res, p.slice('/video/'.length));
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
