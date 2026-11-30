// AI(Claude)まわりの設定をここにまとめる: モデル名・プロンプト・出力スキーマ。
// 調整したいときはこのファイルだけ触ればよい(中継処理は ai-plugin.js)。
//
// 注意: クライアント(src/main.js の gridImage)が、AIに渡す画像へ0.1刻みの座標グリッドを重ねている。
//       SYSTEM_PROMPT のグリッドの説明は、その描き方と対応している。

/** 使うモデル。.env の ANTHROPIC_MODEL で上書きできる */
export const DEFAULT_MODEL = 'claude-haiku-5-5'; // 精度重視なら 'claude-sonnet-5-5'
export const MAX_TOKENS = 2500;

/** 画像と一緒に送る、ユーザー側の指示 */
export const USER_PROMPT =
  'この写真から関数で表せるものを見つけて、report で報告してください。name と desc は必ず日本語で書いてください(英語は不可)。';

/** ツール(=構造化出力)の名前 */
export const TOOL_NAME = 'report';

export const KINDS = ['linear', 'parabola', 'catenary', 'sine', 'exponential', 'other'];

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
            kind: { type: 'string', enum: KINDS, description: '関数の種類' },
            mode: { type: 'string', enum: ['shape', 'relation'], description: 'shape=見える形が曲線 / relation=物理量などの関係が関数' },
            points: {
              type: 'array',
              description: 'shapeのとき必須(relationのときは空配列[])。画像上でその曲線をなぞる点を、曲線に沿って順番に6〜12個。[x,y]は0〜1の正規化座標(左上が原点、yは下向き)',
              items: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
            },
            anchor: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '吹き出しを出す位置[x,y](0〜1)。対象の上端あたり' },
            expr: { type: 'string', description: 'relationのとき必須。xの式。使える記法: + - * / ^ ( ) sin cos tan exp ln sqrt abs pi。例: 2*x' },
            axes: { type: 'string', description: 'relationのとき、xとyが何を表すか。例: x=ばねののび(cm), y=ばねの力(N)' },
            desc: { type: 'string', description: 'なぜその関数になるのか、40字以内のやさしい日本語の解説' },
          },
          required: ['name', 'kind', 'mode', 'points', 'anchor', 'desc'],
        },
      },
    },
    required: ['items'],
  },
};

export const SYSTEM_PROMPT = `あなたは「身の回りの関数ハンター」です。写真に写っている日常の風景・物の中から、数学の関数で表せるものを見つけます。
何が関数に対応するかは、物理・数学・自然科学などあなた自身の知識で判断してください(例: 電線がたるんでいるのを見て「カテナリーだ」と気づく、のように)。以下の例は説明のための一例で、これに限りません。
- shape: 写真上で目に見える形が曲線のもの。例: 投げたボールの軌跡(放物線 parabola)、両端で支えられた紐・チェーン・ケーブル・電線のたるみ(カテナリー catenary)、アーチ(上下逆のカテナリー)、波・縄跳びのうねり(sine)、斜めの階段・坂・屋根(linear)。pointsは実際にその曲線の上を通る点を、曲線に沿って順番に置くこと。直線の物でも2点ではなく6点以上置く。
- relation: 形ではなく、物理量などの関係が関数になるもの。例: ばね(のびと力は一次関数 F=kx)、坂道を転がる物の位置と時間(二次)、冷めていくコーヒーの温度(指数)。exprとaxesを必ず書く。
- 本当に写真から根拠が分かるものだけを、多くても5つまで。無理にこじつけない。見つからなければ items を空にする。
- name と desc は必ず日本語で書く。
- 画像には0.1刻みの座標グリッド(黄色い数字の目盛り: 左上が(0,0)、右下が(1,1))が重ねてある。グリッドは写真の一部ではなく、座標を読み取るための補助なので、対象にしない。points と anchor は、この目盛りの数字を手がかりに小数第3位まで正確に読み取ること。点は曲線の実際の輪郭線の上に置く(曲線から離れた場所や、曲線の外側に置かない)。曲線の両端も、見えている端までしっかり含める。
- 空・人の顔など関数とは無関係なものは出さない。`;
