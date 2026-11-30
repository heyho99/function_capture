// 画像をClaudeに渡して「関数で表せるもの」を見つけてもらう中継API (POST /api/analyze)
// APIキーはサーバー側(.env の ANTHROPIC_API_KEY)だけで使い、ブラウザには出さない。
import Anthropic from '@anthropic-ai/sdk';
import { DEFAULT_MODEL, MAX_TOKENS, SYSTEM_PROMPT, USER_PROMPT, TOOL, TOOL_NAME } from './ai-config.js';


function readBody(req, limit = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(obj));
}

export function aiPlugin(env) {
  const apiKey = env.ANTHROPIC_API_KEY;
  const model = env.ANTHROPIC_MODEL || DEFAULT_MODEL;
  const client = apiKey ? new Anthropic({ apiKey }) : null;

  const handler = async (req, res, next) => {
    if (!req.url.startsWith('/api/analyze')) return next();
    if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
    if (!client) return send(res, 500, { error: 'ANTHROPIC_API_KEY が .env に設定されていません' });
    try {
      const { image } = JSON.parse(await readBody(req));
      const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(image || '');
      if (!m) return send(res, 400, { error: '画像が不正です' });
      const msg = await client.messages.create({
        model,
        max_tokens: MAX_TOKENS,
        system: SYSTEM_PROMPT,
        tools: [TOOL],
        tool_choice: { type: 'tool', name: TOOL_NAME },
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } },
            { type: 'text', text: USER_PROMPT },
          ],
        }],
      });
      const block = msg.content.find((b) => b.type === 'tool_use');
      console.log('[ai]', (block?.input?.items || []).map((i) => `${i.type}/${i.form || i.mode}:${i.name}`).join(' , ') || '(none)');
      if (env.FC_DEBUG) console.log('[ai:raw]', JSON.stringify(block?.input?.items));
      send(res, 200, { items: block?.input?.items || [], model });
    } catch (e) {
      console.error('[ai] error:', e?.status || '', e?.message || e);
      send(res, 500, { error: e?.status === 401 ? 'APIキーが無効です' : 'AIの呼び出しに失敗しました' });
    }
  };

  return {
    name: 'fc-ai',
    configureServer(server) { server.middlewares.use(handler); },
    configurePreviewServer(server) { server.middlewares.use(handler); },
  };
}
