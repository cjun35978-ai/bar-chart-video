import {bundle} from '@remotion/bundler';
import {renderMedia, selectComposition} from '@remotion/renderer';
import path from 'path';
import fs from 'fs';

type Bar = {label: string; value: number};

type VideoSpec = {
  title: string;
  data: Bar[];
};

const parseSpec = (input: string): VideoSpec => {
  const jsonMatch = input.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    const parsed = JSON.parse(jsonMatch[0]);
    if (parsed.title && Array.isArray(parsed.data)) {
      return parsed as VideoSpec;
    }
  }

  const numbers = input.match(/\d+/g)?.map(Number) ?? [];
  const labels = ['Q1', 'Q2', 'Q3', 'Q4'];
  const values = numbers.length >= 4 ? numbers.slice(0, 4) : [120, 260, 420, 680];

  return {
    title: '季度数据增长',
    data: labels.map((label, i) => ({label, value: values[i]})),
  };
};

const run = async () => {
  const instruction = process.argv.slice(2).join(' ') || '生成季度增长动画';
  const spec = parseSpec(instruction);

  const outDir = path.resolve('out');
  fs.mkdirSync(outDir, {recursive: true});
  const output = path.join(outDir, 'robot-video.mp4');

  console.log('机器人收到指令:', instruction);
  console.log('解析出视频规格:', JSON.stringify(spec, null, 2));

  const entry = path.resolve('src/index.ts');
  const serveUrl = await bundle({entryPoint: entry, webpackOverride: (c) => c});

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

  console.log('机器人完成渲染:', output);
};

run().catch((err) => {
  console.error('机器人执行失败:', err);
  process.exit(1);
});
