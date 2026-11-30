// shape: 写真上で目に見える形が曲線のもの
// system には判断基準だけを書き、各項目の書き方は出力形式(tool)の説明に書く。同じことを2か所に書かない。
//
// 注意: クライアント(src/main.js の gridImage)が、AIに渡す画像へ0.1刻みの座標グリッドを重ねている。
//       グリッドの説明は、その描き方と対応している。
import { reportTool, USER_PROMPT } from './common.js';

const FORMS = ['explicit', 'implicit', 'parametric'];

const tool = reportTool('写真から見つけた曲線を報告する', 5, {
  type: { type: 'string', description: '曲線の名前(日本語)。例: カテナリー / 放物線(二次関数) / 円 / 正弦波 / カーディオイド / アルキメデスらせん' },
  emoji: { type: 'string', description: 'その曲線のイメージに合う絵文字1つ' },
  form: { type: 'string', enum: FORMS, description: '式の形。explicit: y=f(x)(横に1本つながる曲線) / implicit: F(x,y)=0(円・楕円など) / parametric: x=f(t), y=g(t)(らせんなど)' },
  expr: { type: 'string', description: 'explicit/implicitのとき必須。explicitなら y= の右辺、implicitなら F(x,y)=0 の左辺(「左辺=右辺」でも可)' },
  x_expr: { type: 'string', description: 'parametricのとき必須。x=f(t) の右辺' },
  y_expr: { type: 'string', description: 'parametricのとき必須。y=g(t) の右辺' },
  t_range: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: 'parametricのとき、tの範囲[開始,終了]。例: [0, 6.283]' },
  params: { type: 'object', additionalProperties: { type: 'number' }, description: '各パラメータのおおよその値(式の座標系で)。周期(sin の b など)はなるべく正しく。例: {"a": -0.8, "r": 1}' },
  points: {
    type: 'array',
    description: '曲線の上をなぞる点を、端から端まで順番に8〜20個(閉じた形は一周)。[x,y]は0〜1の画像座標(左上が原点、yは下向き)で、グリッドを手がかりに小数第3位まで読む',
    items: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
  },
}, ['type', 'form', 'points']);

// 言い回しに敏感なので、変えたら電線・木・ツリー・すべり台の写真で結果を確かめること。
// - 「空は出さない」を入れると、空を背景にした電線を出さなくなる
// - 指示文(user)を「形が曲線になっているもの」にすると、たるみの浅い電線を曲線と見なさなくなる
const system = `写真に見える曲線のうち、その形を作る力や仕組みを一言で言え、それが式の形を決めているものを見つける。
例:
- 重力でたるむ電線・紐→カテナリー
- 噴水やホースの水の軌跡→放物線
- 雨粒で光が屈折してできる虹→円の弧
- カップの丸い内壁で反射した光が底に作る模様→カーディオイド
- 山を越えた風の波でできる、等間隔に並ぶ波状雲→正弦波(ふつうの雲は乱流で形がランダムなので出さない)
- 一定の太さで巻いたホース→アルキメデスらせん

出さないもの:
- 人が形を決めて作った物の曲線(すべり台・建物・家具・ツリー・ハートなど)。人工物でも、電線や紐のように重力などで自然にできた形は出す
- 成長で形が決まる植物の形(枝・幹・葉など)
- 直線、ただの模様や揺らぎ

式: 形に合う式をパラメータ付きで書く。値はアプリが points に合わせる。
- 座標系: points の重心が原点、y上向き、広がり約±1。位置・大きさ・縦横比のパラメータを入れる
- 例: a*x^2+b*x+c / a*cosh((x-h)/w)+k / a*sin(b*x+c)+d / (x-a)^2+(y-b)^2=r^2 / x=a*t*cos(t+c)+h, y=a*t*sin(t+c)+k
- 記法: + - * / ^ ( ) sin cos tan sinh cosh tanh exp ln sqrt abs pi。パラメータは1文字(e,i,x,y,t以外)、6個まで

画像の黄色い0.1刻みのグリッドは座標読み取り用(対象外)。`;

export default {
  maxTokens: 4000, // 式・点列が長くなるので多め
  system,
  user: USER_PROMPT,
  tool,
};
