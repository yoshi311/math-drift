// やさしいモードの部品の検査：node tools/easy-test.mjs（--show で中身を見る）
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.window = { addEventListener() {}, dispatchEvent() {} };
globalThis.document = { addEventListener() {}, querySelector() {} };
globalThis.CustomEvent = class { constructor(n) { this.type = n; } };
const { problems, steps } = await import('../data/curriculum/index.js');
const { toSpeech } = await import('../js/speech.js');
const { uncovered, rubyText } = await import('../js/ruby.js');
const { GLOSSARY } = await import('../data/glossary.js');
const E = await import('../js/easy.js');
const { gradeValue, fmt } = await import('../js/mathfmt.js');
const show = process.argv.includes('--show');
let ng = 0; const bad = (...a) => { ng++; if (ng < 60) console.log('NG', ...a); };

// 読み上げ
for (const [src, want] of [
  ['−3', 'マイナス3'], ['5−3', '5 ひく 3'], ['(−3)＋5', 'マイナス3 たす 5'], ['{2/3}', '3 分の 2'], ['x^2', 'エックスの2乗'], ['−{1/2}x', 'マイナス2 分の 1 エックス'],
  ['3x−5＝7', '3エックス ひく 5 イコール 7'], ['12cm^2', '12平方センチメートル'], ['80km/h', '80キロメートル毎時'], ['∠ABC＝60°', '角エービーシー イコール 60度'], ['2 : 3', '2 たい 3'],
  ['R32とAE86', 'R32とAE86'], ['<span class="box">x＋y＝8<br>x−y＝2</span> を解こう。', 'エックス たす ワイ イコール 8。エックス ひく ワイ イコール 2 を解こう。'], ['5m＋3', '5エム たす 3'], ['高さは5mです。', '高さは5メートルです。'], ['x ≦ 5', 'エックス 小なりイコール 5'], ['□に入る数は？', 'しかくに入る数は？'], ['2a×3b', '2エー かける 3ビー'], ['y L 入る', 'ワイ リットル 入る'],
]) { const got = toSpeech(src); if (got !== want) bad('speech', src, '→', got, '｜', want); }
// ふりがな
const plain = s => rubyText(s).replace(/<ruby>(.*?)<rt>(.*?)<\/rt><\/ruby>/g, '$2');
for (const [s, w] of [['3本', '3ぼん'], ['6本', '6ぽん'], ['30分前', '30ぷんまえ'], ['1人', 'ひとり'], ['12人', '12にん'], ['負の数', 'ふのすう'], ['絶対値', 'ぜったいち'], ['取り消す', 'とりけす'], ['二等辺三角形', 'にとうへんさんかくけい'], ['表が出る', 'おもてがでる'], ['次の表', 'つぎのひょう'], ['空欄', 'くうらん'], ['コース上', 'コースじょう']]) if (plain(s) !== w) bad('ruby', s, plain(s), w);

const texts = new Set(); const add = (...a) => a.flat().forEach(x => x && texts.add(String(x)));
Object.values(problems).forEach(p => add(p.q, p.explain, p.options, p.items, p.hint, (p.fields || []).flatMap(f => [f.pre, f.unit]), p.unit, p.pre, (p.guide || []).flat()));
Object.values(steps).forEach(s => { add(s.title, s.hint); s.brief.forEach(b => add(b.h, b.b, b.ex)); });
GLOSSARY.forEach(g => add(g));
const un = {}; texts.forEach(t => uncovered(fmt(t)).forEach(k => un[k] = (un[k] || 0) + 1));
if (Object.keys(un).length) bad('ふりがなのない漢字', un);
texts.forEach(t => { const s = toSpeech(t); if (/[{}^<>＝×÷−→∠△]|undefined/.test(s)) bad('読めない記号', t, '→', s); });

let no3 = 0, tot = 0, blanks = 0, guided = 0; const maxAsk = [];
for (const p of Object.values(problems)) {
  const { lines, ask } = E.splitQuestion(p.q);
  const strip = s => s.replace(/<br\s*\/?>|\s/g, '');
  if (strip([...lines, ...ask].join('')).replace(/^計算しよう。(?=[（(−\d])|計算しよう。(?=[^。]*$)/, '') !== strip(p.q).replace(/計算しよう。(?=[^。]*$)/, '')) bad('文が欠けた', p.id);
  if (!/[？?。]|しよう|よう/.test(ask.join(''))) bad('問いが見つからない', p.id, p.q);
  maxAsk.push([ask.join('').replace(/<[^>]+>/g, '').length, p.id]);
  for (let k = 0; k < 3; k++) {
    if (p.type === 'order') break;
    const c = E.makeChoices(p); if (k === 0) tot++;
    if (!c) { if (k === 0) { no3++; if (show) console.log('3択なし', p.id, p.type, p.answer || p.fields?.map(f => f.answer).join(',')); } break; }
    if (c.length !== Math.min(3, p.options?.length || 3) || c.filter(x => x.ok).length !== 1) bad('3択の数', p.id, c);
    if (new Set(c.map(x => x.label)).size !== c.length) bad('同じ選択肢', p.id, c.map(x => x.label));
    if (p.type === 'num' || p.type === 'expr') c.forEach(x => { const g = gradeValue(String(x.val).replace(/<=/g, '≦').replace(/>=/g, '≧'), p.answer, p.type, p).ok; if (g !== x.ok) bad('採点とちがう', p.id, x); });
  }
  const g = E.guideSteps(p); if (!g.length || g.length > 4) bad('小さな問いの数', p.id, g.length);
  if (g.some(s => s.options)) guided++;
  g.forEach(s => { if (s.options) { blanks++; if (s.options.length < 2 || !(s.answer in s.options) || new Set(s.options).size !== s.options.length) bad('小さな問い', p.id, s); } });
  if (/undefined|NaN/.test(E.questionHTML(p))) bad('表示', p.id);
}
if (show) {
  const all = Object.values(problems);
  for (let i = 0; i < all.length; i += 37) { const p = all[i], q = E.splitQuestion(p.q); console.log('\n' + p.id, p.type, '\n  文', q.lines, '\n  問', q.ask, '\n  択', (E.makeChoices(p) || []).map(c => (c.ok ? '○' : '') + c.label).join(' ｜ '), '\n  元', p.explain, '\n  小', E.guideSteps(p).map(s => s.info ? '説明：' + s.info : s.q.replace(/<[^>]+>/g, '') + ' [' + s.options.join(', ') + '] ' + s.answer)); }
  console.log(maxAsk.sort((a, b) => b[0] - a[0]).slice(0, 12));
}
console.log(`3択 ${tot - no3}/${tot}問　計算の小さな問いがある問題 ${guided}/${Object.keys(problems).length}（全部で${blanks}個）　${ng ? 'NG ' + ng : 'ALL OK'}`);
process.exit(ng ? 1 : 0);
