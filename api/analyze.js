// Vercel のサーバーレス関数 (POST /api/analyze)
// 処理はローカル開発用の server/ai-plugin.js と同じ。設定は server/ai-config.js を流用する。
import { getAiSettings, analyzeImage } from '../server/ai-provider.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  // 合言葉チェック(APP_KEY 未設定なら素通し)
  if (process.env.APP_KEY && req.headers['x-app-key'] !== process.env.APP_KEY) {
    return res.status(401).json({ error: '合言葉が違います。URLの末尾に ?key=合言葉 を付けて開き直してください' });
  }
  const settings = getAiSettings(process.env);
  if (!settings.apiKey) return res.status(500).json({ error: `${settings.keyName} が設定されていません` });
  try {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(req.body?.image || '');
    if (!m) return res.status(400).json({ error: '画像が不正です' });
    const items = await analyzeImage(settings, m[1], m[2]);
    console.log('[ai]', settings.provider, items.map((i) => `${i.type}/${i.form || i.mode}:${i.name}`).join(' , ') || '(none)');
    res.status(200).json({ items, model: settings.model });
  } catch (e) {
    console.error('[ai] error:', e?.status || '', e?.message || e);
    res.status(500).json({ error: e?.status === 401 ? 'APIキーが無効です' : 'AIの呼び出しに失敗しました' });
  }
}
