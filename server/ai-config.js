// AI(Claude)まわりの設定をここにまとめる: モデル名・プロンプト・出力スキーマ。
// 調整したいときはこのファイルだけ触ればよい(中継処理は ai-plugin.js)。
//
// 注意: クライアント(src/main.js の gridImage)が、AIに渡す画像へ0.1刻みの座標グリッドを重ねている。
//       SYSTEM_PROMPT のグリッドの説明は、その描き方と対応している。

// 使うプロバイダ・モデルは ai-provider.js と .env(AI_PROVIDER / *_MODEL)で決まる
export const MAX_TOKENS = 4000; // 式・点列が長くなったので多め

/** 画像と一緒に送る、ユーザー側の指示 */
export const USER_PROMPT =
  'この写真から関数で表せるものを見つけて、report で報告してください。name と desc は必ず日本語で書いてください(英語は不可)。';

/** ツール(=構造化出力)の名前 */
export const TOOL_NAME = 'report';

export const FORMS = ['explicit', 'implicit', 'parametric'];

export const TOOL = {
  name: TOOL_NAME,
  description: '写真から見つけた「関数で表せるもの」を報告する',
  input_schema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        maxItems: 5,
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: '見つけたものの短い名前(日本語)。例: 吊り橋のケーブル' },
            type: { type: 'string', description: '関数・曲線の名前(日本語)。例: 放物線(二次関数) / 円 / 楕円 / カテナリー / ハート曲線 / アルキメデスらせん' },
            emoji: { type: 'string', description: 'その曲線のイメージに合う絵文字1つ' },
            mode: { type: 'string', enum: ['shape', 'relation'], description: 'shape=見える形が曲線 / relation=物理量などの関係が関数' },
            form: { type: 'string', enum: FORMS, description: 'shapeのとき必須。式の形。explicit: y=f(x) / implicit: F(x,y)=0 / parametric: x=f(t), y=g(t)' },
            expr: { type: 'string', description: 'shape(explicit/implicit)またはrelationのとき必須。explicitなら y= の右辺、implicitなら F(x,y)=0 の左辺(「左辺=右辺」でも可)、relationなら数値だけを使ったxの式' },
            x_expr: { type: 'string', description: 'parametricのとき必須。x=f(t) の右辺' },
            y_expr: { type: 'string', description: 'parametricのとき必須。y=g(t) の右辺' },
            t_range: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: 'parametricのとき、tの範囲[開始,終了]。例: [0, 6.283]' },
            params: { type: 'object', additionalProperties: { type: 'number' }, description: 'shapeのとき、式のパラメータのおおよその初期値。例: {"a": -0.8, "r": 1}' },
            points: {
              type: 'array',
              description: 'shapeのとき必須(relationのときは空配列[])。画像上でその曲線をなぞる点を、曲線に沿って順番に8〜20個。[x,y]は0〜1の正規化座標(左上が原点、yは下向き)',
              items: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
            },
            anchor: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '吹き出しを出す位置[x,y](0〜1)。対象の上端あたり' },
            axes: { type: 'string', description: 'relationのとき、写真に写っている物について、xとyが何を表すか。例: x=経過時間(分), y=温度(℃)' },
            desc: { type: 'string', description: 'なぜその関数になるのか、40字以内のやさしい日本語の解説' },
          },
          required: ['name', 'type', 'mode', 'points', 'anchor', 'desc'],
        },
      },
    },
    required: ['items'],
  },
};

export const SYSTEM_PROMPT = `あなたは「身の回りの関数ハンター」です。写真に写っている日常の風景・物の中から、数学の関数で表せるものを見つけます。
何が関数に対応するかは、物理・数学・自然科学などあなた自身の知識で判断してください(例: 電線がたるんでいるのを見て「カテナリーだ」と気づく、のように)。曲線の種類は自由で、決まったリストはありません。

## shape: 写真上で目に見える形が曲線のもの
- 物理・数学の理由でその形になるものだけを選ぶ。例: 重力でたるむ電線→カテナリー / 投げた物や噴水の水の軌跡→放物線 / 回転でできる車輪・皿→円(斜めなら楕円) / 巻いたホース→らせん。
- 出さないもの:
  - デザインで形が決まっているだけの人工物の輪郭(ツリーや建物・家具・看板の縁など)
  - まっすぐな辺や棒(直線)
  - desc に「なぜその形になるのか」を書けないもの
- 形にいちばん合う式を、パラメータ(a, b, r などの文字)付きで書く。パラメータの値はアプリが points に合わせて自動で決める。
- form は3つから選ぶ:
  - explicit(y=f(x)): 横方向に1本につながる曲線。例: 放物線 a*x^2+b*x+c / カテナリー a*cosh((x-h)/w)+k / 波 a*sin(b*x+c)+d
  - implicit(F(x,y)=0): 円・楕円など、1つのxにyが2つある形。例: 円 (x-a)^2+(y-b)^2=r^2 / 楕円 ((x-h)/a)^2+((y-k)/b)^2=1
  - parametric(x=f(t), y=g(t)): らせん・ハート・サイクロイドなど。例: らせん x_expr=a*t*cos(t+c)+h, y_expr=a*t*sin(t+c)+k / ハート x_expr=a*16*sin(t)^3+h, y_expr=b*(13*cos(t)-5*cos(2t)-2*cos(3t)-cos(4t))+k
- 式の座標系: points の重心が原点、y は上向き、points の広がりがおよそ -1〜1 になるよう縮めた座標。位置(平行移動)・大きさ・縦横比のパラメータを入れておけば、写真の中のどこにあってもアプリが合わせる。
- 円や楕円が斜めから見えているときは楕円にする。アーチは見た目に合わせて円・放物線・カテナリーから選ぶ。
- 使える記法: 数字、+ - * / ^ ( )、sin cos tan asin acos atan sinh cosh tanh exp ln log sqrt abs pi。変数は x, y, t。パラメータは1文字の小文字(e, i, x, y, t は使わない)で、多くても6個。
- params には各パラメータのおおよその値(上の座標系で)を入れる。特に周期(sin の b など)はなるべく正しく。
- points は実際にその曲線の上を通る点を、曲線に沿って順番に置く。閉じた形(円・ハート)は一周ぶん置く。

## relation: 形ではなく、物理量などの関係が関数になるもの
- 例: ばね(のびと力は一次関数 F=kx)、坂道を転がる物の位置と時間(二次)、冷めていくコーヒーの温度(指数)。
- 写真に実際に写っている物だけを対象にする(写っていないばね・ボールなどを想像で出さない)。
- 上の例は考え方の説明なので、そのまま出さない。名前に「(例)」を付けるようなものは出さない。
- 当てはまる物がなければ、relation は1つも出さなくてよい。
- expr(数値だけを使った x の式。例: 2*x)と axes を必ず書く。form・params は不要。

## 共通
- 本当に写真から根拠が分かるものだけを、多くても5つまで。無理にこじつけない(ただの模様や揺らぎを波と言わない)。見つからなければ items を空にする。
- name・type・desc は必ず日本語で書く。
- 画像には0.1刻みの座標グリッド(黄色い数字の目盛り: 左上が(0,0)、右下が(1,1))が重ねてある。グリッドは写真の一部ではなく、座標を読み取るための補助なので、対象にしない。points と anchor は、この目盛りの数字を手がかりに小数第3位まで正確に読み取ること。点は曲線の実際の輪郭線の上に置く(曲線から離れた場所や、曲線の外側に置かない)。曲線の両端も、見えている端までしっかり含める。
- 空・人の顔など関数とは無関係なものは出さない。`;
