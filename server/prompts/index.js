// AIに渡すプロンプト・出力形式を、用途ごとにまとめる。
// shape(見える形)と relation(量の関係)は別々のリクエストで探す。調整は各ファイルで行う。
// 呼び出し処理は ../ai-provider.js。
import shape from './shape.js';
import relation from './relation.js';

export { TOOL_NAME } from './common.js';

/** 用途ごとの設定 { maxTokens, system, user, tool }。キーが items の mode になる */
export const TASKS = { shape, relation };
