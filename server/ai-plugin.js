// 画像をAI(Claude/Gemini)に渡して「関数で表せるもの」を見つけてもらう中継API (POST /api/analyze)
// APIキーはサーバー側(.env)だけで使い、ブラウザには出さない。切り替えは .env の AI_PROVIDER / AI_MODEL。
// shape と relation は別々のリクエストで同時に探し、結果をまとめて返す(ai-provider.js)。
import { createAnalyzer } from './ai-provider.js';
import { checkKey, AUTH_ERROR } from './auth.js';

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
  const analyzer = createAnalyzer(env);

  const handler = async (req, res, next) => {
    const isAuth = req.url.startsWith('/api/auth');
    if (!isAuth && !req.url.startsWith('/api/analyze')) return next();
    if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
    // 合言葉チェック(.env の APP_KEY 未設定なら素通し)
    if (!checkKey(env, req.headers['x-app-key'])) return send(res, 401, { error: AUTH_ERROR });
    if (isAuth) return send(res, 200, { ok: true });
    if (analyzer.missingKey) return send(res, 500, { error: `${analyzer.missingKey} が .env に設定されていません` });
    try {
      const { image } = JSON.parse(await readBody(req));
      const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(image || '');
      if (!m) return send(res, 400, { error: '画像が不正です' });
      const items = await analyzer.analyze(m[1], m[2]);
      console.log('[ai]', analyzer.label, items.map((i) => `${i.type}/${i.form || i.mode}:${i.name}`).join(' , ') || '(none)');
      if (env.FC_DEBUG) console.log('[ai:raw]', JSON.stringify(items));
      send(res, 200, { items, model: analyzer.label });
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
