import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

const DATA_DIR = path.resolve('data');
const DATA_FILE = path.join(DATA_DIR, 'knowledge.json');

const SEED_ENTRIES = [
  {
    title: '助手能做什么',
    content:
      '这个助手支持三类创作：给标题和四组数据生成柱状图增长视频；描述画面生成一张静态图片；给有人物、有情节的故事生成三到五幕分镜漫画短片。',
    tags: ['功能', '介绍'],
  },
  {
    title: '如何生成柱状图视频',
    content:
      '在输入框给出标题和四组类目与对应数值，例如“衣服 90、食品 210、数码 160、美妆 300”，助手会调用 Remotion 渲染出柱状图增长动画并在右侧播放。',
    tags: ['柱状图', '使用方法'],
  },
  {
    title: '知识库怎么用',
    content:
      '在右侧知识库面板填写标题、正文和标签即可添加条目；之后在对话框提问，助手会先检索知识库里的相关条目，再依据这些内容回答，不会编造资料里没有的信息。',
    tags: ['知识库', '使用方法'],
  },
];

const tokenize = (text) => {
  const t = String(text || '').toLowerCase();
  const tokens = [];
  const words = t.match(/[a-z0-9]+/g) || [];
  tokens.push(...words);
  const cjk = t.match(/[\u4e00-\u9fff]+/g) || [];
  for (const seg of cjk) {
    if (seg.length === 1) {
      tokens.push(seg);
      continue;
    }
    for (let i = 0; i < seg.length - 1; i++) tokens.push(seg.slice(i, i + 2));
    for (const ch of seg) tokens.push(ch);
  }
  return tokens;
};

const termFreq = (tokens) => {
  const m = new Map();
  for (const t of tokens) m.set(t, (m.get(t) || 0) + 1);
  return m;
};

const norm = (tf) => {
  let sum = 0;
  for (const c of tf.values()) sum += c * c;
  return Math.sqrt(sum) || 1;
};

let entries = [];

const save = () => {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(entries, null, 2), 'utf8');
};

const load = () => {
  if (fs.existsSync(DATA_FILE)) {
    try {
      entries = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      if (Array.isArray(entries)) return;
    } catch {
      entries = [];
    }
  } else {
    entries = SEED_ENTRIES.map((e) => ({
      id: crypto.randomUUID(),
      title: e.title,
      content: e.content,
      tags: e.tags,
      source: 'seed',
      createdAt: new Date().toISOString(),
    }));
    save();
  }
};

load();

const scoreEntry = (queryTokens, qTf, entry) => {
  // 标题词权重翻倍，标签词加权，提升命中相关性
  const entryTokens = [
    ...tokenize(entry.title),
    ...tokenize(entry.title),
    ...tokenize(entry.content),
    ...tokenize((entry.tags || []).join(' ')),
  ];
  const dTf = termFreq(entryTokens);
  let dot = 0;
  for (const [tok, c] of qTf) {
    if (dTf.has(tok)) dot += Math.min(c, dTf.get(tok));
  }
  const score = dot / (norm(qTf) * norm(dTf));
  return score;
};

/**
 * 检索知识库，返回相关条目与相关度分数。
 * @param {string} query 用户问题
 * @param {number} k 最多返回条数
 * @returns {Array<{entry:object, score:number, snippet:string}>}
 */
export const search = (query, k = 3) => {
  const qTokens = tokenize(query);
  if (!qTokens.length) return [];
  const qTf = termFreq(qTokens);
  return entries
    .map((entry) => ({ entry, score: scoreEntry(qTokens, qTf, entry) }))
    .filter((s) => s.score >= 0.12)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map((s) => ({
      entry: s.entry,
      score: Number(s.score.toFixed(3)),
      snippet: String(s.entry.content || '').slice(0, 80),
    }));
};

/** 列出全部条目（不含内部检索字段）。 */
export const listEntries = () =>
  entries.map(({ id, title, content, tags, source, createdAt }) => ({
    id,
    title,
    content,
    tags,
    source,
    createdAt,
  }));

/**
 * 新增一条知识库条目。
 * @param {{title:string, content:string, tags?:string[]}} data
 */
export const addEntry = ({ title, content, tags }) => {
  const titleText = String(title || '').trim();
  const body = String(content || '').trim();
  if (!titleText && !body) throw new Error('标题和正文至少填写一项');
  const entry = {
    id: crypto.randomUUID(),
    title: titleText.slice(0, 60),
    content: body.slice(0, 4000),
    tags: Array.isArray(tags)
      ? tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 10)
      : String(tags || '').split(/[,，、\s]+/).map((t) => t.trim()).filter(Boolean).slice(0, 10),
    source: 'manual',
    createdAt: new Date().toISOString(),
  };
  entries.push(entry);
  save();
  return entry;
};

/** 按 ID 删除条目。 */
export const removeEntry = (id) => {
  const idx = entries.findIndex((e) => e.id === id);
  if (idx < 0) return false;
  entries.splice(idx, 1);
  save();
  return true;
};
