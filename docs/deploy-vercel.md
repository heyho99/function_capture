# Vercel デプロイ手順

スマホから外でも使えるように、Vercel に公開する。

- フロント: `vite build` の静的ファイル
- API: `/api/analyze` を Vercel のサーバーレス関数で動かす
- HTTPS は Vercel が自動で付ける（カメラ利用の条件を満たす）

## 1. サーバーレス関数を追加

`api/analyze.js` を作る。中身は `server/ai-plugin.js` と同じ処理で、`server/ai-config.js` を流用する。

```js
// Vercel のサーバーレス関数 (POST /api/analyze)
import Anthropic from '@anthropic-ai/sdk';
import { DEFAULT_MODEL, MAX_TOKENS, SYSTEM_PROMPT, USER_PROMPT, TOOL, TOOL_NAME } from '../server/ai-config.js';

const client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
const model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  // 合言葉チェック(APP_KEY 未設定なら素通し)
  if (process.env.APP_KEY && req.headers['x-app-key'] !== process.env.APP_KEY) {
    return res.status(401).json({ error: '合言葉が違います' });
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
    res.status(200).json({ items: block?.input?.items || [], model });
  } catch (e) {
    console.error('[ai] error:', e?.status || '', e?.message || e);
    res.status(500).json({ error: e?.status === 401 ? 'APIキーが無効です' : 'AIの呼び出しに失敗しました' });
  }
}
```

## 2. 合言葉をクライアントから送る

URL が漏れると誰でも API キーを使えるため、合言葉で制限する。

- 初回だけ `https://<URL>/?key=合言葉` で開き、`localStorage` に保存する
- `src/ai.js` の `fetch` にヘッダーを足す

- 保存後は URL から `key` を消す（スクショ等での漏れ防止）

## 3. GitHub に push

- `api/analyze.js` と `src/ai.js` の変更をコミットして `main` に push する
- `.env` はコミットしない

## 4. Vercel にプロジェクトを作成

1. https://vercel.com に GitHub アカウントでログイン
2. 「Add New → Project」で `function_capture` リポジトリを Import
3. 設定を確認
   - Framework Preset: `Vite`
   - Build Command: `vite build`
   - Output Directory: `dist`
4. Environment Variables に追加
   - `ANTHROPIC_API_KEY`: Claude の API キー
   - `APP_KEY`: 任意の合言葉
   - `AI_PROVIDER`: `anthropic`（既定）/ `gemini`
   - `AI_MODEL`: 変えたいときだけ（例: `claude-haiku-5-5`）
5. 「Deploy」を押す

CLI でやる場合:

```sh
npm i -g vercel
vercel            # 初回はプロジェクト作成の質問に答える
vercel env add ANTHROPIC_API_KEY
vercel env add APP_KEY
vercel --prod
```

## 5. スマホで開く

- `https://<プロジェクト名>.vercel.app/?key=合言葉` を開く
- カメラの許可を求められたら許可する
- ホーム画面に追加すると、アプリのように起動できる

## 更新

- `main` に push すると自動で再デプロイされる
- 環境変数を変えたら、Vercel の Deployments から Redeploy する

## 注意

- リクエスト本体の上限は 4.5MB（画像はクライアントで縮小済みなので通常は収まる）
- API 利用料は Anthropic 側で発生する。Anthropic Console で利用上限を設定しておく
- ローカル開発（`npm run dev`）は従来どおり `server/ai-plugin.js` が動く
