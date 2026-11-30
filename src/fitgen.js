// AIが書いた「パラメータ付きの式」を、曲線上の点列に合わせる汎用フィット
// 式の形は3つだけ:
//   explicit   y = f(x)            例: a*x^2+b*x+c
//   implicit   F(x, y) = 0         例: (x-a)^2+(y-b)^2-r^2
//   parametric x = f(t), y = g(t)  例: a*t*cos(t)+h , a*t*sin(t)+k
// パラメータ(a, b, r…)は Nelder-Mead で数値的に決める。形の種類ごとのコードは持たない。
import { parse, compileWith, varsOf, normalize } from './math.js';

export const FORMS = ['explicit', 'implicit', 'parametric'];
const MAX_PARAMS = 8;
const RESERVED = new Set(['x', 'y', 't']);

// ---------- 式の準備 ----------
/** "y=…" や "…=…" のような書き方を、それぞれの形の式に直す */
function cleanSide(s, lhsRe) {
  s = normalize(s);
  const m = s.split('=');
  if (m.length === 2) {
    if (lhsRe && lhsRe.test(m[0])) return m[1];
    return `(${m[0]})-(${m[1]})`; // L=R → L-R(=0)
  }
  if (m.length > 2) throw new Error('eq');
  return s;
}

/**
 * AIの指定から、計算できる曲線を作る
 * spec: { form, expr, x_expr, y_expr, t_range, params }
 * 戻り値: { form, src:{expr}|{x,y}, names, tRange, init, F|(X,Y) }
 */
export function makeCurve(spec) {
  const form = spec.form;
  if (!FORMS.includes(form)) throw new Error('form');
  const vars = new Set();
  const c = { form, init: spec.params || {} };
  if (form === 'parametric') {
    const xs = cleanSide(String(spec.x_expr || ''), /^x$/), ys = cleanSide(String(spec.y_expr || ''), /^y$/);
    const xa = parse(xs, { vars: true }), ya = parse(ys, { vars: true });
    if (JSON.stringify([xa, ya]).includes('"k":"x"')) throw new Error('x in parametric');
    varsOf(xa, vars); varsOf(ya, vars);
    if (vars.has('y')) throw new Error('y in parametric');
    c.src = { x: xs, y: ys };
    c.asts = [xa, ya];
    const tr = Array.isArray(spec.t_range) ? spec.t_range.map(Number) : [];
    c.tRange = tr.length === 2 && tr.every(Number.isFinite) && tr[1] > tr[0] ? tr : [0, 2 * Math.PI];
  } else {
    const raw = normalize(String(spec.expr || ''));
    const s = cleanSide(raw, form === 'explicit' ? /^(y|f\(x\))$/ : null);
    const ast = parse(s, { vars: true });
    varsOf(ast, vars);
    if (vars.has('t') || (form === 'explicit' && vars.has('y'))) throw new Error('var');
    c.src = { expr: s };
    c.asts = [ast];
    // 表示は AI の書いた形のまま (L=R ならそのまま、なければ =0 を付ける)
    if (form === 'implicit') c.display = raw.includes('=') ? raw : `${raw}=0`;
  }
  c.names = [...vars].filter((v) => !RESERVED.has(v)).sort();
  if (c.names.length > MAX_PARAMS) throw new Error('too many params');
  return compileCurve(c);
}

function compileCurve(c) {
  const P = c.names;
  if (c.form === 'explicit') {
    const f = compileWith(c.asts[0], ['x', ...P]);
    c.f = (x, p) => f([x, ...p]);
    c.F = (x, y, p) => y - c.f(x, p);
  } else if (c.form === 'implicit') {
    const F = compileWith(c.asts[0], ['x', 'y', ...P]);
    c.F = (x, y, p) => F([x, y, ...p]);
  } else {
    const X = compileWith(c.asts[0], ['t', ...P]), Y = compileWith(c.asts[1], ['t', ...P]);
    const buf = new Array(P.length + 1); // 毎回配列を作らない(最適化で何万回も呼ぶため)
    c.XY = (t, p) => {
      buf[0] = t;
      for (let i = 0; i < p.length; i++) buf[i + 1] = p[i];
      return [X(buf), Y(buf)];
    };
  }
  return c;
}

/** 図鑑に保存した曲線データ(JSON)から、計算できる曲線に戻す */
export function reviveCurve(saved) {
  const spec = saved.form === 'parametric'
    ? { form: saved.form, x_expr: saved.src.x, y_expr: saved.src.y, t_range: saved.tRange }
    : { form: saved.form, expr: saved.src.expr };
  return makeCurve(spec);
}

// ---------- 点と曲線の距離 ----------
/** F(x,y)=0 への近似距離(Sampson距離: F / |∇F|) */
function implicitDist(F, x, y, p) {
  const h = 1e-4;
  const v = F(x, y, p);
  const gx = (F(x + h, y, p) - F(x - h, y, p)) / (2 * h);
  const gy = (F(x, y + h, p) - F(x, y - h, p)) / (2 * h);
  const g = Math.hypot(gx, gy);
  if (!Number.isFinite(v) || !Number.isFinite(g) || g < 1e-9) return Infinity;
  return Math.abs(v) / g;
}

function sampleParam(c, p, n = 160) {
  const [t0, t1] = c.tRange;
  const out = [];
  for (let i = 0; i <= n; i++) out.push(c.XY(t0 + ((t1 - t0) * i) / n, p));
  return out;
}

function segDist(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy;
  const u = L > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return Math.hypot(px - ax - u * dx, py - ay - u * dy);
}

/**
 * 各点から曲線までの距離の配列。n は媒介変数型の曲線を何分割するか
 * y=f(x) は縦方向の差 |y-f(x)| を使う。Sampson距離(F/|∇F|)だと、ほぼ垂直な崖のような曲線
 * (例: 振幅ほぼ0・幅ほぼ0の cosh)がどの点にも「近い」と判定され、変な線に収束するため。
 */
function distances(c, pts, p, n = 160) {
  if (c.form === 'explicit') return pts.map(([x, y]) => { const d = Math.abs(y - c.f(x, p)); return Number.isFinite(d) ? d : Infinity; });
  if (c.form === 'implicit') return pts.map(([x, y]) => implicitDist(c.F, x, y, p));
  const poly = sampleParam(c, p, n);
  if (poly.some((q) => !q.every(Number.isFinite))) return pts.map(() => Infinity);
  return pts.map(([x, y]) => {
    let d = Infinity;
    for (let i = 1; i < poly.length; i++) d = Math.min(d, segDist(x, y, poly[i - 1], poly[i]));
    return d;
  });
}

/** 最小化する値。外れ点に引っぱられすぎないよう、大きな距離はゆるく効かせる */
function loss(c, pts, p, n) {
  let s = 0;
  for (const d of distances(c, pts, p, n)) {
    if (!Number.isFinite(d)) return 1e6;
    const d2 = d * d;
    s += d2 / (1 + d2 / 0.09);
  }
  return s / pts.length;
}

// ---------- 最適化 ----------
/** Nelder-Mead 法(微分なしの最小化) */
export function nelderMead(f, x0, { iters = 400, step = 0.3 } = {}) {
  const n = x0.length;
  let S = [x0.slice()];
  for (let i = 0; i < n; i++) {
    const x = x0.slice();
    x[i] += x[i] !== 0 ? x[i] * step : step;
    S.push(x);
  }
  let V = S.map(f);
  for (let it = 0; it < iters; it++) {
    const ord = V.map((v, i) => i).sort((a, b) => V[a] - V[b]);
    S = ord.map((i) => S[i]); V = ord.map((i) => V[i]);
    if (Math.abs(V[n] - V[0]) < 1e-12 * (1 + Math.abs(V[0]))) break;
    const cen = new Array(n).fill(0);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) cen[j] += S[i][j] / n;
    const at = (k) => cen.map((v, j) => v + k * (S[n][j] - v));
    const xr = at(-1), fr = f(xr);
    if (fr < V[0]) {
      const xe = at(-2), fe = f(xe);
      if (fe < fr) { S[n] = xe; V[n] = fe; } else { S[n] = xr; V[n] = fr; }
    } else if (fr < V[n - 1]) {
      S[n] = xr; V[n] = fr;
    } else {
      const xc = fr < V[n] ? at(-0.5) : at(0.5), fc = f(xc);
      if (fc < Math.min(fr, V[n])) { S[n] = xc; V[n] = fc; } else {
        for (let i = 1; i <= n; i++) { S[i] = S[i].map((v, j) => S[0][j] + 0.5 * (v - S[0][j])); V[i] = f(S[i]); }
      }
    }
  }
  const b = V.indexOf(Math.min(...V));
  return { x: S[b], v: V[b] };
}

/** 再現性のある乱数(同じ写真なら同じ結果にする) */
function rng(seed = 12345) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ---------- 描画用の折れ線 ----------
/** 点列のまわりの描画範囲(正規化座標) */
function boxOf(pts, pad = 0.15) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const m = Math.max(x1 - x0, y1 - y0) * pad;
  return [x0 - m, y0 - m, x1 + m, y1 + m];
}
const inBox = ([x, y], b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];

/** 範囲外・飛び・非数で折れ線を切る */
function splitLines(seq, box, jump) {
  const lines = [];
  let cur = [];
  for (const q of seq) {
    const ok = q.every(Number.isFinite) && inBox(q, box);
    const prev = cur[cur.length - 1];
    if (!ok || (prev && Math.hypot(q[0] - prev[0], q[1] - prev[1]) > jump)) {
      if (cur.length > 1) lines.push(cur);
      cur = ok ? [q] : [];
    } else cur.push(q);
  }
  if (cur.length > 1) lines.push(cur);
  return lines;
}

/** F(x,y)=0 の等高線を marching squares で求め、つながった折れ線にする */
function contour(F, box, n = 90) {
  const [x0, y0, x1, y1] = box;
  const dx = (x1 - x0) / n, dy = (y1 - y0) / n;
  const V = [];
  for (let i = 0; i <= n; i++) {
    V.push([]);
    for (let j = 0; j <= n; j++) V[i].push(F(x0 + i * dx, y0 + j * dy));
  }
  // 辺の上のゼロ点(辺IDで共有するので、となりのマスとぴったりつながる)
  const pt = new Map();
  const edge = (i, j, horiz) => {
    const id = `${horiz ? 'h' : 'v'}${i},${j}`;
    if (!pt.has(id)) {
      const a = V[i][j], b = horiz ? V[i + 1][j] : V[i][j + 1];
      const u = a / (a - b);
      pt.set(id, horiz ? [x0 + (i + u) * dx, y0 + j * dy] : [x0 + i * dx, y0 + (j + u) * dy]);
    }
    return id;
  };
  const segs = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const c = [V[i][j], V[i + 1][j], V[i + 1][j + 1], V[i][j + 1]];
      if (!c.every(Number.isFinite)) continue;
      const ids = [];
      if ((c[0] > 0) !== (c[1] > 0)) ids.push(edge(i, j, true)); // 下
      if ((c[1] > 0) !== (c[2] > 0)) ids.push(edge(i + 1, j, false)); // 右
      if ((c[3] > 0) !== (c[2] > 0)) ids.push(edge(i, j + 1, true)); // 上
      if ((c[0] > 0) !== (c[3] > 0)) ids.push(edge(i, j, false)); // 左
      if (ids.length === 2) segs.push(ids);
      else if (ids.length === 4) segs.push([ids[0], ids[1]], [ids[2], ids[3]]);
    }
  }
  // 線分をつなげる
  const adj = new Map();
  segs.forEach(([a, b], k) => { for (const e of [a, b]) adj.set(e, [...(adj.get(e) || []), k]); });
  const used = new Set();
  const lines = [];
  for (let k = 0; k < segs.length; k++) {
    if (used.has(k)) continue;
    used.add(k);
    const line = [...segs[k]];
    for (const back of [false, true]) {
      for (;;) {
        const end = back ? line[0] : line[line.length - 1];
        const next = (adj.get(end) || []).find((m) => !used.has(m));
        if (next === undefined) break;
        used.add(next);
        const [a, b] = segs[next];
        const o = a === end ? b : a;
        if (back) line.unshift(o); else line.push(o);
      }
    }
    if (line.length > 2) lines.push(line.map((id) => pt.get(id)));
  }
  return lines;
}

/** 曲線を正規化座標の折れ線の配列にする(box の範囲内だけ。y=f(x) は x が xr の範囲だけ) */
export function curveLines(c, p, box, xr = [box[0], box[2]]) {
  const span = Math.max(box[2] - box[0], box[3] - box[1]);
  if (c.form === 'explicit') {
    const seq = [];
    for (let i = 0; i <= 120; i++) {
      const x = xr[0] + ((xr[1] - xr[0]) * i) / 120;
      seq.push([x, c.f(x, p)]);
    }
    return splitLines(seq, box, span * 0.3);
  }
  if (c.form === 'implicit') return contour((x, y) => c.F(x, y, p), box);
  return splitLines(sampleParam(c, p, 400), box, span * 0.3);
}

/** 符号を変えても当てはまりが同じパラメータ(半径の r^2 など)は正の値にそろえる */
function positive(p, f) {
  const v = f(p);
  const out = p.slice();
  for (let i = 0; i < p.length; i++) {
    if (out[i] >= 0) continue;
    const q = out.slice();
    q[i] = -q[i];
    if (Math.abs(f(q) - v) <= 1e-9 * (1 + v)) out[i] = q[i];
  }
  return out;
}

// ---------- 本体 ----------
/**
 * 画像座標(ピクセル)の点列に、AIの式を合わせる
 * 戻り値: { curve(保存用), params:[[名前,値]], rmsd, paths(ピクセル折れ線の配列), formula } | null
 */
export function fitShape(spec, pixelPts, { maxRmsd = 0.1 } = {}) {
  if (!pixelPts || pixelPts.length < 4) return null;
  let c;
  try { c = makeCurve(spec); } catch { return null; }
  if (pixelPts.length < c.names.length + 2) return null; // 点よりパラメータが多いと何にでも合ってしまう

  // 重心が原点・y上向き・広がりが約±1 の座標に正規化
  const mx = pixelPts.reduce((s, p) => s + p[0], 0) / pixelPts.length;
  const my = pixelPts.reduce((s, p) => s + p[1], 0) / pixelPts.length;
  const S = Math.max(1, ...pixelPts.map((p) => Math.max(Math.abs(p[0] - mx), Math.abs(p[1] - my))));
  const pts = pixelPts.map(([px, py]) => [(px - mx) / S, -(py - my) / S]);

  const n = c.names.length;
  const param = c.form === 'parametric'; // 媒介変数型は1回の計算が重いので、粗く・少なめに探す
  const f = (p) => loss(c, pts, p, param ? 60 : 0);
  let best;
  if (!n) best = { x: [], v: f([]) };
  else {
    const init = c.names.map((k) => (Number.isFinite(Number(c.init[k])) ? Number(c.init[k]) : 1));
    const rand = rng(pixelPts.length * 7919 + Math.round(mx + my));
    const starts = [init, c.names.map(() => 1), c.names.map(() => 0.5)];
    for (let i = 0; i < (param ? 6 : 14); i++) {
      starts.push(i % 2
        ? init.map((v) => v * (0.5 + rand())) // AIの初期値のまわり
        : c.names.map(() => (rand() < 0.5 ? -1 : 1) * 10 ** (rand() * 1.7 - 1))); // 0.1〜5 の広い範囲
    }
    for (const s of starts) {
      const r = nelderMead(f, s, { iters: 250 });
      if (!best || r.v < best.v) best = r;
    }
    const fine = param ? (p) => loss(c, pts, p, 160) : f;
    best = nelderMead(fine, best.x, { iters: param ? 400 : 800, step: 0.05 });
  }
  const p = positive(best.x, (q) => loss(c, pts, q));
  if (!p.every(Number.isFinite)) return null;
  const ds = distances(c, pts, p);
  if (!ds.every(Number.isFinite)) return null;
  const rmsd = Math.sqrt(ds.reduce((s, d) => s + d * d, 0) / ds.length);
  if (rmsd > maxRmsd) return null;

  const box = boxOf(pts);
  const xs = pts.map((q) => q[0]);
  const xpad = (Math.max(...xs) - Math.min(...xs)) * 0.03;
  const xr = [Math.min(...xs) - xpad, Math.max(...xs) + xpad];
  const lines = curveLines(c, p, box, xr);
  if (!lines.length) return null;
  const toPx = ([x, y]) => [x * S + mx, -y * S + my];
  const params = c.names.map((k, i) => [k, p[i]]);
  return {
    curve: { form: c.form, src: c.src, display: c.display, tRange: c.tRange, params: Object.fromEntries(params), box, xr },
    params,
    rmsd,
    paths: lines.map((ln) => ln.map(toPx)),
    formula: formulaOf(c),
    ast: c.asts[0],
  };
}

/** 表示用の式(パラメータは文字のまま) */
export function formulaOf(c) {
  if (c.form === 'explicit') return `y=${c.src.expr}`;
  if (c.form === 'implicit') return c.display || `${c.src.expr}=0`;
  return `x=${c.src.x}, y=${c.src.y}`;
}

/** 保存した曲線データ → 正規化座標の折れ線(図鑑のグラフ用) */
export function savedLines(saved) {
  const c = reviveCurve(saved);
  const p = c.names.map((k) => saved.params[k]);
  return curveLines(c, p, saved.box, saved.xr);
}
