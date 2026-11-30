// Vercel のサーバーレス関数 (POST /api/analyze)
// 処理はローカル開発用の server/ai-plugin.js と同じ。プロンプトは server/prompts/ を流用する。
// shape と relation は別々のリクエストで同時に探し、結果をまとめて返す(server/ai-provider.js)。
import { createAnalyzer } from '../server/ai-provider.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  // 合言葉チェック(APP_KEY 未設定なら素通し)
  if (process.env.APP_KEY && req.headers['x-app-key'] !== process.env.APP_KEY) {
    return res.status(401).json({ error: '合言葉が違います。URLの末尾に ?key=合言葉 を付けて開き直してください' });
  }
  const analyzer = createAnalyzer(process.env);
  if (analyzer.missingKey) return res.status(500).json({ error: `${analyzer.missingKey} が設定されていません` });
  try {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(req.body?.image || '');
    if (!m) return res.status(400).json({ error: '画像が不正です' });
    const items = await analyzer.analyze(m[1], m[2]);
    console.log('[ai]', analyzer.label, items.map((i) => `${i.type}/${i.form || i.mode}:${i.name}`).join(' , ') || '(none)');
    res.status(200).json({ items, model: analyzer.label });
  } catch (e) {
    console.error('[ai] error:', e?.status || '', e?.message || e);
    res.status(500).json({ error: e?.status === 401 ? 'APIキーが無効です' : 'AIの呼び出しに失敗しました' });
  }
}
