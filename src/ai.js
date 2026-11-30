// AI(Claude)の返答を、アプリで使える「関数アイテム」に変換する
import { parse, compile, classify, rarity, extractFunction, generalize } from './math.js';
import { fitCurve, sampleCurve } from './fit.js';

const KIND = {
  linear: { type: '一次関数', emoji: '📏', color: '#7a5cff', rarity: 1 },
  parabola: { type: '二次関数(放物線)', emoji: '🪃', color: '#ff4d8d', rarity: 2 },
  catenary: { type: 'カテナリー曲線', emoji: '🪢', color: '#35c98a', rarity: 5 },
  sine: { type: '三角関数(サイン波)', emoji: '🌊', color: '#3ec6ff', rarity: 3 },
  exponential: { type: '指数関数', emoji: '🚀', color: '#ff7a3d', rarity: 3 },
};

export async function analyzeOnce(dataUrl) {
  const res = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: dataUrl }),
  });
  let json = {};
  try { json = await res.json(); } catch { /* noop */ }
  if (!res.ok) throw new Error(json.error || `サーバーエラー (${res.status})`);
  return json.items || [];
}

/** 結果が空 or 使えない点だったら、1回だけやり直す */
export async function analyze(dataUrl, fw, fh) {
  let built = [];
  for (let i = 0; i < 2 && !built.length; i++) {
    const raw = await analyzeOnce(dataUrl);
    built = buildItems(raw, fw, fh);
    if (!raw.length) break; // 本当に何もなかった
  }
  return built;
}

const isPt = (p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && Number.isFinite(v));
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * @param items AIの返答
 * @param fw,fh  AIに見せた画像のピクセルサイズ
 * @returns {det, meta, anchor:[px,py], path:[[px,py]]|null, bbox, r2}[]
 */
export function buildItems(items, fw, fh) {
  const out = [];
  for (const it of items || []) {
    try {
      const name = String(it.name || '').slice(0, 24) || 'なぞの関数';
      const desc = String(it.desc || '').slice(0, 80);
      let det, meta, path = null, r2 = null, pts = [];

      if (it.mode === 'shape') {
        pts = (it.points || []).filter(isPt).map(([x, y]) => [clamp01(x) * fw, clamp01(y) * fh]);
        const fit = fitCurve(pts, it.kind);
        if (!fit || fit.r2 < 0.6) continue;
        const ast = parse(fit.expr);
        const k = KIND[fit.kind];
        det = { key: `${fit.kind}:${name}`, lhs: 'y', expr: fit.expr, ast };
        meta = { ...k, name, desc, rarity: k.rarity, fit: true };
        path = sampleCurve(compile(ast), fit.tf, fit.xr);
        r2 = fit.r2;
      } else {
        const d = extractFunction(String(it.expr || ''));
        if (!d) continue;
        const c = classify(d.ast);
        det = { key: `rel:${name}`, lhs: 'y', expr: d.expr, ast: d.ast };
        meta = { type: `${c.type}関数`, emoji: c.emoji, color: c.color, rarity: rarity(d.ast), name, desc, axes: String(it.axes || '').slice(0, 80) };
      }

      let anchor = isPt(it.anchor) ? [clamp01(it.anchor[0]) * fw, clamp01(it.anchor[1]) * fh] : null;
      if (!anchor && pts.length) anchor = pts.reduce((a, p) => (p[1] < a[1] ? p : a), pts[0]);
      if (!anchor) anchor = [fw / 2, fh / 2];
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const bbox = pts.length
        ? { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
        : { x0: anchor[0] - fw * 0.15, y0: anchor[1] - fh * 0.15, x1: anchor[0] + fw * 0.15, y1: anchor[1] + fh * 0.15 };
      // 一般式(係数をa,b,c…に)と、あてはめた値
      const g = generalize(det.ast);
      meta.general = g.text;
      meta.coefs = g.coefs;
      out.push({ det, meta, anchor, path, bbox, r2 });
    } catch (e) {
      console.warn('skip item', it, e);
    }
  }
  return out;
}
