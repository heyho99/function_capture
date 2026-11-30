# Vercel デプロイ手順

スマホから外でも使えるように、Vercel に公開する。

- フロント: `vite build` の静的ファイル
- API: `/api/analyze` を Vercel のサーバーレス関数で動かす
- HTTPS は Vercel が自動で付ける（カメラ利用の条件を満たす）

## 1. サーバーレス関数

`api/analyze.js` がサーバーレス関数になる（作成済み）。

- 中身は `server/ai-plugin.js`（ローカル用）と同じ処理
- AIの呼び出しは `server/ai-provider.js`、プロンプトは `server/prompts/` を使う
- APIキーはサーバー側の環境変数だけで使い、ブラウザには渡さない

## 2. 合言葉をクライアントから送る

URL が漏れると誰でも API キーを使えるため、合言葉で制限する。

- 起動時に入力画面を出し、`/api/auth` で確認できたら `localStorage` に保存する
- `?key=合言葉` 付きURLで開くと入力を省ける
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

- `https://<プロジェクト名>.vercel.app/` を開き、合言葉を入れる
- カメラの許可を求められたら許可する
- ホーム画面に追加すると、アプリのように起動できる

## 更新

- `main` に push すると自動で再デプロイされる
- 環境変数を変えたら、Vercel の Deployments から Redeploy する

## 注意

- リクエスト本体の上限は 4.5MB（画像はクライアントで縮小済みなので通常は収まる）
- API 利用料は Anthropic 側で発生する。Anthropic Console で利用上限を設定しておく
- ローカル開発（`npm run dev`）は従来どおり `server/ai-plugin.js` が動く
