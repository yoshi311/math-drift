// 中3の問題を作る部品
import { area } from '../../../js/figs.js';
export const D = s => String(s).replace(/-/g, '−').replace(/\+/g, '＋').replace(/\*/g, '×'); // 半角の式 → 表示用
export const sg = n => (n < 0 ? '-' : '+') + Math.abs(n);
export const par = n => n < 0 ? `(−${-n})` : String(n);
const cx = (c, v) => (c < 0 ? '-' : '+') + (Math.abs(c) === 1 ? '' : Math.abs(c)) + v;
export const P2 = (p, q, v = 'x') => `${v}^2` + (p ? cx(p, v) : '') + (q ? sg(q) : ''); // x^2＋px＋q
// 選択肢：正解と、ちがう値の2つ
export const pick = (right, ...ws) => [right, ...[...new Set(ws.map(String))].filter(w => w !== String(right)).slice(0, 2)].map(D);
// 文字を斜体にする（分数の中と、cm などの単位はそのまま）
const it = s => typeof s !== 'string' ? s : s.split(/(\{[^{}]*\}|<[^>]+>)/).map((t, i) => i % 2 ? t : t.replace(/(?<![A-Za-z])([abcdnxy]{1,3})(?![A-Za-z])/g, '<i>$1</i>')).join('');
const deep = v => Array.isArray(v) ? v.map(deep) : it(v);
// かっこの式は、途中で改行しない
const nw = s => s.replace(/\([^()ぁ-ん]{2,9}\)(\^\d)?/g, '<span class="nw">$&</span>');
// hideArea：展開の本番問題とバトルでは、面積図の中の答えをかくす
export function italic(ch, { hideArea = false } = {}) {
  if (hideArea) for (const p of [...ch.sections[0].steps.flatMap(t => t.main), ...ch.battle]) if (p.fig) p.fig = p.fig.replace(/(<text[^>]*font-size="18"[^>]*>)(?:(?!<\/text>).)*<\/text>/g, '');
  const pr = p => { p.q = nw(it(p.q)); p.explain = deep(p.explain); for (const k of ['options', 'items', 'guide', 'hint', 'pre']) if (p[k]) p[k] = deep(p[k]); (p.fields || []).forEach(f => { f.pre = it(f.pre).replace(/<i><i>|<\/i><\/i>/g, m => m.slice(0, m.length / 2)); }); };
  for (const s of ch.sections) for (const t of s.steps) { t.hint = it(t.hint); t.brief.forEach(b => { b.h = it(b.h); b.b = it(b.b); if (b.ex) b.ex = it(b.ex); }); [...t.practice, ...t.main].forEach(pr); }
  ch.battle.forEach(pr); return ch;
}
// たて(x＋a)、横(x＋b) の面積図
export const box = (a, b, full) => area({ cols: [['<i>x</i>', 5], [b, 2]], rows: [['<i>x</i>', 5], [a, 2]], cells: full ? [['<i>x</i>²', `${b}<i>x</i>`], [`${a}<i>x</i>`, a * b]] : [] });
