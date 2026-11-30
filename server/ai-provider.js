// AIプロバイダ(Claude / Gemini)の切り替えをここにまとめる。
// 切り替えは環境変数 AI_PROVIDER=anthropic|gemini(未設定なら anthropic)。
// ai-plugin.js(ローカル)と api/analyze.js(Vercel)の両方から使う。
import Anthropic from '@anthropic-ai/sdk';
import { MAX_TOKENS, SYSTEM_PROMPT, USER_PROMPT, TOOL, TOOL_NAME } from './ai-config.js';

export const DEFAULT_MODELS = {
  anthropic: 'claude-haiku-5-5', // 精度重視なら 'claude-sonnet-5-5'
  gemini: 'gemini-4-hydrogen', // 速度・効率重視で無料枠あり。精度重視なら 'gemini-4-neon' / 'gemini-4-carbon'
};

/** 設定を読み取る。キー未設定なら error を返す */
export function getAiSettings(env) {
  const provider = (env.AI_PROVIDER || 'anthropic').toLowerCase();
  if (provider === 'gemini') {
    return {
      provider,
      apiKey: env.GEMINI_API_KEY,
      model: env.GEMINI_MODEL || DEFAULT_MODELS.gemini,
      keyName: 'GEMINI_API_KEY',
    };
  }
  return {
    provider: 'anthropic',
    apiKey: env.ANTHROPIC_API_KEY,
    model: env.ANTHROPIC_MODEL || DEFAULT_MODELS.anthropic,
    keyName: 'ANTHROPIC_API_KEY',
  };
}

/** 画像を解析して items を返す。失敗時は status 付きの Error を投げる */
export async function analyzeImage({ provider, apiKey, model }, mime, data) {
  return provider === 'gemini'
    ? analyzeWithGemini(apiKey, model, mime, data)
    : analyzeWithAnthropic(apiKey, model, mime, data);
}

async function analyzeWithAnthropic(apiKey, model, mime, data) {
  const client = new Anthropic({ apiKey });
  const msg = await client.messages.create({
    model,
    max_tokens: MAX_TOKENS,
    system: SYSTEM_PROMPT,
    tools: [TOOL],
    tool_choice: { type: 'tool', name: TOOL_NAME },
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mime, data } },
        { type: 'text', text: USER_PROMPT },
      ],
    }],
  });
  const block = msg.content.find((b) => b.type === 'tool_use');
  return block?.input?.items || [];
}

async function analyzeWithGemini(apiKey, model, mime, data) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{
        role: 'user',
        parts: [
          { inlineData: { mimeType: mime, data } },
          { text: USER_PROMPT },
        ],
      }],
      generationConfig: {
        // 思考トークンも出力上限に含まれるため、思考を絞って上限も多めにする(足りないと出力が空になる)
        maxOutputTokens: MAX_TOKENS * 4,
        thinkingConfig: { thinkingLevel: 'low' },
        responseMimeType: 'application/json',
        responseJsonSchema: TOOL.input_schema, // ツールの入力スキーマをそのまま出力形式に使う
      },
  });
  // 503(混雑)は一時的なことが多いので、最大3回まで間をあけて再試行する
  let r;
  for (let attempt = 1; attempt <= 3; attempt++) {
    r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body,
    });
    if (r.status !== 503 || attempt === 3) break;
    await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
  }
  if (!r.ok) {
    const err = new Error(`Gemini API ${r.status}: ${(await r.text()).slice(0, 300)}`);
    // キー不正は 400(API_KEY_INVALID)/403 で返るため 401 に寄せる
    err.status = r.status === 403 || (r.status === 400 && err.message.includes('API_KEY_INVALID')) ? 401 : r.status;
    throw err;
  }
  const json = await r.json();
  const cand = json.candidates?.[0];
  const text = cand?.content?.parts?.map((p) => p.text || '').join('') || '';
  // 上限で切れた場合は「見つからなかった」と区別するためエラーにする
  if (cand?.finishReason === 'MAX_TOKENS') throw new Error('Gemini: 出力が上限(MAX_TOKENS)で途中終了');
  if (!text) return [];
  return JSON.parse(text).items || [];
}
