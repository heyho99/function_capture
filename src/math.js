// 関数式のパーサ / 評価 / 分類 / 描画

const FUNCS = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  log: Math.log10, ln: Math.log, exp: Math.exp,
  sqrt: Math.sqrt, abs: Math.abs,
};
const NAMES = [...Object.keys(FUNCS), 'pi', 'e', 'x'].sort((a, b) => b.length - a.length);

/** OCRの揺れ・全角などを吸収して小文字の式文字列にする */
export function normalize(raw) {
  let s = String(raw).toLowerCase();
  s = s
    .replace(/[×·・∙⋅]/g, '*').replace(/÷/g, '/')
    .replace(/[−–—ー‐]/g, '-').replace(/＝/g, '=')
    .replace(/²/g, '^2').replace(/³/g, '^3').replace(/⁴/g, '^4')
    .replace(/π/g, 'pi').replace(/√/g, 'sqrt')
    .replace(/[［\[{｛]/g, '(').replace(/[］\]}｝]/g, ')')
    .replace(/[（]/g, '(').replace(/[）]/g, ')')
    .replace(/\|([^|]+)\|/g, 'abs($1)')
    .replace(/\s+/g, '');
  return s;
}

function tokenize(s, vars) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j++;
      const v = parseFloat(s.slice(i, j));
      if (Number.isNaN(v)) throw new Error('num');
      out.push({ t: 'num', v });
      i = j;
    } else if (/[a-z]/.test(c)) {
      const nm = NAMES.find((n) => s.startsWith(n, i));
      if (nm) {
        out.push({ t: nm === 'x' ? 'x' : nm === 'pi' || nm === 'e' ? 'const' : 'fn', v: nm });
        i += nm.length;
      } else if (vars) {
        out.push({ t: 'var', v: c }); // 1文字の変数・パラメータ(y, t, a, b…)
        i++;
      } else throw new Error('ident');
    } else if ('+-*/^()'.includes(c)) {
      out.push({ t: 'op', v: c });
      i++;
    } else throw new Error('char');
  }
  return out;
}

/** vars=true なら x 以外の1文字(y, t, パラメータ)も変数として受け付ける */
export function parse(str, { vars = false } = {}) {
  const tk = tokenize(str, vars);
  let p = 0;
  const peek = () => tk[p];
  const isOp = (v) => tk[p] && tk[p].t === 'op' && tk[p].v === v;
  const startsAtom = () => {
    const t = tk[p];
    return t && (t.t === 'num' || t.t === 'x' || t.t === 'var' || t.t === 'const' || t.t === 'fn' || (t.t === 'op' && t.v === '('));
  };

  function expr() {
    let l = term();
    while (isOp('+') || isOp('-')) {
      const op = tk[p++].v;
      l = { k: 'bin', op, a: l, b: term() };
    }
    return l;
  }
  function term() {
    let l = unary();
    for (;;) {
      if (isOp('*') || isOp('/')) {
        const op = tk[p++].v;
        l = { k: 'bin', op, a: l, b: unary() };
      } else if (startsAtom()) {
        l = { k: 'bin', op: '*', a: l, b: unary() }; // 暗黙の掛け算 2x, x(x+1)
      } else break;
    }
    return l;
  }
  function unary() {
    if (isOp('-')) { p++; return { k: 'neg', a: unary() }; }
    if (isOp('+')) { p++; return unary(); }
    return power();
  }
  function power() {
    const base = atom();
    if (isOp('^')) { p++; return { k: 'bin', op: '^', a: base, b: unary() }; }
    return base;
  }
  function atom() {
    const t = peek();
    if (!t) throw new Error('eof');
    if (t.t === 'num') { p++; return { k: 'num', v: t.v }; }
    if (t.t === 'x') { p++; return { k: 'x' }; }
    if (t.t === 'var') { p++; return { k: 'var', name: t.v }; }
    if (t.t === 'const') { p++; return { k: 'num', v: t.v === 'pi' ? Math.PI : Math.E, name: t.v }; }
    if (t.t === 'fn') {
      p++;
      return { k: 'fn', name: t.v, a: isOp('(') ? atom() : power() };
    }
    if (isOp('(')) {
      p++;
      const e = expr();
      if (!isOp(')')) throw new Error('paren');
      p++;
      return e;
    }
    throw new Error('atom');
  }

  const ast = expr();
  if (p !== tk.length) throw new Error('trailing');
  return ast;
}

/** x だけの式 → (x) => 値 */
export function compile(ast) {
  const f = compileWith(ast, ['x']);
  return (x) => f([x]);
}

/** 複数変数の式 → (vals) => 値。vals は names と同じ順の配列。names に無い変数は NaN */
export function compileWith(ast, names) {
  switch (ast.k) {
    case 'num': return () => ast.v;
    case 'x':
    case 'var': {
      const i = names.indexOf(ast.k === 'x' ? 'x' : ast.name);
      return i < 0 ? () => NaN : (v) => v[i];
    }
    case 'neg': { const a = compileWith(ast.a, names); return (v) => -a(v); }
    case 'fn': { const a = compileWith(ast.a, names); const f = FUNCS[ast.name]; return (v) => f(a(v)); }
    case 'bin': {
      const a = compileWith(ast.a, names), b = compileWith(ast.b, names);
      switch (ast.op) {
        case '+': return (v) => a(v) + b(v);
        case '-': return (v) => a(v) - b(v);
        case '*': return (v) => a(v) * b(v);
        case '/': return (v) => a(v) / b(v);
        default: return (v) => Math.pow(a(v), b(v));
      }
    }
    default: throw new Error('ast');
  }
}

/** 式に出てくる変数名(x以外の1文字)の集合 */
export function varsOf(ast, set = new Set()) {
  if (ast.k === 'var') set.add(ast.name);
  if (ast.a) varsOf(ast.a, set);
  if (ast.b) varsOf(ast.b, set);
  return set;
}

const hasX = (n) => n.k === 'x' || (n.a && hasX(n.a)) || (n.b && hasX(n.b));
const countNodes = (n) => 1 + (n.a ? countNodes(n.a) : 0) + (n.b ? countNodes(n.b) : 0);
function collect(n, set) {
  if (n.k === 'fn') set.add(n.name);
  if (n.k === 'bin') set.add(n.op);
  if (n.a) collect(n.a, set);
  if (n.b) collect(n.b, set);
  return set;
}

/** 多項式なら次数、そうでなければ null */
function polyDegree(n) {
  switch (n.k) {
    case 'num': return 0;
    case 'var': return 0; // パラメータは定数あつかい
    case 'x': return 1;
    case 'neg': return polyDegree(n.a);
    case 'fn': return null;
    case 'bin': {
      const da = polyDegree(n.a);
      if (n.op === '^') {
        if (da === null || n.b.k !== 'num' || !Number.isInteger(n.b.v) || n.b.v < 0) return null;
        return da * n.b.v;
      }
      const db = polyDegree(n.b);
      if (da === null || db === null) return null;
      if (n.op === '/') return db === 0 ? da : null;
      if (n.op === '*') return da + db;
      return Math.max(da, db);
    }
    default: return null;
  }
}

/** 種類(図鑑のタイプ) */
export function classify(ast) {
  const used = collect(ast, new Set());
  const has = (...names) => names.some((n) => used.has(n));
  const trig = has('sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh');
  const deg = polyDegree(ast);
  if (trig) return { type: '三角', emoji: '🌊', color: '#3ec6ff', name: 'ウェーブ' };
  if (has('exp') || (ast.k === 'bin' && ast.op === '^' && ast.b && hasX(ast.b)))
    return { type: '指数', emoji: '🚀', color: '#ff7a3d', name: 'ロケット' };
  if (has('log', 'ln')) return { type: '対数', emoji: '🐌', color: '#35c98a', name: 'カタツムリ' };
  if (has('sqrt')) return { type: '無理', emoji: '🌱', color: '#8bd13f', name: 'ルート草' };
  if (has('abs')) return { type: '絶対値', emoji: '⚡', color: '#ffd23f', name: 'ギザギザ' };
  if (has('/') && deg === null) return { type: '分数', emoji: '🍕', color: '#ff4d8d', name: 'ピザ' };
  if (deg === 1) return { type: '一次', emoji: '📏', color: '#7a5cff', name: 'まっすぐん' };
  if (deg === 2) return { type: '二次', emoji: '🪃', color: '#ff4d8d', name: 'パラボラ' };
  if (deg === 3) return { type: '三次', emoji: '🐍', color: '#ffa31a', name: 'うねりん' };
  if (deg !== null && deg >= 4) return { type: `${deg}次`, emoji: '🐉', color: '#d94dff', name: 'ドラゴン' };
  return { type: 'ふしぎ', emoji: '🔮', color: '#7a5cff', name: 'ミステリー' };
}

/** レア度 1〜5 */
export function rarity(ast) {
  const used = collect(ast, new Set());
  let s = countNodes(ast);
  for (const u of used) if (FUNCS[u]) s += 4;
  if (s <= 4) return 1;
  if (s <= 8) return 2;
  if (s <= 13) return 3;
  if (s <= 20) return 4;
  return 5;
}

/** OCRテキスト1行から関数らしきものを取り出す。無ければ null */
export function extractFunction(raw) {
  if (!raw || raw.length > 48) return null;
  const s = normalize(raw);
  if (s.length < 2 || !s.includes('x') && !s.includes('=')) return null;
  const m = s.match(/(?:^|[^a-z])([fgh](?:\(x\))?|y)=(.+)$/);
  const lhs = m ? (m[1].length === 1 && m[1] !== 'y' ? m[1] + '(x)' : m[1]) : null;
  let rhs = m ? m[2] : s;
  // 前後の記号ゴミを落とす
  rhs = rhs.replace(/^[^a-z0-9(\-+.]+/, '').replace(/[^a-z0-9)]+$/, '');
  if (rhs.length < 1 || rhs.includes('=')) return null;
  let ast;
  try { ast = parse(rhs); } catch { return null; }
  if (!hasX(ast)) return null;
  const nodes = countNodes(ast);
  if (!lhs && nodes < 3 && ast.k !== 'fn') return null; // 単なる「x」「-x」の誤検出を避ける
  try {
    const f = compile(ast);
    let ok = 0;
    for (let x = -3; x <= 3; x += 0.5) if (Number.isFinite(f(x))) ok++;
    if (ok < 3) return null;
  } catch { return null; }
  return { key: rhs, lhs: lhs || 'f(x)', expr: rhs, ast };
}

const LETTERS = 'abcdfghkmnpqrstuvw'.split(''); // e(ネイピア数)・x・y・i は避ける
export const fmtVal = (v) => String(Number(v.toFixed(2))).replace('-', '−');

/**
 * 数値の式を「一般式」にする。べき乗の指数以外の数値を a, b, c… に置き換える。
 * 例: -0.04*x → { text: 'ax', coefs: [['a', -0.04]] }
 * 同じ値(小数2桁)は同じ文字を使う(sin(5x) と cos(5x) の 5 を共通の係数にするため)
 */
export function generalize(ast) {
  const coefs = [];
  const seen = new Map();
  const take = (v) => {
    const key = v.toFixed(2);
    if (seen.has(key)) return seen.get(key);
    const name = LETTERS[coefs.length] || `k${coefs.length}`;
    coefs.push([name, v]);
    seen.set(key, name);
    return name;
  };
  const wrap = (t, p, min) => (p < min ? `(${t})` : t);
  function pr(n, inExp = false) {
    switch (n.k) {
      case 'num':
        if (n.name) return [n.name, 4];
        return [inExp ? String(n.v) : take(n.v), 4];
      case 'x': return ['x', 4];
      case 'var': return [n.name, 4];
      case 'neg': {
        if (n.a.k === 'num' && !n.a.name) return [inExp ? `-${n.a.v}` : take(-n.a.v), 4];
        const [t, p] = pr(n.a, inExp);
        return [`-${wrap(t, p, 3)}`, 2.5];
      }
      case 'fn': return [`${n.name}(${pr(n.a)[0]})`, 4];
      case 'bin': {
        if (n.op === '^') {
          const [lt, lp] = pr(n.a);
          const [rt] = pr(n.b, true);
          return [`${wrap(lt, lp, 4)}^${/^[a-z0-9.]+$/.test(rt) ? rt : `(${rt})`}`, 3];
        }
        const [lt, lp] = pr(n.a), [rt, rp] = pr(n.b);
        if (n.op === '+') return [`${lt}+${rt}`, 1];
        if (n.op === '-') return [`${lt}-${wrap(rt, rp, 2)}`, 1];
        if (n.op === '/') return [`${wrap(lt, lp, 2)}/${wrap(rt, rp, 3)}`, 2];
        const l = wrap(lt, lp, 2), r = wrap(rt, rp, 2);
        const implicit = (/^[a-z]$/.test(l) && /^[x(]/.test(r)) || (l.endsWith(')') && r.startsWith('('));
        return [implicit ? `${l}${r}` : `${l}*${r}`, 2];
      }
      default: return ['?', 4];
    }
  }
  return { text: pr(ast)[0], coefs };
}

/** 式を見た目用HTMLに (x^2 → x²  sqrt → √ など) */
export function prettyHtml(expr) {
  let s = expr;
  for (let i = 0; i < 3; i++) s = s.replace(/\^\(([^()]*)\)/g, (_, a) => `<sup>${a}</sup>`);
  s = s.replace(/\^(-?\d+\.?\d*|[a-z])/g, '<sup>$1</sup>');
  s = s.replace(/sqrt/g, '√').replace(/pi/g, 'π').replace(/\*/g, '·').replace(/-/g, '−');
  return s;
}

/** 折れ線の集まり(数学座標・y上向き)を、縦横比を保って描く。円やハートなど y=f(x) でない曲線用 */
export function drawLines(canvas, lines, { color = '#ff4d8d', bg = '#fff' } = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const g = canvas.getContext('2d');
  g.scale(dpr, dpr);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const all = lines.flat();
  if (!all.length) return;
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min((w * 0.8) / Math.max(x1 - x0, 1e-6), (h * 0.8) / Math.max(y1 - y0, 1e-6));
  const X = (x) => w / 2 + (x - (x0 + x1) / 2) * k;
  const Y = (y) => h / 2 - (y - (y0 + y1) / 2) * k;
  g.strokeStyle = 'rgba(43,27,77,.18)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(X(0), 0); g.lineTo(X(0), h); g.moveTo(0, Y(0)); g.lineTo(w, Y(0)); g.stroke();
  g.strokeStyle = color; g.lineWidth = 3.5; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath();
  for (const ln of lines) ln.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
  g.stroke();
}

/** グラフ描画 */
export function drawGraph(canvas, ast, { color = '#ff4d8d', bg = '#fff', range = 6 } = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const g = canvas.getContext('2d');
  g.scale(dpr, dpr);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const f = compile(ast);
  const N = 240, xs = [], ys = [];
  for (let i = 0; i <= N; i++) {
    const x = -range + (2 * range * i) / N;
    xs.push(x); ys.push(f(x));
  }
  const fin = ys.filter(Number.isFinite).sort((a, b) => a - b);
  let lo = -range, hi = range;
  if (fin.length) {
    const a = fin[Math.floor(fin.length * 0.05)], b = fin[Math.floor(fin.length * 0.95)];
    const pad = Math.max((b - a) * 0.2, 1);
    lo = Math.min(a - pad, -1); hi = Math.max(b + pad, 1);
    if (hi - lo > 2000) { lo = -10; hi = 10; }
  }
  const X = (x) => ((x + range) / (2 * range)) * w;
  const Y = (y) => h - ((y - lo) / (hi - lo)) * h;
  g.strokeStyle = 'rgba(43,27,77,.18)'; g.lineWidth = 1;
  g.beginPath();
  g.moveTo(X(0), 0); g.lineTo(X(0), h);
  if (lo < 0 && hi > 0) { g.moveTo(0, Y(0)); g.lineTo(w, Y(0)); }
  g.stroke();
  g.strokeStyle = color; g.lineWidth = 3.5; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath();
  let pen = false;
  for (let i = 0; i <= N; i++) {
    const y = ys[i];
    if (!Number.isFinite(y) || y < lo - (hi - lo) || y > hi + (hi - lo)) { pen = false; continue; }
    if (pen && Math.abs(Y(y) - Y(ys[i - 1])) > h * 1.2) { pen = false; } // 漸近線またぎ
    if (pen) g.lineTo(X(xs[i]), Y(y)); else g.moveTo(X(xs[i]), Y(y));
    pen = true;
  }
  g.stroke();
}
