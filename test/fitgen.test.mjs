import assert from 'node:assert/strict';
import { fitShape, savedLines } from '../src/fitgen.js';

// 画像座標(y下向き)の点列を作る。ゆらぎは決まった値にする(テストを安定させるため)
const jitter = (pts, a = 2) => pts.map(([x, y], i) => [x + a * Math.sin(i * 12.9898), y + a * Math.cos(i * 78.233)]);
const along = (fn, t0, t1, n) => Array.from({ length: n }, (_, i) => fn(t0 + ((t1 - t0) * i) / (n - 1)));

const check = (label, spec, pts, maxRmsd = 0.1) => {
  const r = fitShape(spec, pts, { maxRmsd });
  assert.ok(r, `${label}: フィットできない`);
  console.log(label.padEnd(10), r.formula.padEnd(44), r.params.map(([k, v]) => `${k}=${v.toFixed(2)}`).join(' '), `rmsd=${r.rmsd.toFixed(3)}`, `lines=${r.paths.length}`);
  savedLines(JSON.parse(JSON.stringify(r.curve))); // 保存→復元できる
  return r;
};

// 円のアーチ(上半分だけ見えている)
check('arch', { form: 'implicit', expr: '(x-a)^2+(y-b)^2=r^2', params: { a: 0, b: -0.5, r: 1 } },
  jitter(along((t) => [300 + 120 * Math.cos(t), 400 - 120 * Math.sin(t)], 0, Math.PI, 12)));

// 初期値なしの円
check('circle', { form: 'implicit', expr: '(x-a)^2+(y-b)^2-r^2' },
  jitter(along((t) => [200 + 80 * Math.cos(t), 200 + 80 * Math.sin(t)], 0, 2 * Math.PI, 14)));

// 楕円(斜めから見た円)
check('ellipse', { form: 'implicit', expr: '((x-h)/a)^2+((y-k)/b)^2=1', params: { a: 1, b: 0.5 } },
  jitter(along((t) => [300 + 150 * Math.cos(t), 200 + 60 * Math.sin(t)], 0, 2 * Math.PI, 16)));

// ハート(位置・大きさ・縦横比つき)
const heart = (t) => [16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)];
check('heart', {
  form: 'parametric',
  x_expr: 'a*16*sin(t)^3+h',
  y_expr: 'b*(13*cos(t)-5*cos(2t)-2*cos(3t)-cos(4t))+k',
  t_range: [0, 2 * Math.PI],
  params: { a: 0.06, b: 0.06, h: 0, k: 0 },
}, jitter(along((t) => { const [x, y] = heart(t); return [300 + 6 * x, 250 - 6 * y]; }, 0, 2 * Math.PI, 20).slice(0, -1)));

// アルキメデスらせん(真上から見た螺旋階段)
check('spiral', { form: 'parametric', x_expr: 'a*t*cos(t+c)+h', y_expr: 'a*t*sin(t+c)+k', t_range: [0, 4 * Math.PI], params: { a: 0.08 } },
  jitter(along((t) => [300 + 15 * t * Math.cos(t), 300 - 15 * t * Math.sin(t)], 0.5, 4 * Math.PI, 20), 1));

// 放物線(従来の y=f(x))
check('parabola', { form: 'explicit', expr: 'y=a*x^2+b*x+c' },
  jitter(along((x) => [x, 0.004 * (x - 300) ** 2 + 100], 100, 500, 10)));

// 波(AIが周波数の目安をくれる)
check('sine', { form: 'explicit', expr: 'a*sin(b*x+c)+d', params: { a: 0.5, b: 3 } },
  jitter(along((x) => [x, 40 * Math.sin(x / 40) + 200], 0, 400, 24)));

// 浅くたるんだ電線のカテナリー(実際のAIの点列)。以前は振幅≈0・幅≈0の崖のような解に収束していた
{
  const pts = [[0.19, 0.33], [0.25, 0.37], [0.3, 0.39], [0.35, 0.41], [0.4, 0.42], [0.45, 0.425], [0.5, 0.43], [0.55, 0.425], [0.6, 0.415], [0.65, 0.4], [0.7, 0.38], [0.75, 0.35], [0.8, 0.31]]
    .map(([x, y]) => [x * 1024, y * 683]);
  const r = check('catenary', { form: 'explicit', expr: 'a*cosh((x-h)/w)+k', params: { a: 0.5, h: 0, w: 1, k: -0.5 } }, pts);
  const w = r.params.find(([k]) => k === 'w')[1];
  assert.ok(Math.abs(w) > 0.2, `catenary: 幅wが小さすぎる(${w})`);
  assert.ok(r.paths[0].length > 50, 'catenary: 線が点列の横幅ぶん描かれていない');
}

// 合わない式は null(直線に円をあてはめようとしても、点が直線なら半径が大きくなるだけで合ってしまうので、逆に円に直線)
assert.equal(fitShape({ form: 'explicit', expr: 'a*x+b' }, jitter(along((t) => [200 + 80 * Math.cos(t), 200 + 80 * Math.sin(t)], 0, 2 * Math.PI, 14))), null);
// 壊れた式は null
assert.equal(fitShape({ form: 'implicit', expr: 'x+++' }, along((x) => [x, x], 0, 10, 6)), null);
assert.equal(fitShape({ form: 'explicit', expr: 'a*y' }, along((x) => [x, x], 0, 10, 6)), null);
console.log('fitgen ok');
