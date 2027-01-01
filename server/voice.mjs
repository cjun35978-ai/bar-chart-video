const ASR_MODEL = '@cf/openai/whisper';

const buildMultipart = (fields, fileField, fileName, mime, fileBuffer) => {
  const boundary = '----RobotBoundary' + Math.random().toString(16).slice(2);
  const parts = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`)
    );
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${fileField}"; filename="${fileName}"\r\nContent-Type: ${mime}\r\n\r\n`
    )
  );
  parts.push(fileBuffer);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));
  return { boundary, body: Buffer.concat(parts) };
};

/**
 * 语音转文字：调用 Cloudflare Workers AI Whisper。
 * @param {Buffer} audioBuffer 录音二进制
 * @param {string} mime 录音 MIME 类型（audio/webm 等）
 * @returns {Promise<string>} 识别出的文本
 */
export const transcribe = async (audioBuffer, mime = 'audio/webm') => {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !account) throw new Error('语音识别需要云端凭证，当前离线模式请改用文字输入');

  const ext = mime.includes('ogg') ? 'ogg' : mime.includes('wav') ? 'wav' : 'webm';
  const { boundary, body } = buildMultipart(
    { prompt: '以下是中文语音，请使用中文输出识别结果。' },
    'audio',
    `audio.${ext}`,
    mime,
    audioBuffer
  );

  const resp = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${ASR_MODEL}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
      },
      body,
    }
  );

  const json = await resp.json();
  if (!resp.ok) {
    throw new Error(`语音识别接口错误 ${resp.status}: ${JSON.stringify(json).slice(0, 200)}`);
  }
  const result = json?.result ?? {};
  const text = String(result.text || result.transcription || '').trim();
  if (!text) throw new Error('语音识别结果为空，请靠近麦克风重试');
  return text;
};
