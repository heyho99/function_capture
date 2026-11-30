import assert from 'node:assert/strict';
import { fitCurve } from '../src/fit.js';
import { parse, compile } from '../src/math.js';

// 画像座標(y下向き)で曲線を作る
const mk = (fn, x0, x1, n = 10) => Array.from({ length: n }, (_, i) => { const x = x0 + ((x1 - x0) * i) / (n - 1); return [x, fn(x)]; });
const noise = (pts) => pts.map(([x, y]) => [x + (Math.random() - 0.5) * 2, y + (Math.random() - 0.5) * 2]);

// 放物線 (下に凸 in 画像 = 上に凸な見た目)
let r = fitCurve(noise(mk((x) => 0.004 * (x - 300) ** 2 + 100, 100, 500)), 'catenary');
console.log('parabola-ish:', r.kind, r.r2.toFixed(3), r.expr);
assert.ok(r.r2 > 0.95);

// 懸垂線
// 画像座標(y下向き)で「ぶら下がった」鎖: 中央が一番下 = yが大きい
r = fitCurve(noise(mk((x) => 400 - 40 * Math.cosh((x - 300) / 100), 100, 500, 12)), 'catenary');
console.log('catenary:', r.kind, r.r2.toFixed(3), r.expr);
assert.equal(r.kind, 'catenary');
compile(parse(r.expr));

// 直線
r = fitCurve(noise(mk((x) => 0.5 * x + 20, 50, 400)), 'linear');
console.log('linear:', r.kind, r.r2.toFixed(3), r.expr);
assert.equal(r.kind, 'linear');

// 波
r = fitCurve(noise(mk((x) => 40 * Math.sin(x / 40) + 200, 0, 400, 24)), 'sine');
console.log('sine:', r.kind, r.r2.toFixed(3), r.expr);
assert.equal(r.kind, 'sine');
compile(parse(r.expr));

// 水平な直線
r = fitCurve(mk(() => 100, 0, 300), 'linear');
assert.equal(r.kind, 'linear');
console.log('fit ok');
