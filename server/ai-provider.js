// 使うAIの切り替えをここにまとめる。
// 環境変数 AI_PROVIDER=anthropic|gemini(未設定なら anthropic)と、AI_MODEL(未設定ならプロバイダの既定)で決まる。
// ai-plugin.js(ローカル)と api/analyze.js(Vercel)の両方から使う。
import Anthropic from '@anthropic-ai/sdk';
import { MAX_TOKENS, SYSTEM_PROMPT, USER_PROMPT, TOOL, TOOL_NAME } from './ai-config.js';

/** プロバイダごとの既定モデルと、APIキーの変数名 */
export const PROVIDERS = {
  // 速さ・安さ重視なら AI_MODEL=claude-haiku-5-5(こじつけが混ざりやすい)
  anthropic: { model: 'claude-sonnet-5-5', keyName: 'ANTHROPIC_API_KEY' },
  // 無料枠あり。精度重視なら AI_MODEL=gemini-4-neon / gemini-4-carbon
  gemini: { model: 'gemini-4-hydrogen', keyName: 'GEMINI_API_KEY' },
};
const DEFAULT_PROVIDER = 'anthropic';

/** モデルごとの追加設定(Claudeのみ)。載っていないモデルは追加設定なし */
const MODEL_OPTIONS = {
  'claude-sonnet-5-5': { effort: 'low' },
};

/** 設定を読み取る。知らないプロバイダなら既定(anthropic)にする */
export function getAiSettings(env) {
  let provider = (env.AI_PROVIDER || DEFAULT_PROVIDER).trim().toLowerCase();
  if (!PROVIDERS[provider]) {
    console.warn(`[ai] AI_PROVIDER=${provider} は不明なので ${DEFAULT_PROVIDER} を使います(${Object.keys(PROVIDERS).join(' / ')})`);
    provider = DEFAULT_PROVIDER;
  }
  const { model: defaultModel, keyName } = PROVIDERS[provider];
  const model = (env.AI_MODEL || '').trim() || defaultModel;
  return { provider, model, ...(MODEL_OPTIONS[model] || {}), apiKey: env[keyName], keyName };
}

/** 画像を解析して items を返す。失敗時は status 付きの Error を投げる */
export async function analyzeImage(settings, mime, data) {
  return settings.provider === 'gemini'
    ? analyzeWithGemini(settings.apiKey, settings.model, mime, data)
    : analyzeWithAnthropic(settings, mime, data);
}

/** report の強制を断られたモデル(次からは最初から auto で呼ぶ) */
const noForceTool = new Set();

async function analyzeWithAnthropic({ apiKey, model, effort }, mime, data) {
  const client = new Anthropic({ apiKey });
  const create = (toolChoice) => client.messages.create({
    model,
    max_tokens: MAX_TOKENS,
    system: SYSTEM_PROMPT,
    tools: [TOOL],
    tool_choice: toolChoice,
    ...(effort ? { output_config: { effort } } : {}),
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mime, data } },
        { type: 'text', text: USER_PROMPT },
      ],
    }],
  });
  const auto = { type: 'auto' };
  let msg;
  if (noForceTool.has(model)) msg = await create(auto);
  else {
    try {
      msg = await create({ type: 'tool', name: TOOL_NAME }); // report を必ず使わせる
    } catch (e) {
      // sonnet-5-5 などは強制の指定に非対応(400)。auto でやり直し、report を呼ばずに終わったら0件として扱う
      if (e?.status !== 400 || !String(e?.message).includes('tool_choice')) throw e;
      noForceTool.add(model);
      msg = await create(auto);
    }
  }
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
