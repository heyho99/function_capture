import { createWorker } from 'tesseract.js';
import { extractFunction, classify, rarity, prettyHtml, drawGraph, parse, SAMPLE_FUNCTIONS } from './math.js';
import { register, allEntries, remove } from './zukan.js';

const $ = (id) => document.getElementById(id);
const video = $('video'), still = $('still'), stage = $('stage');
const statusEl = $('status'), hintEl = $('hint');
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const S = {
  tab: 'camera', camOk: false, demo: false, stillMode: false,
  worker: null, ocrReady: false, busy: false,
  bubbles: new Map(), cooldown: new Map(),
  frame: document.createElement('canvas'), fw: 0, fh: 0, fs: 1,
};

// ---------- ユーティリティ ----------
function setStatus(text, busy = false) {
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
      <div class="fx">${e.lhs}=${prettyHtml(e.key)}</div>
      <span class="nm">${e.emoji} ${e.name}</span>
      <div class="stars">${stars(e.rarity)}</div>`;
    b.addEventListener('click', () => openDetail(e));
    grid.appendChild(b);
    try { drawGraph(b.querySelector('canvas'), parse(e.key), { color: e.color }); } catch { /* 壊れたデータは無視 */ }
  }
}
function openDetail(e) {
  const body = $('detail-body');
  const d = new Date(e.firstAt);
  body.innerHTML = `<div class="detail" style="--c:${e.color}">
    <div style="font-size:12px;opacity:.6;font-weight:700">No.${String(e.no).padStart(3, '0')}</div>
    <div class="big">${e.lhs}=${prettyHtml(e.key)}</div>
    <span class="nm">${e.emoji} ${e.name}</span>
    <canvas></canvas>
    <dl>
      <dt>タイプ</dt><dd>${e.type}関数</dd>
      <dt>レア度</dt><dd class="stars" style="font-size:16px">${stars(e.rarity)}</dd>
      <dt>つかまえた</dt><dd>${e.count} 回</dd>
      <dt>はじめて</dt><dd>${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}</dd>
    </dl>
    ${e.snap ? `<div style="font-size:12px;opacity:.6;font-weight:700;text-align:left">であった場所</div><img src="${e.snap}" alt="" />` : ''}
    <button class="pill danger" id="detail-del">にがす</button>
  </div>`;
  $('detail').hidden = false;
  try { drawGraph(body.querySelector('canvas'), parse(e.key), { color: e.color }); } catch { /* noop */ }
  const del = $('detail-del');
  del.onclick = () => {
    if (del.dataset.armed) { remove(e.key); $('detail').hidden = true; renderZukan(); toast('バイバイ…👋'); }
    else { del.dataset.armed = 1; del.textContent = 'ほんとに にがす？(もう一回)'; }
  };
}
$('detail-close').addEventListener('click', () => ($('detail').hidden = true));
$('detail').addEventListener('click', (ev) => { if (ev.target === $('detail')) $('detail').hidden = true; });

// ---------- バブル(AR表示) ----------
function snapOf(bbox) {
  if (!bbox || !S.fw) return null;
  try {
    const pad = 24;
    const x = Math.max(0, bbox.x0 - pad), y = Math.max(0, bbox.y0 - pad);
    const w = Math.min(S.fw - x, bbox.x1 - bbox.x0 + pad * 2), h = Math.min(S.fh - y, bbox.y1 - bbox.y0 + pad * 2);
    const c = document.createElement('canvas');
    const k = Math.min(1, 220 / w);
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(S.frame, x, y, w, h, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.6);
  } catch { return null; }
}

function makeBubble(det, x, y, opts = {}) {
  const meta = { ...classify(det.ast), rarity: rarity(det.ast) };
  const el = document.createElement('button');
  el.className = 'bubble';
  el.style.setProperty('--tag', meta.color);
  el.innerHTML = `<span class="tag">${meta.emoji} ${meta.type}</span><span class="inner"><span class="fx">${det.lhs}=${prettyHtml(det.expr)}</span></span>`;
  el.style.left = x + 'px'; el.style.top = y + 'px';
  const b = { el, det, meta, last: performance.now(), snap: opts.snap || null, demo: !!opts.demo };
  el.addEventListener('click', () => catchBubble(b));
  if (opts.demo) {
    el.classList.add('drift');
    el.style.setProperty('--mx', (Math.random() - 0.5) * 120 + 'px');
    el.style.setProperty('--my', (Math.random() - 0.5) * 80 + 'px');
    el.style.setProperty('--dur', 9 + Math.random() * 4 + 's');
    el.addEventListener('animationend', (ev) => { if (ev.target === el) dropBubble(b); });
  }
  stage.appendChild(el);
  S.bubbles.set(det.key, b);
  hintEl.hidden = true;
  return b;
}
function dropBubble(b) {
  b.el.remove();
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
  navigator.vibrate?.(30);
  confetti(cx, cy);
  S.cooldown.set(b.det.key, performance.now() + 4000);
  setTimeout(() => {
    dropBubble(b);
    const { entry, isNew } = register({
      key: b.det.key, lhs: b.det.lhs, type: b.meta.type, name: b.meta.name, emoji: b.meta.emoji,
      color: b.meta.color, rarity: b.meta.rarity, snap: b.snap,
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
  const k = Math.max(W / sw, H / sh);
  const ox = (W - sw * k) / 2, oy = (H - sh * k) / 2;
  return [(x / S.fs) * k + ox, (y / S.fs) * k + oy];
}

// ---------- OCR ----------
async function initOcr() {
  try {
    setStatus('OCRじゅんびちゅう…', true);
    S.worker = await createWorker('eng', 1, {});
    await S.worker.setParameters({
      tessedit_pageseg_mode: '11',
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789()[]+-*/^=.| ',
    });
    S.ocrReady = true;
    setStatus('さがしてる…');
  } catch (e) {
    console.warn('OCR init failed', e);
    setStatus('OCR使えない(ネット必要)');
    setDemo(true);
  }
}
function linesOf(data) {
  if (data.lines?.length) return data.lines;
  const out = [];
  for (const bl of data.blocks || []) for (const p of bl.paragraphs || []) for (const l of p.lines || []) out.push(l);
  return out;
}
function grabFrame(source, sw, sh) {
  const s = Math.min(1, 900 / sw);
  S.fs = s; S.fw = Math.round(sw * s); S.fh = Math.round(sh * s);
  S.frame.width = S.fw; S.frame.height = S.fh;
  const g = S.frame.getContext('2d');
  g.filter = 'grayscale(1) contrast(1.4)';
  g.drawImage(source, 0, 0, S.fw, S.fh);
}
async function scanOnce() {
  const [sw, sh] = srcSize();
  if (!sw || !S.ocrReady) return 0;
  grabFrame(S.stillMode ? still : video, sw, sh);
  const { data } = await S.worker.recognize(S.frame, {}, { blocks: true });
  const now = performance.now();
  let found = 0;
  for (const line of linesOf(data)) {
    if ((line.confidence ?? 100) < 25 || !line.bbox) continue;
    const det = extractFunction(line.text);
    if (!det) continue;
    found++;
    if ((S.cooldown.get(det.key) || 0) > now) continue;
    const [x, y] = toScreen((line.bbox.x0 + line.bbox.x1) / 2, line.bbox.y0);
    const ex = S.bubbles.get(det.key);
    if (ex && !ex.catching) {
      ex.el.style.left = x + 'px'; ex.el.style.top = y + 'px'; ex.last = now;
    } else if (!ex) makeBubble(det, x, y, { snap: snapOf(line.bbox) });
  }
  return found;
}
async function ocrLoop() {
  for (;;) {
    const active = S.tab === 'camera' && S.ocrReady && S.camOk && !S.stillMode && video.readyState >= 2;
    if (!active) { await sleep(300); continue; }
    try {
      setStatus('さがしてる…', true);
      const n = await scanOnce();
      setStatus(n ? `関数 ${n} こ はっけん！` : 'さがしてる…');
    } catch (e) { console.warn(e); setStatus('エラー'); await sleep(1000); }
    // 見失ったバブルを消す
    const now = performance.now();
    for (const b of [...S.bubbles.values()]) {
      if (!b.demo && !b.catching && now - b.last > 2600) {
        b.el.classList.add('fade');
        setTimeout(() => dropBubble(b), 300);
      }
    }
    await sleep(250);
  }
}

// ---------- 静止画から探す ----------
$('file').addEventListener('change', async (ev) => {
  const f = ev.target.files?.[0];
  ev.target.value = '';
  if (!f) return;
  if (!S.ocrReady) { toast('OCRのじゅんびちゅう…ちょっと待ってね'); return; }
  clearBubbles();
  S.stillMode = true;
  still.src = URL.createObjectURL(f);
  await still.decode().catch(() => {});
  still.hidden = false; video.hidden = true; $('btn-live').hidden = false;
  setStatus('しゃしんを しらべてる…', true);
  try {
    const n = await scanOnce();
    setStatus(n ? `関数 ${n} こ はっけん！` : 'みつからなかった…');
    if (!n) toast('関数が見つからなかったよ<small>もっと大きく・はっきり撮ってみてね</small>');
  } catch (e) { console.warn(e); setStatus('エラー'); }
});
$('btn-live').addEventListener('click', () => {
  S.stillMode = false; still.hidden = true; video.hidden = false; $('btn-live').hidden = true;
  clearBubbles();
});
function clearBubbles() { for (const b of [...S.bubbles.values()]) dropBubble(b); }

// ---------- デモ / 手入力 ----------
function spawnRandom() {
  if ([...S.bubbles.values()].filter((b) => b.demo).length >= 4) return;
  const pool = SAMPLE_FUNCTIONS.filter((f) => !S.bubbles.has(extractFunction(f)?.key));
  const det = extractFunction(pool[Math.floor(Math.random() * pool.length)] || 'x^2');
  if (!det || (S.cooldown.get(det.key) || 0) > performance.now()) return;
  const W = stage.clientWidth, H = stage.clientHeight;
  makeBubble(det, W * (0.25 + Math.random() * 0.5), H * (0.3 + Math.random() * 0.4), { demo: true });
}
function setDemo(on) {
  S.demo = on;
  $('btn-demo').classList.toggle('on', on);
  clearInterval(setDemo.t);
  if (on) { spawnRandom(); setDemo.t = setInterval(spawnRandom, 2200); }
  else for (const b of [...S.bubbles.values()]) if (b.demo) dropBubble(b);
}
$('btn-demo').addEventListener('click', () => { setDemo(!S.demo); toast(S.demo ? '🎈 デモモード ON' : 'デモモード OFF', 1200); });

$('btn-write').addEventListener('click', () => { $('write').hidden = false; $('write-err').textContent = ''; $('write-input').focus(); });
$('write-cancel').addEventListener('click', () => ($('write').hidden = true));
$('write').querySelector('form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const det = extractFunction($('write-input').value);
  if (!det) { $('write-err').textContent = 'この関数は読めなかったよ… x を使った式で書いてね'; return; }
  $('write').hidden = true; $('write-input').value = '';
  if (S.bubbles.has(det.key)) { toast('もう出てるよ！'); return; }
  makeBubble(det, stage.clientWidth / 2, stage.clientHeight * 0.45, { demo: true });
});

// ---------- カメラ ----------
async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus(window.isSecureContext ? 'カメラ非対応' : 'HTTPS必要');
    toast('カメラが使えないのでデモモードで遊べるよ<small>(HTTPSで開くとカメラが使えます)</small>', 4000);
    setDemo(true);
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
    toast('カメラが使えなかったよ<small>許可を確認してね。デモモードで遊べます</small>', 4000);
    setDemo(true);
  }
}

// ---------- 起動 ----------
updateBadge();
startCamera().then(() => initOcr());
ocrLoop();
