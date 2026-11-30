import assert from 'node:assert/strict';
import { extractFunction, compile, classify, prettyHtml, rarity } from '../src/math.js';

const ev = (s, x) => compile(extractFunction(s).ast)(x);
assert.equal(ev('f(x) = x^2 + 1', 3), 10);
assert.equal(ev('y=2x+1', 2), 5);
assert.equal(ev('f(x)=x²-4', 3), 5);
assert.equal(ev('(x+1)(x-2)', 3), 4);
assert.ok(Math.abs(ev('sin(x)', Math.PI / 2) - 1) < 1e-9);
assert.ok(Math.abs(ev('e^(-x^2)', 0) - 1) < 1e-9);
assert.equal(ev('f(x)=|x|', -3), 3);
assert.equal(ev('f(x)=-x^2', 2), -4);
assert.equal(extractFunction('hello world'), null);
assert.equal(extractFunction('x'), null);
assert.equal(extractFunction('12345'), null);
assert.equal(extractFunction('f(x)=3'), null);
assert.equal(classify(extractFunction('x^2+1').ast).type, '二次');
assert.equal(classify(extractFunction('sin(x)').ast).type, '三角');
assert.equal(classify(extractFunction('1/x').ast).type, '分数');
console.log('prettyHtml:', prettyHtml('e^(-x^2)+sqrt(x)'));
console.log('all ok');

// 一般式
import { generalize, parse as parseExpr, prettyHtml as ph } from '../src/math.js';
const gen = (s) => { const g = generalize(parseExpr(s)); return g.text + ' ' + JSON.stringify(g.coefs); };
assert.equal(generalize(parseExpr('-0.04*x')).text, 'ax');
assert.equal(generalize(parseExpr('-0.58*x^2+0.05*x+0.23')).text, 'ax^2+bx+c');
assert.equal(generalize(parseExpr('-0.13*cosh((x-0.04)/0.42)+0.34')).text, 'a*cosh((x-b)/c)+d');
assert.equal(generalize(parseExpr('0.19*sin(5*x)-0.06*cos(5*x)')).text, 'a*sin(bx)-c*cos(bx)');
assert.equal(generalize(parseExpr('2*x')).text, 'ax');
assert.equal(generalize(parseExpr('x^2')).text, 'x^2');
console.log(gen('-0.04*x'), '|', gen('0.19*sin(5*x)-0.06*cos(5*x)'), '|', gen('0.50*exp(0.80*x)+0.10'), '|', ph(generalize(parseExpr('-0.13*cosh((x-0.04)/0.42)+0.34')).text));
// フィット結果(符号付き係数)の一般式
import { fitCurve } from '../src/fit.js';
const mk = (fn, x0, x1, n = 12) => Array.from({ length: n }, (_, i) => { const x = x0 + ((x1 - x0) * i) / (n - 1); return [x, fn(x)]; });
for (const [name, pts, kind] of [
  ['line', mk((x) => 200 - 0.04 * x * 3, 0, 400), 'linear'],
  ['hang', mk((x) => 400 - 40 * Math.cosh((x - 300) / 100), 100, 500), 'catenary'],
  ['arc', mk((x) => 0.004 * (x - 300) ** 2 + 100, 100, 500), 'parabola'],
]) {
  const f = fitCurve(pts, kind); const g = generalize(parseExpr(f.expr));
  console.log(name, f.kind, '|', f.expr, '=>', g.text, g.coefs.map(([n, v]) => `${n}=${v.toFixed(2)}`).join(' '));
}
