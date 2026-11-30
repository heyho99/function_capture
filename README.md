# カンスウ GET!

身の回りの風景から、AI(Claude)が「関数で表せるもの」を見つけ、ポップな吹き出し+曲線を重ねて表示。タップで捕獲して「関数ずかん」に登録するスマホ向けWebアプリ。
(例: たるんだ電線 → カテナリー / 投げたボール → 放物線 / ばね → 一次関数)

## 準備
- Node.js 20.19 以上(または 22.12 以上)
- スマホとPCが同じWi-Fiにつながっていること

1. APIキーを設定する
   - 使う側のキーを発行する
     - Claude: [Anthropic Console](https://console.anthropic.com/)
     - Gemini: [Google AI Studio](https://aistudio.google.com/apikey)
   - `.env.example` を `.env` にコピーする
   - `AI_PROVIDER` を `anthropic` か `gemini` にする
   - 変数名に `VITE_` は付けない(ブラウザに漏れる)
   - 書き換えたら `npm run dev` を再起動する
2. `npm install`
3. `npm run dev`
4. 表示された `https://<PCのIP>:5173/` をスマホで開く

## Vercelでの公開
- GitHub連携済み。`main` に push すると、自動で本番デプロイされる
- デプロイだけならVercelのセットアップもコマンドも不要(GitHubへのpush権限があればよい)
- 公開URLは `https://<プロジェクト名>.vercel.app/?key=合言葉` で開く
- 環境変数(`AI_PROVIDER`、APIキー、`APP_KEY`)は、Vercelダッシュボードの Settings → Environment Variables で設定する
  - 変えたら Deployments から Redeploy する(push だけでは反映されない)

### CLIを使う場合(任意)
Vercelチームへの招待が必要。
```sh
npm i -g vercel
vercel login
vercel link                 # 既存プロジェクト function_capture を選ぶ
vercel env pull             # .env.local を生成(任意)
```
- `.vercel/` はコミットされないので、PCごとに `vercel link` が必要
- `.env.local` は `.env` より優先されるので、ローカルの設定が効かなくなることがある

