import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import path from 'path';
import fs from 'fs';

let serveUrlPromise = null;

export const getServeUrl = () => {
  if (!serveUrlPromise) {
    serveUrlPromise = bundle({
      entryPoint: path.resolve('src/index.ts'),
      webpackOverride: (c) => c,
    });
  }
  return serveUrlPromise;
};

/**
 * 根据视频规格渲染 mp4，返回输出文件绝对路径。
 * @param {{title:string, data:{label:string,value:number}[]}} spec
 * @returns {Promise<string>}
 */
export const renderSpec = async (spec) => {
  const serveUrl = await getServeUrl();
  const composition = await selectComposition({
    serveUrl,
    id: 'BarChartGrowth',
    inputProps: spec,
  });

  const outDir = path.resolve('out');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const output = path.join(outDir, `gen-${stamp}.mp4`);

  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    outputLocation: output,
    inputProps: spec,
  });

  return output;
};

/**
 * 渲染分镜漫画短片 mp4，返回输出文件绝对路径。
 * @param {{title:string, scenes:{caption:string, imageUrl:string}[]}} comic
 * @returns {Promise<string>}
 */
export const renderComic = async (comic) => {
  const serveUrl = await getServeUrl();
  const composition = await selectComposition({
    serveUrl,
    id: 'StoryboardComic',
    inputProps: comic,
  });

  const outDir = path.resolve('out');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const output = path.join(outDir, `gen-story-${stamp}.mp4`);

  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    outputLocation: output,
    inputProps: comic,
  });

  return output;
};
