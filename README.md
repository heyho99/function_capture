# カンスウ GET!

身の回りの風景から、AI(Claude)が「関数で表せるもの」を見つけ、ポップな吹き出し+曲線を重ねて表示。タップで捕獲して「関数ずかん」に登録するスマホ向けWebアプリ。
(例: たるんだ電線 → カテナリー / 投げたボール → 放物線 / ばね → 一次関数)

## 準備
1. `.env` に `ANTHROPIC_API_KEY=...` を書く(`.env.example` 参照。VITE_ は付けない)
2. `npm install`
3. `npm run dev`

表示された `https://<PCのIP>:5173/` をスマホ(同じWi-Fi)で開く。
自己署名証明書の警告が出るので「詳細 → 進む」で許可(カメラはHTTPS必須)。

## しくみ
- 🔍「AIでさがす」: 撮影 → `/api/analyze`(Vite開発サーバーの中継。キーはサーバー側のみ) → Claude(モデル名・プロンプト・出力スキーマは `server/ai-config.js` で管理。モデルは `.env` の `ANTHROPIC_MODEL` でも上書き可)が対象と曲線上の点列を返す → `src/fit.js` が最小二乗で関数を当てはめて重ね描き。
- 図鑑は端末の localStorage に保存。
- 🖼️ボタンで、撮影済みの写真からもAIで探せる。
- `npm test` / `node test/fit.test.mjs` でテスト。
