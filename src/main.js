import { classify, rarity, prettyHtml, drawGraph, drawLines, parse, fmtVal } from './math.js';
import { register, allEntries, remove } from './zukan.js';
import { analyze } from './ai.js';
import { ensureAuth } from './auth.js';
import { savedLines } from './fitgen.js';

const $ = (id) => document.getElementById(id);
const video = $('video'), still = $('still'), stage = $('stage');
const statusEl = $('status'), hintEl = $('hint');
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const valsText = (coefs) => (coefs || []).map(([n, v]) => `${n}=${fmtVal(v)}`).join('  ');
const formulaHtml = (e) => (e.formula ? prettyHtml(esc(e.formula)) : `${e.lhs}=${prettyHtml(e.general || e.expr || e.key)}`);
/** 図鑑のグラフ。汎用フィットの曲線(円・らせん等)は保存した曲線を、それ以外は y=f(x) を描く */
function drawEntry(canvas, e) {
  try {
    if (e.curve) drawLines(canvas, savedLines(e.curve), { color: e.color });
    else drawGraph(canvas, parse(e.expr || e.key), { color: e.color });
  } catch { /* 壊れたデータは無視 */ }
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const S = {
  tab: 'camera', camOk: false, stillMode: false,
  bubbles: new Map(), cooldown: new Map(), scanning: false, scanId: 0,
  frame: document.createElement('canvas'), fw: 0, fh: 0, fs: 1,
};

// ---------- ユーティリティ ----------
function setStatus(text, busy = false) {
  if (!statusEl) return; // ステータス表示は廃止
  statusEl.textContent = text;
  statusEl.classList.toggle('busy', busy);
}
function toast(html, ms = 2200) {
  const t = $('toast');
  t.innerHTML = html; t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), ms);
}
function confetti(x, y) {
  const fx = $('fx');
  for (let i = 0; i < 16; i++) {
    const e = document.createElement('span');
    e.className = 'conf';
    e.textContent = ['⭐', '✨', '💥', '🎉', '💖', '🔷'][i % 6];
    const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 90;
    e.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px;--r:${(Math.random() - 0.5) * 720}deg`;
    fx.appendChild(e);
    setTimeout(() => e.remove(), 950);
  }
}

// ---------- タブ ----------
function setTab(tab) {
  S.tab = tab;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $('view-camera').hidden = tab !== 'camera';
  $('view-zukan').hidden = tab !== 'zukan';
  if (tab === 'zukan') renderZukan();
}
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

// ---------- 図鑑 ----------
function updateBadge() {
  const n = allEntries().length;
  $('tab-badge').textContent = n;
  $('zukan-count').textContent = `${n} ひき`;
}
function renderZukan() {
  const list = allEntries().sort((a, b) => a.no - b.no);
  const grid = $('zukan-grid');
  grid.innerHTML = '';
  $('zukan-empty').hidden = list.length > 0;
  updateBadge();
  for (const e of list) {
    const b = document.createElement('button');
    b.className = 'entry';
    b.style.setProperty('--c', e.color);
    b.innerHTML = `<span class="no">No.${String(e.no).padStart(3, '0')}</span>
      <canvas></canvas>
      <div class="fx">${formulaHtml(e)}</div>
      ${e.coefs?.length ? `<div class="vals">${esc(valsText(e.coefs))}</div>` : ''}
      <span class="nm">${e.emoji} ${e.name}</span>
      <div class="stars">${stars(e.rarity)}</div>`;
    b.addEventListener('click', () => openDetail(e));
    grid.appendChild(b);
    drawEntry(b.querySelector('canvas'), e);
  }
}
function openDetail(e) {
  const body = $('detail-body');
  const d = new Date(e.firstAt);
  body.innerHTML = `<div class="detail" style="--c:${e.color}">
    <div style="font-size:12px;opacity:.6;font-weight:700">No.${String(e.no).padStart(3, '0')}</div>
    <div class="big">${formulaHtml(e)}</div>
    ${e.coefs?.length ? `<div class="vals big-vals">${esc(valsText(e.coefs))}</div>` : ''}
    <span class="nm">${e.emoji} ${e.name}</span>
    <canvas></canvas>
    ${e.desc || e.axes ? `<div class="descbox">${esc(e.desc)}${e.axes ? `<small>${esc(e.axes)}</small>` : ''}</div>` : ''}
    <dl>
      <dt>タイプ</dt><dd>${esc(e.formula || /関数|曲線/.test(e.type) ? e.type : e.type + '関数')}</dd>
      <dt>レア度</dt><dd class="stars" style="font-size:16px">${stars(e.rarity)}</dd>
      <dt>つかまえた</dt><dd>${e.count} 回</dd>
      <dt>はじめて</dt><dd>${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}</dd>
    </dl>
    ${e.snap ? `<div style="font-size:12px;opacity:.6;font-weight:700;text-align:left">であった場所</div><img src="${e.snap}" alt="" />` : ''}
    <button class="pill danger" id="detail-del">にがす</button>
  </div>`;
  $('detail').hidden = false;
  drawEntry(body.querySelector('canvas'), e);
  const del = $('detail-del');
  del.onclick = () => {
    if (del.dataset.armed) { remove(e.key); $('detail').hidden = true; renderZukan(); toast('バイバイ…👋'); }
    else { del.dataset.armed = 1; del.textContent = 'ほんとに にがす？(もう一回)'; }
  };
}
$('detail-close').addEventListener('click', () => ($('detail').hidden = true));
$('detail').addEventListener('click', (ev) => { if (ev.target === $('detail')) $('detail').hidden = true; });

// ---------- バブル(AR表示) ----------
/** 「であった場所」用: 写真全体(縦横比そのまま)に、見つけた曲線(折れ線の配列)を重ねた小さなJPEG */
function snapOf(canvas, paths, color) {
  try {
    const k = Math.min(1, 480 / Math.max(canvas.width, canvas.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(canvas.width * k)); c.height = Math.max(1, Math.round(canvas.height * k));
    const g = c.getContext('2d');
    g.drawImage(canvas, 0, 0, c.width, c.height);
    if (paths?.length) {
      g.lineCap = g.lineJoin = 'round';
      g.beginPath();
      for (const path of paths) path.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k)));
      g.strokeStyle = '#2b1b4d'; g.lineWidth = 7; g.stroke();
      g.strokeStyle = color; g.lineWidth = 3.5; g.stroke();
    }
    return c.toDataURL('image/jpeg', 0.7);
  } catch { return null; }
}

/** 吹き出しを画面内におさめる。しっぽ(▽)は元の位置を指したままにする */
function placeBubble(el, x, y) {
  const W = stage.clientWidth, H = stage.clientHeight, m = 8;
  const w = el.offsetWidth, h = el.offsetHeight;
  const cx = Math.min(Math.max(x, w / 2 + m), Math.max(w / 2 + m, W - w / 2 - m));
  const cy = Math.min(Math.max(y, h + 64), Math.max(h + 64, H - 90)); // 上はロゴ、下はボタンを避ける
  el.style.left = cx + 'px';
  el.style.top = cy + 'px';
  const lim = Math.max(0, w / 2 - 24);
  el.style.setProperty('--tail', Math.max(-lim, Math.min(lim, x - cx)) + 'px');
}

function makeBubble(det, x, y, opts = {}) {
  const meta = opts.meta ? { ...opts.meta } : { ...classify(det.ast), rarity: rarity(det.ast) };
  const el = document.createElement('button');
  el.className = 'bubble';
  el.style.setProperty('--tag', meta.color);
  el.innerHTML = `<span class="tag">${meta.emoji} ${opts.meta ? esc(meta.name) : meta.type}</span><span class="inner"><span class="fx">${meta.formula ? prettyHtml(esc(meta.formula)) : `${det.lhs}=${prettyHtml(meta.general || det.expr)}`}</span>${meta.coefs?.length ? `<span class="vals">${esc(valsText(meta.coefs))}</span>` : ''}</span>`;
  const b = { el, det, meta, last: performance.now(), snap: opts.snap || null, sticky: !!opts.sticky, pathEl: opts.pathEl || null };
  el.addEventListener('click', () => catchBubble(b));
  stage.appendChild(el);
  placeBubble(el, x, y);
  S.bubbles.set(det.key, b);
  hintEl.hidden = true;
  return b;
}
function dropBubble(b) {
  b.el.remove();
  b.pathEl?.remove();
  if (S.bubbles.get(b.det.key) === b) S.bubbles.delete(b.det.key);
}
function catchBubble(b) {
  if (b.catching) return;
  b.catching = true;
  const r = b.el.getBoundingClientRect();
  const t = $('tab-book').getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  b.el.style.setProperty('--dx', t.left + t.width / 2 - cx + 'px');
  b.el.style.setProperty('--dy', t.top + t.height / 2 - cy + 'px');
  b.el.classList.add('catching');
  b.pathEl?.classList.add('out');
  navigator.vibrate?.(30);
  confetti(cx, cy);
  S.cooldown.set(b.det.key, performance.now() + 4000);
  setTimeout(() => {
    dropBubble(b);
    const { entry, isNew } = register({
      key: b.det.key, lhs: b.det.lhs, type: b.meta.type, name: b.meta.name, emoji: b.meta.emoji,
      color: b.meta.color, rarity: b.meta.rarity, snap: b.snap,
      expr: b.det.expr, general: b.meta.general, coefs: b.meta.coefs, desc: b.meta.desc, axes: b.meta.axes, fit: b.meta.fit,
      formula: b.meta.formula, curve: b.meta.curve,
    });
    updateBadge();
    if (S.tab === 'zukan') renderZukan();
    $('tab-book').classList.remove('bump'); void $('tab-book').offsetWidth; $('tab-book').classList.add('bump');
    confetti(t.left + t.width / 2, t.top);
    toast(isNew
      ? `🎉 つかまえた！ NEW!<small>No.${String(entry.no).padStart(3, '0')} ${entry.emoji} ${entry.name}  ${stars(entry.rarity)}</small>`
      : `つかまえた！<small>${entry.emoji} ${entry.name} (${entry.count}回目)</small>`);
  }, 520);
}

// ---------- 座標変換 ----------
function srcSize() {
  return S.stillMode ? [still.naturalWidth, still.naturalHeight] : [video.videoWidth, video.videoHeight];
}
function toScreen(x, y) {
  const [sw, sh] = srcSize();
  const W = stage.clientWidth, H = stage.clientHeight;
  const k = Math.min(W / sw, H / sh); // 画像全体が入る(contain)
  const ox = (W - sw * k) / 2, oy = (H - sh * k) / 2;
  return [(x / S.fs) * k + ox, (y / S.fs) * k + oy];
}

// ---------- AIでさがす(風景の中の関数) ----------
const overlay = $('overlay');
const SVGNS = 'http://www.w3.org/2000/svg';

function setStill(on) {
  S.stillMode = on;
  still.hidden = !on; video.hidden = on;
  $('btn-live').hidden = !on; $('btn-scan').hidden = on;
  if (!on) { clearBubbles(); S.scanId++; $('scanning').hidden = true; S.scanning = false; setStatus('AIでさがそう！'); }
}
function loadImage(url) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
}
/** 折れ線の配列(画像ピクセル座標)をSVGで重ねる */
function curveEl(paths, color) {
  const d = paths.map((path) => path.map(([x, y]) => toScreen(x, y))
    .map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('')).join('');
  const g = document.createElementNS(SVGNS, 'g');
  g.setAttribute('class', 'curve');
  for (const cls of ['o', 'c']) {
    const p = document.createElementNS(SVGNS, 'path');
    p.setAttribute('d', d); p.setAttribute('pathLength', '1'); p.setAttribute('class', cls);
    if (cls === 'c') p.setAttribute('stroke', color);
    g.appendChild(p);
  }
  overlay.appendChild(g);
  return g;
}

/** 0.1刻みの座標グリッド(目盛りの数字つき)を重ねたJPEGを返す。元のcanvasは変更しない */
function gridImage(src) {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  const W = c.width, H = c.height;
  g.font = `bold ${Math.max(11, Math.round(Math.min(W, H) / 48))}px sans-serif`;
  g.textBaseline = 'middle'; g.textAlign = 'center';
  const label = (t, x, y) => {
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText(t, x, y);
    g.fillStyle = '#ffee55'; g.fillText(t, x, y);
  };
  for (let i = 1; i < 10; i++) {
    const t = (i / 10).toFixed(1), x = (W * i) / 10, y = (H * i) / 10;
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.moveTo(x + 1, 0); g.lineTo(x + 1, H); g.moveTo(0, y + 1); g.lineTo(W, y + 1); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    for (const yy of [H * 0.03, H * 0.5, H * 0.97]) label(t, x, yy); // x目盛り(上・中・下)
    for (const xx of [W * 0.025, W * 0.5, W * 0.975]) label(t, xx, y); // y目盛り(左・中・右)
  }
  return c.toDataURL('image/jpeg', 0.85);
}

/** src: 'video' か 画像URL */
async function aiScan(src) {
  if (S.scanning) return;
  let el, sw, sh;
  if (src === 'video') {
    if (!S.camOk || video.readyState < 2) { toast('カメラが動いてないよ<small>🖼️で写真を選んでもOK</small>'); return; }
    el = video; sw = video.videoWidth; sh = video.videoHeight;
  } else {
    try { el = await loadImage(src); } catch { toast('画像を読めなかったよ'); return; }
    sw = el.naturalWidth; sh = el.naturalHeight;
  }
  S.scanning = true;
  const id = ++S.scanId;
  // 撮影(最大1024px)して画面を固定する
  const k = Math.min(1, 1024 / Math.max(sw, sh));
  const cv = document.createElement('canvas');
  cv.width = Math.round(sw * k); cv.height = Math.round(sh * k);
  cv.getContext('2d').drawImage(el, 0, 0, cv.width, cv.height);
  const shownUrl = cv.toDataURL('image/jpeg', 0.8);
  const dataUrl = gridImage(cv); // AIには座標グリッド入りの画像を渡す(座標を正確に読み取らせるため)
  clearBubbles();
  still.src = shownUrl;
  await still.decode().catch(() => {});
  S.fs = 1;
  setStill(true);
  hintEl.hidden = true;
  $('scanning').hidden = false;
  setStatus('AIがさがしてる…', true);
  try {
    const items = await analyze(dataUrl, cv.width, cv.height);
    if (id !== S.scanId) return; // ライブにもどった等
    if (!items.length) {
      setStatus('みつからなかった…');
      toast('関数がみつからなかったよ<small>カーブや線がはっきり写る角度で試してね</small>', 3500);
      return;
    }
    for (const it of items) {
      const [x, y] = toScreen(it.anchor[0], it.anchor[1]);
      const pathEl = it.paths?.length ? curveEl(it.paths, it.meta.color) : null;
      makeBubble(it.det, x, y - 6, { meta: it.meta, pathEl, sticky: true, snap: snapOf(cv, it.paths, it.meta.color) });
    }
    setStatus(`${items.length} こ みつけた！`);
    toast(`🔍 ${items.length}この関数を はっけん！<small>タップでつかまえよう</small>`, 2500);
  } catch (e) {
    console.warn(e);
    if (id !== S.scanId) return;
    setStatus('エラー');
    toast(`AIがうまく動かなかったよ<small>${esc(e.message)}</small>`, 4000);
  } finally {
    if (id === S.scanId) { S.scanning = false; $('scanning').hidden = true; }
  }
}
$('btn-scan').addEventListener('click', () => aiScan('video'));
$('file').addEventListener('change', (ev) => {
  const f = ev.target.files?.[0];
  ev.target.value = '';
  if (f) aiScan(URL.createObjectURL(f));
});
$('btn-live').addEventListener('click', () => setStill(false));
function clearBubbles() {
  for (const b of [...S.bubbles.values()]) dropBubble(b);
  overlay.innerHTML = '';
}
window.__fc = { aiScan }; // デバッグ/テスト用

// ---------- カメラ ----------
async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus(window.isSecureContext ? 'カメラ非対応' : 'HTTPS必要');
    toast('カメラが使えないよ<small>HTTPSで開くとカメラが使えます。🖼️で写真から探すこともできるよ</small>', 4000);
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
    });
    video.srcObject = stream;
    await video.play();
    S.camOk = true;
  } catch (e) {
    console.warn('camera', e);
    setStatus('カメラNG');
    toast('カメラが使えなかったよ<small>ブラウザのカメラ許可を確認してね。🖼️で写真から探すこともできるよ</small>', 4000);
  }
}

// ---------- 起動 ----------
updateBadge();
// 合言葉の確認がすんでからカメラを起動する
ensureAuth()
  .then(startCamera)
  .then(() => { if (S.camOk) setStatus('AIでさがそう！'); });
