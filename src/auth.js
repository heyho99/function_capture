// 合言葉の入力画面。正しい合言葉を入れた人だけがアプリを使える
// 合言葉は localStorage に保存し、次回からは入力を省く
const KEY_STORE = 'fc-app-key';

const load = () => { try { return localStorage.getItem(KEY_STORE) || ''; } catch { return ''; } };
const store = (k) => { try { k ? localStorage.setItem(KEY_STORE, k) : localStorage.removeItem(KEY_STORE); } catch { /* noop */ } };

export const appKey = load;

/** ?key=... で開いたら保存し、URLからは消す(スクショ等での漏れ防止) */
function takeUrlKey() {
  try {
    const url = new URL(location.href);
    const k = url.searchParams.get('key');
    if (!k) return;
    store(k);
    url.searchParams.delete('key');
    history.replaceState(null, '', url);
  } catch { /* noop */ }
}

/** サーバーに合言葉を確認する。true: OK / false: 違う / null: 通信エラー */
async function verify(key) {
  try {
    const res = await fetch('/api/auth', { method: 'POST', headers: { 'X-App-Key': key } });
    if (res.status === 401) return false;
    return res.ok ? true : null;
  } catch {
    return null;
  }
}

function showGate() {
  const gate = document.getElementById('gate');
  const form = document.getElementById('gate-form');
  const input = document.getElementById('gate-key');
  const err = document.getElementById('gate-err');
  const btn = form.querySelector('button');
  gate.hidden = false;
  setTimeout(() => input.focus(), 50);
  return new Promise((resolve) => {
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      const key = input.value.trim();
      if (!key) return;
      btn.disabled = true;
      err.textContent = 'かくにん中…';
      const ok = await verify(key);
      btn.disabled = false;
      if (ok) {
        store(key);
        gate.hidden = true;
        err.textContent = '';
        input.value = '';
        resolve();
      } else {
        err.textContent = ok === false ? '合言葉がちがうよ' : '通信できなかったよ。もう一度ためしてね';
        input.select();
      }
    };
  });
}

/** 認証済みになるまで待つ(合言葉不要の設定なら即通過) */
export async function ensureAuth() {
  takeUrlKey();
  const ok = await verify(load());
  if (ok) return;
  if (ok === false) store('');
  await showGate();
}

/** API から 401 が返ったとき: 保存した合言葉を消して入力画面を出す */
export function lock() {
  store('');
  return showGate();
}
