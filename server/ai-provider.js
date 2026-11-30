// AIの呼び出しをここにまとめる。
// - shape(見える形)と relation(量の関係)は、用途ごとに別のクライアントで、別々のリクエストとして同時に送る
// - 使うAIは環境変数 AI_PROVIDER=anthropic|gemini(未設定なら anthropic)と AI_MODEL(未設定ならプロバイダの既定)で決まる
//   今は shape / relation とも同じ設定。分けたくなったら getAiSettings で用途ごとの変数を読む
// ai-plugin.js(ローカル)と api/analyze.js(Vercel)の両方から使う。
import Anthropic from '@anthropic-ai/sdk';
import { TASKS, TOOL_NAME } from './prompts/index.js';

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

/** 用途(shape / relation)ごとの設定を読み取る。知らないプロバイダなら既定(anthropic)にする */
export function getAiSettings(env, task) {
  let provider = (env.AI_PROVIDER || DEFAULT_PROVIDER).trim().toLowerCase();
  if (!PROVIDERS[provider]) {
    console.warn(`[ai:${task}] AI_PROVIDER=${provider} は不明なので ${DEFAULT_PROVIDER} を使います(${Object.keys(PROVIDERS).join(' / ')})`);
    provider = DEFAULT_PROVIDER;
  }
  const { model: defaultModel, keyName } = PROVIDERS[provider];
  const model = (env.AI_MODEL || '').trim() || defaultModel;
  return { provider, model, ...(MODEL_OPTIONS[model] || {}), apiKey: env[keyName], keyName };
}

/**
 * 用途ごとのクライアントを作る。
 * analyze(mime, data) は items を返す(各 item に mode=用途 を付ける)。失敗時は status 付きの Error を投げる
 */
export function createClient(task, settings) {
  const spec = TASKS[task];
  const call = settings.provider === 'gemini' ? geminiCaller(settings, spec) : anthropicCaller(settings, spec);
  return {
    task,
    settings,
    async analyze(mime, data) {
      const items = await call(mime, data);
      return items.map((it) => ({ ...it, mode: task }));
    },
  };
}

/**
 * shape 用と relation 用のクライアントをまとめたもの。
 * analyze は2つを同時に投げ、結果をつなげて返す。片方だけ失敗したら、もう片方の結果を返す
 */
export function createAnalyzer(env) {
  const clients = Object.keys(TASKS).map((task) => createClient(task, getAiSettings(env, task)));
  const missing = clients.find((c) => !c.settings.apiKey);
  return {
    clients,
    missingKey: missing?.settings.keyName || null,
    label: clients.map((c) => `${c.task}=${c.settings.model}`).join(' '),
    async analyze(mime, data) {
      const results = await Promise.allSettled(clients.map((c) => c.analyze(mime, data)));
      const failed = results.map((r, i) => [r, clients[i].task]).filter(([r]) => r.status === 'rejected');
      for (const [r, task] of failed) console.error(`[ai:${task}] error:`, r.reason?.status || '', r.reason?.message || r.reason);
      if (failed.length === results.length) {
        // 全部失敗したら、キー不正(401)を優先して投げる
        throw (failed.find(([r]) => r.reason?.status === 401) || failed[0])[0].reason;
      }
      return results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    },
  };
}

/** report の強制を断られたモデル(次からは最初から auto で呼ぶ) */
const noForceTool = new Set();

function anthropicCaller({ apiKey, model, effort }, spec) {
  const client = new Anthropic({ apiKey });
  const create = (toolChoice, mime, data) => client.messages.create({
    model,
    max_tokens: spec.maxTokens,
    system: spec.system,
    tools: [spec.tool],
    tool_choice: toolChoice,
    ...(effort ? { output_config: { effort } } : {}),
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mime, data } },
        { type: 'text', text: spec.user },
      ],
    }],
  });
  return async (mime, data) => {
    const auto = { type: 'auto' };
    let msg;
    if (noForceTool.has(model)) msg = await create(auto, mime, data);
    else {
      try {
        msg = await create({ type: 'tool', name: TOOL_NAME }, mime, data); // report を必ず使わせる
      } catch (e) {
        // sonnet-5-5 などは強制の指定に非対応(400)。auto でやり直し、report を呼ばずに終わったら0件として扱う
        if (e?.status !== 400 || !String(e?.message).includes('tool_choice')) throw e;
        noForceTool.add(model);
        msg = await create(auto, mime, data);
      }
    }
    const block = msg.content.find((b) => b.type === 'tool_use');
    return block?.input?.items || [];
  };
}

function geminiCaller({ apiKey, model }, spec) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  return async (mime, data) => {
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: spec.system }] },
      contents: [{
        role: 'user',
        parts: [
          { inlineData: { mimeType: mime, data } },
          { text: spec.user },
        ],
      }],
      generationConfig: {
        // 思考トークンも出力上限に含まれるため、思考を絞って上限も多めにする(足りないと出力が空になる)
        maxOutputTokens: spec.maxTokens * 4,
        thinkingConfig: { thinkingLevel: 'low' },
        responseMimeType: 'application/json',
        responseJsonSchema: spec.tool.input_schema, // ツールの入力スキーマをそのまま出力形式に使う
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
  };
}
