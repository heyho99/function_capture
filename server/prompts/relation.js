// relation: 形ではなく、写真から読み取れる量どうしの関係が関数になるもの
// system には判断基準だけを書き、各項目の書き方は出力形式(tool)の説明に書く。同じことを2か所に書かない。
import { reportTool, USER_PROMPT } from './common.js';

const tool = reportTool('写真から見つけた、量どうしの関係を報告する', 3, {
  type: { type: 'string', description: '関数の名前(日本語)。例: 一次関数 / 二次関数 / 指数関数' },
  emoji: { type: 'string', description: 'その物のイメージに合う絵文字1つ' },
  expr: { type: 'string', description: '数値だけを使った x の式。例: 2*x。記法: + - * / ^ ( ) sin cos tan exp ln sqrt abs pi(** は使わない)' },
  axes: { type: 'string', description: 'xとyが何を表すか。例: x=経過時間(分), y=温度(℃)' },
}, ['type', 'expr', 'axes']);

const system = `写真に写っている物や起きている現象から、量どうしの関係が関数になるものを見つける。
条件: 写真の中で起きている現象に、名前を言える物理・自然の法則が働いていること。
例: 伸びているばね→のびと力(フックの法則、一次) / 湯気の立つ飲み物→経過時間と温度(ニュートンの冷却、指数)

出さないもの:
- 写っていない物や、起きていない現象
- どんな物にも言える一般論(落下距離は時間の2乗など)
- 形や並び方から決まるだけの関係(円の面積、斜面の距離と高さ、階段の段数と高さなど)
- 写真からは見えない知識(光合成、木の高さと幹の太さなど)

ふつうの風景写真では見つからないことが多い。無理に出さない。
画像の黄色い0.1刻みのグリッドは座標読み取り用(対象外)。`;

export default {
  maxTokens: 1500,
  system,
  user: USER_PROMPT,
  tool,
};
