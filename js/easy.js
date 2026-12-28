// やさしいモード：文を1つずつに分ける・3択を作る・小さな問いに分ける
import { state } from './state.js';
import { fmt, gradeValue, parseRational } from './mathfmt.js';
import { rubyHTML, rubyText } from './ruby.js';
import { GLOSSARY } from '../data/glossary.js';
import { modal, shuffle } from './util.js';

export const easyOn = () => state.settings.easy === true;
export const EASY_PRACTICE = 3, EASY_MAIN = 5;

// ===== 文を分ける =====
// かっこ・タグの中では切らない
export function splitSentences(src) {
  const out = []; let cur = '', paren = 0, tag = 0;
  const push = () => { if (cur.replace(/<[^>]+>/g, '').trim()) out.push(cur.trim()); cur = ''; };
  for (const seg of String(src ?? '').split(/(<[^>]+>)/)) {
    if (seg[0] === '<' && seg.endsWith('>')) {
      if (/^<br/.test(seg)) { if (tag) cur += seg; else push(); continue; }
      tag += seg[1] === '/' ? -1 : 1; cur += seg; continue;
    }
    for (const c of seg) {
      cur += c;
      if ('（(「『{'.includes(c)) paren++; else if ('）)」』}'.includes(c)) paren = Math.max(0, paren - 1);
      if (!paren && !tag && (c === '。' || c === '？' || c === '！' || c === '\n')) push();
    }
  }
  push();
  return out;
}
const ASK = /([？?]|う|べ|答えよ)(（[^）]*）)?。?$/;
// → { lines:[状況の文], ask:[聞かれていること] }
export function splitQuestion(q) {
  const s = splitSentences(q);
  let i = -1;
  s.forEach((x, k) => { if (ASK.test(x.replace(/<[^>]+>/g, '').trim())) i = k; });
  if (i < 0) i = Math.max(0, s.length - 1);
  // 「計算しよう。」だけのときは、すぐ前の式の文も「きかれていること」に入れる
  const bare = x => x.replace(/<[^>]+>/g, '');
  if (i > 0 && i === s.length - 1 && /^[^\d＋−×÷？]*(計算しよう|まとめよう|書こう|簡単にしよう)。$/.test(bare(s[i]).replace(/^1つ/, '')) && /[＋−×÷]|\{.*\//.test(bare(s[i - 1]))) i--;
  const ask = s.slice(i);
  if (!/[ぁ-ん]/.test(ask.join(''))) ask.unshift('計算しよう。'); // 式だけで終わっている問題
  return { lines: s.slice(0, i), ask };
}

// ===== 見やすくする（ふりがな・数字の色・用語） =====
const TERMS = new Map(GLOSSARY.map(g => [g[0], g]));
const GL = new RegExp([...TERMS.keys()].sort((a, b) => b.length - a.length).map(t => t.length === 1 ? `(?<![一-龥])${t}(?=[はをがのでとも、（])` : t).join('|'), 'g');
const NUM = /(^|[^A-Za-z0-9.])([−＋]?)(\d+(?:[.,]\d+)*)/g;
function colorNumbers(html) {
  let rt = 0, prev = ''; // prev：直前の文字（タグをまたぐ）。前に数や文字があれば、＋−は計算の記号なので色をつけない
  return html.split(/(<[^>]+>|&[a-z#0-9]+;)/).map((s, i) => {
    if (i % 2) { if (s === '<rt>') rt = 1; if (s === '</rt>') rt = 0; if (/^<(br|div)/.test(s)) prev = ''; return s; }
    if (rt) return s;
    const out = s.replace(NUM, (_, b, sg, n, at) => {
      const before = (prev + s.slice(0, at) + b).trimEnd().slice(-1);
      return b + (sg && !/[0-9a-zA-Zπℓ）)]/.test(before) ? `<b class="n">${sg}${n}</b>` : `${sg}<b class="n">${n}</b>`);
    });
    if (s) prev = s.slice(-3);
    return out;
  }).join('');
}
// src: 元の書き方の文。seen を渡すと、同じ用語の下線は最初の1回だけ
export function easyHTML(src, seen = null) {
  const on = seen ? (seg, prev) => {
    let out = '', i = 0;
    for (const m of seg.matchAll(GL)) {
      if (seen.has(m[0])) continue;
      seen.add(m[0]);
      out += rubyText(seg.slice(i, m.index), prev + seg.slice(0, i)) + `<span class="gl" role="button" data-gl="${m[0]}">${rubyText(m[0])}</span>`;
      i = m.index + m[0].length;
    }
    return out + rubyText(seg.slice(i), prev + seg.slice(0, i));
  } : null;
  return colorNumbers(rubyHTML(fmt(src), on));
}
// 1文を1行に。sp は読み上げの順番に使う
export const easyLines = (list, seen, cls = 'ez-line') => list.map(l => `<div class="${cls}" data-say="${encodeURIComponent(l)}">${easyHTML(l, seen)}</div>`).join('');
export const sayItems = root => [...root.querySelectorAll('[data-say]')].map(el => ({ text: decodeURIComponent(el.dataset.say), el }));
export function questionHTML(p) {
  const { lines, ask } = splitQuestion(p.q), seen = new Set();
  return `${lines.length ? `<div class="ez-lines">${easyLines(lines, seen)}</div>` : ''}<div class="ez-ask"><span class="ez-tag">きかれていること</span>${easyLines(ask, seen)}</div>`;
}
export function showTerm(t) {
  const g = TERMS.get(t); if (!g) return;
  return modal({ title: rubyHTML(g[0]), cls: 'ez-term', body: `<p>${easyHTML(g[1])}</p>${g[2] ? `<p class="ez-ex"><small>例</small>${easyHTML(g[2])}</p>` : ''}`.replace('<small>例</small>', '<small><ruby>例<rt>れい</rt></ruby></small>'), buttons: [{ label: 'わかった', value: true, cls: 'btn-primary btn-lg' }] });
}

// ===== 3択を作る =====
const first = a => Array.isArray(a) ? a[0] : a;
const neg = s => /^-/.test(s) ? s.slice(1) : '-' + s.replace(/^\+/, '');
function numWrongs(a, p) {
  const r = parseRational(a); if (!r) return [];
  const plus = /^\+/.test(a) ? '+' : '', out = [], q = String(p.q || '').replace(/<[^>]+>/g, '');
  const signed = r.n < 0 || plus || /(^|[^0-9a-zA-Zπ）)}² ])[−＋][\d{]|負の|符号/.test(q);
  const pos = s => (/^-/.test(s) || !plus ? s : '+' + s);
  if (signed && r.n) out.push(/^-/.test(a) && plus === '' && p.sign ? '+' + a.slice(1) : neg(a));
  if (r.isFrac) {
    const { n, d } = r;
    if (Math.abs(n) > 1) out.push(`${n < 0 ? '-' : ''}${d}/${Math.abs(n)}`);
    out.push(`${n + 1}/${d}`, `${n - 1}/${d}`, `${n}/${d + 1}`, `${n}/${Math.max(2, d - 1)}`, `${n}/${d + 2}`, `${n + 2}/${d}`);
  } else {
    const dec = (a.split('.')[1] || '').length, v = r.n / r.d;
    const zeros = dec ? 0 : (String(Math.abs(v)).match(/0+$/) || [''])[0].length;
    const st = dec ? 10 ** -dec : 10 ** (v ? zeros : 0), f = x => pos(String(+x.toFixed(dec)));
    const near = [f(v + st), f(v - st)], far = [f(v + 2 * st), f(v - 2 * st)];
    if (v >= 20 && !zeros) far.unshift(f(v + 10), f(v - 10));
    out.push(...shuffle([...near, far[0]]), ...far.slice(1), f(v + 3 * st));
  }
  // 元の問題に負の数が出てこないときは、答えの候補にも出さない
  return out.filter(s => signed || !/^-/.test(s)).filter(s => { const x = parseRational(s); return x && !(x.n === r.n && x.d === r.d) && (!x.isFrac || (x.d !== 1 && x.reduced)); });
}
function exprWrongs(a) {
  const out = [], m = a.match(/(<=|>=|=|<|>)/), rel = m && m[1];
  const head = rel ? a.slice(0, m.index + rel.length) : '', body = rel ? a.slice(m.index + rel.length) : a;
  const add = b => out.push(head + b);
  // 途中の符号を入れかえる
  [...body.matchAll(/[+-]/g)].reverse().forEach(x => { if (x.index && !'^(/*'.includes(body[x.index - 1])) add(body.slice(0, x.index) + (x[0] === '+' ? '-' : '+') + body.slice(x.index + 1)); });
  if (/^-/.test(body)) add(body.slice(1)); else if (!/[+-]/.test(body.slice(1))) add('-' + body);
  // 数を1つ変える
  [...body.matchAll(/\d+(\.\d+)?/g)].reverse().forEach(x => {
    const v = +x[0], put = w => add(body.slice(0, x.index) + w + body.slice(x.index + x[0].length)), pw = body[x.index - 1] === '^';
    if (x[1]) { put((v + .1).toFixed(x[1].length - 1)); return; }
    put(v + 1); if (v > 2 || (pw && v > 2)) put(v - 1); if (v > 1 && !pw) put(v * 2);
  });
  // 数がない式（a+b、x など）
  if (!/\d/.test(body)) { add(body.replace(/([a-zπ])(?!.*[a-zπ])/, '2$1')); add(body.replace(/([a-zπ])(?!.*[a-zπ])/, '$1^2')); add(body + '+1'); }
  if (rel && rel !== '=') { const o = { '<': '<=', '<=': '<', '>': '>=', '>=': '>' }[rel], f = { '<': '>', '<=': '>=', '>': '<', '>=': '<=' }[rel]; out.unshift(a.replace(rel, f), a.replace(rel, o)); }
  return out;
}
const inp = s => String(s).replace(/<=/g, '≦').replace(/>=/g, '≧');
// 正解とみなされる・値が同じ・読めない式は使わない
export function isWrong(s, ans, kind, p) {
  if (/(^|[^\d.])0[a-zπ√]|(^|[^\d.])1[a-zπ(√]|\/1(?!\d)|\/0|\^1(?!\d)|--|\+-/.test(s)) return false;
  const g = gradeValue(inp(s), ans, kind, { ...p, loose: true, sign: false, frac: false });
  if (g.ok || /値は合って|読み|形で答え|入力/.test(g.msg || '')) return false;
  const h = gradeValue(inp(s), ans, kind, p);
  return !h.ok && !/値は合って/.test(h.msg || '');
}
export function wrongsFor(ans, kind, p, n = 2) {
  const a = String(first(ans)), cand = [...(p.wrongs || []), ...(kind === 'num' ? numWrongs(a, p) : exprWrongs(a))], out = [];
  for (const c of cand) { if (out.length >= n) break; if (!out.includes(c) && isWrong(c, ans, kind, p) && !out.some(o => !isWrong(c, o, kind, {}))) out.push(c); }
  return out;
}
export const showVal = a => String(first(a)).replace(/\((\d+\/\d+)\)(?=[a-z])/g, '$1').replace(/([0-9a-zπ^√]+|\([^()]+\))\/(\d+|[a-z])/g, (_, x, y) => `{${x.replace(/^\(|\)$/g, '')}/${y}}`).replace(/-/g, '−').replace(/\+/g, '＋').replace(/\*/g, '×').replace(/<=/g, ' ≦ ').replace(/>=/g, ' ≧ ').replace(/</g, ' &lt; ').replace(/>/g, ' &gt; ').replace(/=/g, ' ＝ ');

const unitOf = u => !u ? '' : /^[°%％]/.test(u) ? u : ' ' + u;
// → [{ label（元の書き方）, ok, val }] または null（3択を作れないとき）
export function makeChoices(p, rnd = shuffle) {
  if (p.type === 'choice') {
    const wrong = rnd(p.options.map((_, i) => i).filter(i => i !== p.answer)).slice(0, 2);
    const idx = p.options.map((_, i) => i).filter(i => i === p.answer || wrong.includes(i));
    return (p.noShuffle ? idx : rnd(idx)).map(i => ({ label: p.options[i], ok: i === p.answer, val: i }));
  }
  if (p.type === 'num' || p.type === 'expr') {
    const w = wrongsFor(p.answer, p.type, p); if (w.length < 2) return null;
    const lab = v => `${p.pre ? p.pre + ' ' : ''}${showVal(v)}${unitOf(p.unit)}`;
    return rnd([{ v: first(p.answer), ok: true }, ...w.map(v => ({ v, ok: false }))]).map(o => ({ label: lab(o.v), ok: o.ok, val: o.v }));
  }
  if (p.type === 'fields' && p.fields.length <= 3) {
    const right = p.fields.map(f => String(first(f.answer))), sets = [];
    const add = s => { if (p.anyOrder && [...s].sort().join() === [...right].sort().join()) return; if (s.some((v, i) => v !== right[i]) && !sets.some(t => t.every((v, i) => v === s[i]))) sets.push(s); };
    (p.wrongSets || []).forEach(add); // 2つの解などの、よくあるまちがいの組
    if (p.fields.length === 2 && right[0] !== right[1] && p.fields[0].kind === p.fields[1].kind && isWrong(right[1], p.fields[0].answer, p.fields[0].kind, p)) add([right[1], right[0]]);
    for (let i = p.fields.length - 1; i >= 0; i--) wrongsFor(p.fields[i].answer, p.fields[i].kind, { ...p, wrongs: null }, 2).slice(0, sets.length ? 1 : 2).forEach(w => add(right.map((v, k) => k === i ? w : v)));
    if (sets.length < 2) return null;
    const lab = s => p.fields.map((f, i) => `${f.pre} ${showVal(s[i])}${unitOf(f.unit)}`).join('、　');
    return rnd([{ s: right, ok: true }, ...sets.slice(0, 2).map(s => ({ s, ok: false }))]).map(o => ({ label: lab(o.s), ok: o.ok, val: o.s.join('|') }));
  }
  return null;
}

// ===== いっしょにとく：小さな問い =====
// → [{ q, options:[…], answer } または { info }]。p.guide = [[問い, 正解, まちがい, …] または '説明', …] があればそれを使う（選択肢はまぜて出す）
const RESULT = /(＝|→)\s*(\{?[−＋]?\d+(?:\.\d+)?(?:\/\d+\})?)(?![\d.]*(?:<i>|[a-zA-Zπ^×÷/{(（:：]))([^＝→ぁ-ん]{0,8})$/;
export function guideSteps(p) {
  if (p.guide) return p.guide.map(g => { if (typeof g === 'string') return { info: g }; const [q, right, ...w] = g, options = shuffle([right, ...w]); return { q: q.replace('□', '<span class="box">□</span>'), options, answer: options.indexOf(right) }; });
  const parts = p.explain.flatMap(splitSentences).flatMap(l => {
    // 「A → B → C」は、矢印ごとに分ける
    const s = []; let cur = '', d = 0;
    for (const c of l) { if ('（(「{'.includes(c)) d++; else if ('）)」}'.includes(c)) d--; if (c === '→' && d <= 0 && cur.trim() && !/<[^>]*$/.test(cur) && (cur.match(/<\w/g) || []).length === (cur.match(/<\//g) || []).length) { s.push(cur.trim()); cur = c; } else cur += c; }
    s.push(cur.trim()); return s.filter(x => x && x !== '→');
  });
  const steps = parts.map(t => {
    const m = t.match(RESULT);
    // 右側がただの数で、計算や言葉から出た結果のときだけ □ にする
    const left = m && t.slice(0, m.index).replace(/<[^>]+>/g, '').split(/[＝→、：　]/).pop();
    if (!m || (/[a-zπ]/.test(left) && !/(^|[^0-9a-zπ）)])[−]?\d*[a-z]$/.test(' ' + left))) return { info: t };
    const raw = m[2].replace(/[{}]/g, '').replace(/−/g, '-').replace(/＋/g, '+');
    if (!parseRational(raw) || (m[2][0] === '{') !== /\}$/.test(m[2])) return { info: t };
    const w = wrongsFor(raw, 'num', { q: t, sign: /^\+/.test(raw) }); if (w.length < 2) return { info: t };
    const at = m.index + m[0].indexOf(m[2], 1), opts = shuffle([raw, ...w]);
    return { q: t.slice(0, at) + '<span class="box">□</span>' + t.slice(at + m[2].length), options: opts.map(showVal), answer: opts.indexOf(raw) };
  });
  // 説明のあとに「→ 〜」の説明が続くときは、1つにする
  for (let i = steps.length - 1; i > 0; i--) if (steps[i].info && steps[i - 1].info && steps[i].info[0] === '→') { steps[i - 1].info += ' ' + steps[i].info; steps.splice(i, 1); }
  // 「＝□」だけの行は、前の式とつなげる
  for (let i = steps.length - 1; i > 0; i--) if (steps[i].q?.startsWith('＝') && steps[i - 1].info) { steps[i].q = steps[i - 1].info + steps[i].q; steps.splice(i - 1, 1); }
  // 4つまでにする：続いている説明は1つにまとめる
  while (steps.length > 4) {
    let i = steps.findIndex((s, k) => s.info && steps[k + 1]?.info);
    if (i >= 0) { steps[i].info += '<br>' + steps[i + 1].info; steps.splice(i + 1, 1); continue; }
    i = steps.findIndex(s => s.options);
    steps[i] = { info: steps[i].q.replace('<span class="box">□</span>', steps[i].options[steps[i].answer]) };
  }
  return steps;
}

// 出す問題：練習は最初の3問。本番ははじめは最初の5問、クリア後は5問を選びなおす
export const easyPractice = l => l.slice(0, EASY_PRACTICE);
export const easyMain = (l, cleared) => l.length <= EASY_MAIN ? l : cleared ? shuffle(l.map((_, i) => i)).slice(0, EASY_MAIN).sort((a, b) => a - b).map(i => l[i]) : l.slice(0, EASY_MAIN);
