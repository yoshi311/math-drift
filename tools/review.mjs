// 見直しが終わった章の、文の長さ・1行1計算・小さな問いの検査。validate.mjs から呼ぶ
import { splitSentences, splitQuestion, isWrong } from '../js/easy.js';
export const DONE = ['g1-c1', 'g1-c2', 'g1-c3', 'g1-c4', 'g1-c5', 'g1-c6', 'g1-c7', 'g2-c1', 'g2-c2','g2-c3','g2-c4','g2-c5','g2-c6','g2-c7','g3-c1','g3-c2','g3-c3','g3-c4'];
export const MAXLEN = 40;
export const plain = s => String(s).replace(/&lt;/g, '＜').replace(/&gt;/g, '＞').replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '');
export const len = s => plain(s).replace(/[{}\s]/g, '').length;
// 数だけの式を計算する（計算できなければ null）
export function calc(src) {
  let s = plain(src).replace(/[\s　]/g, '').replace(/([\d)}])π/g, '$1×π').replace(/√\[([^\]]*)\]/g, '√($1)').replace(/([\d)}])√/g, '$1×√');
  if (!s || !/\d/.test(s) || !/^[\d.＋−×÷()（）{}\/^π√]+$/.test(s)) return null;
  s = s.replace(/（/g, '(').replace(/）/g, ')').replace(/\{/g, '((').replace(/\}/g, '))').replace(/＋/g, '+').replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/').replace(/π/g, Math.PI).replace(/(\)\))(?=[\d(])/g, '$1*');
  s = s.replace(/\(\(([^()]*)\/([^()/]*)\)\)/g, '(($1)/($2))');
  s = s.replace(/(\((?:[^()]|\([^()]*\))*\)|\d+(?:\.\d+)?)\^(\d+)/g, 'Math.pow($1,$2)');
  s = s.replace(/√(\d+(?:\.\d+)?)/g, 'Math.sqrt($1)').replace(/√\(/g, 'Math.sqrt(');
  try { const v = Function('return ' + s.replace(/--/g, '- -').replace(/\+\+/g, '+ +'))(); return Number.isFinite(v) ? v : null; } catch { return null; }
}
// 「A＝B＝C」の左右が同じ値か
export function badEq(line) {
  for (const part of plain(line).split(/[、。→：\n　？]/)) {
    // 単位がどれも同じときだけ、単位をとってくらべる（100cm＝1m はくらべない）
    const U = /(mm|cm|km|m|L|°)([²³]?)$/, sides = part.split('＝').map(x => x.trim());
    const same = new Set(sides.map(x => (x.match(U) || [''])[0]).filter(Boolean)).size === 1;
    const v = sides.map(x => calc(same ? x.replace(U, '') : x));
    for (let i = 1; i < v.length; i++) if (v[i] != null && v[i - 1] != null && Math.abs(v[i] - v[i - 1]) > 1e-9) return part;
  }
  return null;
}
export function review(p, err, done) {
  for (const l of p.explain) { const b = badEq(l); if (b) err(p.id, '計算が合わない: ' + b); }
  for (const w of p.wrongs || []) if (!isWrong(w, p.answer, p.type, p)) err(p.id, 'wrongs に正解か読めない式: ' + w);
  if (p.guide) {
    if (!p.guide.length || p.guide.length > 4) err(p.id, 'guide は1〜4個');
    if (!p.guide.some(Array.isArray)) err(p.id, 'guide に問いがない');
    for (const g of p.guide) {
      const t = Array.isArray(g) ? g[0] : g; if (len(t) > MAXLEN + 10) err(p.id, 'guide が長い: ' + t);
      if (!Array.isArray(g)) { const b = badEq(g); if (b) err(p.id, 'guide の計算: ' + b); continue; }
      const [q, right, ...w] = g; if (w.length < 1 || new Set(g.slice(1)).size !== g.length - 1) err(p.id, 'guide の選択肢: ' + q);
      if (!/[□？]/.test(q)) err(p.id, 'guide に □ も ？ もない: ' + q);
      if (q.includes('□')) { const b = badEq(q.replace('□', right)); if (b) err(p.id, 'guide の答えがちがう: ' + b); for (const x of w) { const f = q.replace('□', x); if (calc(x) != null && calc(x) === calc(right)) err(p.id, 'guide の選択肢が同じ値: ' + f); } }
    }
  }
  if (!done) return;
  for (const s of splitSentences(p.q)) if (len(s) > MAXLEN) err(p.id, `文が長い(${len(s)}): ` + plain(s));
  if (splitQuestion(p.q).ask.length > 2) err(p.id, '問いのあとに文が続く: ' + plain(p.q));
  for (const l of p.explain) { if (len(l) > MAXLEN) err(p.id, `解説が長い(${len(l)}): ` + plain(l)); if (plain(l).split(/[、。]/).filter(x => x.includes('＝') && /[×÷＋−]/.test(x)).length > 1) err(p.id, '1行に計算が2つ: ' + plain(l)); }
}
