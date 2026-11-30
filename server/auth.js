// 合言葉(APP_KEY)のチェック。APP_KEY 未設定なら誰でも通す
import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (s) => createHash('sha256').update(String(s)).digest();

/** ヘッダーの合言葉が正しいか(長さや一致位置で推測されないよう、ハッシュ同士を定数時間で比べる) */
export function checkKey(env, given) {
  if (!env.APP_KEY) return true;
  return timingSafeEqual(digest(env.APP_KEY), digest(given || ''));
}

export const AUTH_ERROR = '合言葉が違います';
