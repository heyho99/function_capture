// Vercel のサーバーレス関数 (POST /api/analyze)
// 処理はローカル開発用の server/ai-plugin.js と同じ。設定は server/ai-config.js を流用する。
import Anthropic from '@anthropic-ai/sdk';
import { DEFAULT_MODEL, MAX_TOKENS, SYSTEM_PROMPT, USER_PROMPT, TOOL, TOOL_NAME } from '../server/ai-config.js';

const client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
const model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  // 合言葉チェック(APP_KEY 未設定なら素通し)
  if (process.env.APP_KEY && req.headers['x-app-key'] !== process.env.APP_KEY) {
    return res.status(401).json({ error: '合言葉が違います。URLの末尾に ?key=合言葉 を付けて開き直してください' });
  }
  if (!client) return res.status(500).json({ error: 'ANTHROPIC_API_KEY が設定されていません' });
  try {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(req.body?.image || '');
    if (!m) return res.status(400).json({ error: '画像が不正です' });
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
    res.status(200).json({ items: block?.input?.items || [], model });
  } catch (e) {
    console.error('[ai] error:', e?.status || '', e?.message || e);
    res.status(500).json({ error: e?.status === 401 ? 'APIキーが無効です' : 'AIの呼び出しに失敗しました' });
  }
}
