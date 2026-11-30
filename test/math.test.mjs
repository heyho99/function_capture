import assert from 'node:assert/strict';
import { extractFunction, compile, classify, prettyHtml, SAMPLE_FUNCTIONS, rarity } from '../src/math.js';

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
for (const f of SAMPLE_FUNCTIONS) {
  const r = extractFunction(f);
  assert.ok(r, 'sample failed: ' + f);
  classify(r.ast); rarity(r.ast); prettyHtml(r.expr);
}
console.log('prettyHtml:', prettyHtml('e^(-x^2)+sqrt(x)'));
console.log('all ok');
