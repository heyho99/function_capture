// 図鑑データ(localStorage)
const KEY = 'fc_zukan_v1';

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
function save(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* 容量超過などは無視 */ }
}

export function allEntries() {
  return load();
}

/** 登録。戻り値 { entry, isNew } */
export function register(info) {
  const list = load();
  let entry = list.find((e) => e.key === info.key);
  const isNew = !entry;
  if (isNew) {
    entry = {
      key: info.key, lhs: info.lhs, expr: info.expr || info.key, general: info.general || '', coefs: info.coefs || null, desc: info.desc || '', axes: info.axes || '', fit: !!info.fit,
      formula: info.formula || '', curve: info.curve || null, no: list.reduce((m, e) => Math.max(m, e.no), 0) + 1,
      type: info.type, name: info.name, emoji: info.emoji, color: info.color,
      rarity: info.rarity, firstAt: Date.now(), count: 0, snap: info.snap || null,
    };
    list.push(entry);
  } else if (info.snap) entry.snap = info.snap; // 撮り直したら、であった場所の写真を新しいものに更新
  entry.count++;
  entry.lastAt = Date.now();
  save(list);
  return { entry, isNew };
}

export function remove(key) {
  save(load().filter((e) => e.key !== key));
}
