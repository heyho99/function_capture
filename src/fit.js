// AIが返した曲線上の点列に、関数をフィット(最小二乗)する

/** ガウス消去で連立一次方程式 A x = b を解く */
function solve(A, b) {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

/** y ≈ Σ c_i * basis_i(x) の線形最小二乗 */
function lstsq(pts, basis) {
  const n = basis.length;
  const A = Array.from({ length: n }, () => new Array(n).fill(0));
  const b = new Array(n).fill(0);
  for (const [x, y] of pts) {
    const v = basis.map((f) => f(x));
    for (let i = 0; i < n; i++) {
      b[i] += v[i] * y;
      for (let j = 0; j < n; j++) A[i][j] += v[i] * v[j];
    }
  }
  const c = solve(A, b);
  if (!c || c.some((v) => !Number.isFinite(v))) return null;
  let sse = 0;
  for (const [x, y] of pts) {
    const e = y - c.reduce((s, ci, i) => s + ci * basis[i](x), 0);
    sse += e * e;
  }
  return { c, sse };
}

/** 符号つき係数の文字列。負は (-0.30) の形にして、一般式では係数そのものが負になるようにする */
const val = (c) => (c < 0 ? `(-${Math.abs(c).toFixed(2)})` : Math.abs(c).toFixed(2));
const num = (v) => Math.abs(v).toFixed(2);

/** 係数付きの項を "0.82*x^2+(-0.30)*x+0.10" のような式文字列にする(係数は1でも省略しない) */
function poly(terms) {
  const parts = [];
  for (const [c, body] of terms) {
    if (Math.abs(c).toFixed(2) === '0.00') continue; // 0の項は書かない(一般式にも出さない)
    parts.push(body ? `${val(c)}*${body}` : val(c));
  }
  return parts.join('+') || '0';
}
const shift = (x0) => (Math.abs(x0).toFixed(2) === "0.00" ? "x" : `x+${val(-x0)}`);

export const MODELS = {
  linear(pts) {
    const r = lstsq(pts, [(x) => x, () => 1]);
    if (!r) return null;
    const [a, b] = r.c;
    return { sse: r.sse, expr: poly([[a, 'x'], [b, '']]) };
  },
  parabola(pts) {
    const r = lstsq(pts, [(x) => x * x, (x) => x, () => 1]);
    if (!r) return null;
    const [a, b, c] = r.c;
    return { sse: r.sse, expr: poly([[a, 'x^2'], [b, 'x'], [c, '']]) };
  },
  catenary(pts) {
    const xs = pts.map((p) => p[0]);
    const lo = Math.min(...xs), hi = Math.max(...xs), span = Math.max(hi - lo, 1e-3);
    let best = null;
    for (let i = 0; i <= 20; i++) {
      const x0 = lo - span * 0.1 + (span * 1.2 * i) / 20;
      for (let j = 0; j < 30; j++) {
        const w = 0.05 * Math.pow(60, j / 29); // 0.05 〜 3 (大きすぎると放物線と区別できない)
        const r = lstsq(pts, [(x) => Math.cosh((x - x0) / w), () => 1]);
        if (r && (!best || r.sse < best.sse)) best = { ...r, x0, w };
      }
    }
    if (!best || best.w > 2.9) return null; // ほぼ放物線なら放物線として扱う
    if (Math.abs(best.c[0]) < 0.005) return null; // 振幅ほぼ0は壊れたフィット
    const [a, c] = best.c; // a<0 なら上に凸(アーチ)
    return { sse: best.sse, expr: `${val(a)}*cosh((${shift(best.x0)})/${num(best.w)})` + (Math.abs(c) < 0.005 ? '' : `+${val(c)}`) };
  },
  sine(pts) {
    let best = null;
    for (let w = 0.5; w <= 14; w += 0.1) {
      const r = lstsq(pts, [(x) => Math.sin(w * x), (x) => Math.cos(w * x), () => 1]);
      if (r && (!best || r.sse < best.sse)) best = { ...r, w };
    }
    if (!best) return null;
    const [p, q, c] = best.c, w = best.w.toFixed(2);
    return { sse: best.sse, expr: poly([[p, `sin(${w}*x)`], [q, `cos(${w}*x)`], [c, '']]) };
  },
  exponential(pts) {
    let best = null;
    for (let b = -4; b <= 4.001; b += 0.1) {
      if (Math.abs(b) < 0.05) continue;
      const r = lstsq(pts, [(x) => Math.exp(b * x), () => 1]);
      if (r && (!best || r.sse < best.sse)) best = { ...r, b };
    }
    if (!best) return null;
    const [a, c] = best.c;
    return { sse: best.sse, expr: poly([[a, `exp(${best.b.toFixed(2)}*x)`], [c, '']]) };
  },
};
// 同程度の当てはまりなら単純なモデルを優先する
const ORDER = ['linear', 'parabola', 'exponential', 'catenary', 'sine'];

/**
 * 画像座標の点列 (ピクセル) に関数を当てる。
 * 戻り値: { kind, expr, r2, tf:{mx,my,S}, xr:[min,max] }  式は「重心を原点・縮尺Sで正規化した座標」上のもの
 */
export function fitCurve(pixelPts, preferredKind) {
  if (!pixelPts || pixelPts.length < 4) return null;
  const mx = pixelPts.reduce((s, p) => s + p[0], 0) / pixelPts.length;
  const my = pixelPts.reduce((s, p) => s + p[1], 0) / pixelPts.length;
  const S = Math.max(1, Math.max(...pixelPts.map((p) => Math.max(Math.abs(p[0] - mx), Math.abs(p[1] - my)))));
  const pts = pixelPts.map(([px, py]) => [(px - mx) / S, -(py - my) / S]);
  const ym = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const sst = pts.reduce((s, p) => s + (p[1] - ym) ** 2, 0);
  const xs = pts.map((p) => p[0]);
  const xr = [Math.min(...xs), Math.max(...xs)];
  if (xr[1] - xr[0] < 1e-3) return null;
  // 曲線だと言うのに点が水平に並んでいるだけなら、AIの座標が信用できないので採用しない
  const ys = pts.map((p) => p[1]);
  if (preferredKind !== 'linear' && (Math.max(...ys) - Math.min(...ys)) < 0.04 * (xr[1] - xr[0])) return null;

  const fits = {};
  for (const k of ORDER) {
    const f = MODELS[k](pts);
    if (f) fits[k] = { kind: k, expr: f.expr, r2: sst < 1e-9 ? (k === 'linear' ? 1 : 0) : 1 - f.sse / sst };
  }
  const list = Object.values(fits);
  if (!list.length) return null;
  const top = Math.max(...list.map((f) => f.r2));
  let pick = fits[preferredKind];
  if (!pick || pick.r2 < top - 0.05) {
    // 波・指数は自由度が高く何にでも当てはまるので、AIがそう言ったとき以外は候補にしない
    const plain = ['linear', 'parabola', 'catenary'].map((k) => fits[k]).filter(Boolean);
    const ptop = Math.max(...plain.map((f) => f.r2), -1);
    pick = plain.find((f) => f.r2 >= ptop - 0.02) || pick;
  }
  if (!pick) return null;
  return { ...pick, tf: { mx, my, S }, xr };
}

/** 正規化座標上の曲線 → 画像ピクセル座標の折れ線 */
export function sampleCurve(f, tf, xr, n = 60) {
  const out = [];
  const pad = (xr[1] - xr[0]) * 0.03;
  for (let i = 0; i <= n; i++) {
    const X = xr[0] - pad + ((xr[1] - xr[0] + pad * 2) * i) / n;
    const Y = f(X);
    if (Number.isFinite(Y)) out.push([X * tf.S + tf.mx, -Y * tf.S + tf.my]);
  }
  return out;
}
