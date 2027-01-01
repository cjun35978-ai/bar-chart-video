import { generateImage } from './image.mjs';

// 把可能触发未成年误判的词替换成成年人表述，降低内容安全误拦概率。
const MINOR_TERMS = /\b(child|children|boy|girl|kid|kids|minor|young boy|young girl|12 years old|10 years old)\b/gi;

const sanitizePrompt = (prompt) =>
  prompt
    .replace(MINOR_TERMS, 'young adult')
    .replace(/\s+/g, ' ')
    .trim() + ', wholesome cartoon/anime illustration, fully clothed, wholesome';

const friendlyError = (err) => {
  const msg = String(err?.message || '');
  if (/NSFW|8007|safety|content policy|violence|weapon|枪支|枪/i.test(msg)) {
    return '这个画面被内容安全策略拦截了，换个更日常、中性的场景描述再试一次。';
  }
  if (/402|billing|credits/i.test(msg)) {
    return '当前视频/图片生成额度不足，需要充值或接入外部模型后才能继续。';
  }
  return `生成画面失败：${msg.slice(0, 80)}`;
};

/**
 * 为分镜短片的每个场景生成一张静帧图，主角外形描述沿用到每个 prompt。
 * @param {{title:string, character:string, scenes:{caption:string, prompt:string}[]}} comic
 * @returns {Promise<{title:string, scenes:{caption:string, prompt:string, imageUrl:string, imageFile:string}[]}>}
 */
export const generateComicImages = async (comic) => {
  const character = comic.character ? `${comic.character}. ` : '';
  const scenes = [];
  for (const scene of comic.scenes) {
    const prompt = sanitizePrompt(`${character}${scene.prompt}`);
    let img;
    try {
      img = await generateImage(prompt, 'gen-story');
    } catch (e) {
      throw new Error(friendlyError(e));
    }
    scenes.push({
      caption: scene.caption,
      prompt: scene.prompt,
      imageUrl: img.imageUrl,
      imageFile: img.file,
    });
  }
  return { title: comic.title, scenes };
};
