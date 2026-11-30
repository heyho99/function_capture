# カンスウ GET!

身の回りの風景から、AI(Claude)が「関数で表せるもの」を見つけ、ポップな吹き出し+曲線を重ねて表示。タップで捕獲して「関数ずかん」に登録するスマホ向けWebアプリ。
(例: たるんだ電線 → カテナリー / 投げたボール → 放物線 / ばね → 一次関数)

## 処理の流れ
1. 写真を最大1024pxに縮め、0.1刻みの座標グリッドを重ねてAIに送る(`src/main.js`)
2. サーバーが、次の2つを別々のリクエストで同時にAIへ送り、結果をまとめて返す(`server/ai-provider.js`、プロンプトは `server/prompts/` の `shape.js` / `relation.js`)
   - shape: 見える形が曲線のもの。曲線の種類、パラメータ付きの式(例: `a*cosh((x-h)/w)+k`)、曲線をなぞる点列(8〜20点)を返す
   - relation: 写っている物の量どうしの関係が関数になるもの(例: ばねののびと力)。式と、x・yの意味を返す
3. shape は、式の形はAIのものを正とし、パラメータの値だけを点列に合わせる(`src/fitgen.js`)
   - 点列を、重心が原点・y上向き・広がり約±1の座標に直す
   - 点と曲線のずれが最小になる値を、Nelder-Mead法で探す
   - ずれの測り方: `y=f(x)` は縦の差、`F(x,y)=0` はSampson距離、媒介変数は折れ線までの距離
4. ずれが小さければ曲線を写真に重ねて表示し、合わなければそのアイテムは出さない(`src/ai.js`)

## 準備
- Node.js 20.19 以上(または 22.12 以上)
- スマホとPCが同じWi-Fiにつながっていること

1. APIキーを設定する
   - 使う側のキーを発行する
     - Claude: [Anthropic Console](https://console.anthropic.com/)
     - Gemini: [Google AI Studio](https://aistudio.google.com/apikey)
   - `.env.example` を `.env` にコピーする
   - `AI_PROVIDER` を `anthropic`(既定) か `gemini` にする
   - `AI_MODEL` にモデル名を書く(空ならプロバイダの既定)
     - `claude-sonnet-5-5`(anthropicの既定): 精度重視。こじつけが少ない
     - `claude-haiku-5-5`: 速くて安い。こじつけが混ざりやすい
     - `gemini-4-hydrogen`(geminiの既定): 無料枠あり
   - 変数名に `VITE_` は付けない(ブラウザに漏れる)
   - 書き換えたら `npm run dev` を再起動する
2. `npm install`
3. `npm run dev`
4. 表示された `https://<PCのIP>:5173/` をスマホで開く

## Vercelでの公開
- GitHub連携済み。`main` に push すると、自動で本番デプロイされる
- デプロイだけならVercelのセットアップもコマンドも不要(GitHubへのpush権限があればよい)
- 公開URLを開くと合言葉の入力画面が出る(`APP_KEY` 設定時)
  - 一度通ると端末に保存され、次回から入力不要
  - `?key=合言葉` 付きURLで開くと入力を省ける
- 環境変数(`AI_PROVIDER`、`AI_MODEL`、APIキー、`APP_KEY`)は、Vercelダッシュボードの Settings → Environment Variables で設定する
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

