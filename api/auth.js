// Vercel のサーバーレス関数 (POST /api/auth)
// 合言葉が正しいかだけを返す。入力画面での確認用
import { checkKey, AUTH_ERROR } from '../server/auth.js';

export default function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!checkKey(process.env, req.headers['x-app-key'])) return res.status(401).json({ error: AUTH_ERROR });
  res.status(200).json({ ok: true });
}
