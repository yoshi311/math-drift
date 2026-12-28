// ふりがな：HTML の文字の部分だけを見て、漢字に <ruby> をつける
import { FURIGANA } from '../data/furigana.js';

const DICT = new Map(FURIGANA.split(' ').map(e => { const i = e.indexOf(':'); return [e.slice(0, i), e.slice(i + 1)]; }));
const MAX = Math.max(...[...DICT.keys()].map(k => k.length));
const HEAD = new Set([...DICT.keys()].map(k => k[0]));
const KANJI = /[一-龥々]/;

// 数字のあとにつく語（音が変わるもの）
const last = s => { const m = s.match(/(\d+)(?:\.\d+)? ?$/); return m ? m[1].slice(-1) : null; };
const COUNT = {
  本: d => '1680'.includes(d) ? 'ぽん' : d === '3' ? 'ぼん' : 'ほん',
  分: d => '134680'.includes(d) ? 'ぷん' : 'ふん',
  人: () => 'にん', 日: () => 'にち', 枚: () => 'まい', 台: () => 'だい', 個: () => 'こ', 回: () => 'かい', 周: () => 'しゅう', 倍: () => 'ばい', 度: () => 'ど', 月: () => 'がつ', 年: () => 'ねん',
  次: () => 'じ', 目: () => 'め', 点: () => 'てん', 組: () => 'くみ', 割: () => 'わり', 脚: () => 'きゃく', 杯: d => '1680'.includes(d) ? 'ぱい' : d === '3' ? 'ばい' : 'はい', 字: () => 'じ', 辺: () => 'へん', 角: () => 'かく', 時: () => 'じ', 列: () => 'れつ', 階: () => 'かい', 人分: () => 'にんぶん',
};

// 語と読みを、漢字のところだけの対に分ける（取り消す/とりけす → 取(と)り消(け)す）
const CACHE = new Map();
function align(word, yomi) {
  const key = word + ':' + yomi; if (CACHE.has(key)) return CACHE.get(key);
  const parts = word.match(/[一-龥々]+|[^一-龥々]+/g);
  const m = yomi.match(new RegExp('^' + parts.map(p => KANJI.test(p) ? '(.+?)' : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('') + '$'));
  let i = 1; const r = m ? parts.map(p => KANJI.test(p) ? `<ruby>${p}<rt>${m[i++]}</rt></ruby>` : p).join('') : `<ruby>${word}<rt>${yomi}</rt></ruby>`;
  CACHE.set(key, r); return r;
}

// 前後の文字で読みが変わる1字。[字, 前の文字, 後ろの文字, 読み]
const CTX = [
  ['上', /[一-龥ァ-ヶーA-Za-z]$/, /^(?![がげ昇])/, 'じょう'], ['中', /[一-龥ァ-ヶー]$/, /^/, 'ちゅう'], ['間', /[A-Z]$/, /^/, 'かん'],
  ['車', /[A-Za-z]$/, /^/, 'しゃ'], ['形', /[ァ-ヶー]$/, /^/, 'がた'], ['人', /[a-z] ?$/, /^/, 'にん'], ['人', /[一-龥]$/, /^/, 'にん'],
  ['位', /\d$/, /^/, 'い'], ['後', /[分秒間周年月日]$/, /^/, 'ご'], ['方', /[きしちにびみりえけせてべめれ]$/, /^/, 'かた'],
  ['表', /（$/, /^）/, 'ひょう'], ['表', /とも$/, /^は/, 'おもて'],
  ['表', /[がはもと裏、・（枚回→]$|^$/, /^[がにとかも裏・、）な]/, 'おもて'], ['表', /[も枚]$/, /^[ ：＝）]/, 'おもて'], ['表', /^/, /^\d枚/, 'おもて'], ['裏', /^/, /^/, 'うら'], ['表', /[裏表]$/, /^/, 'おもて'], ['表', /^/, /^(と裏|裏|・裏|が出|か裏)/, 'おもて'],
  ['数', /[一-龥ァ-ヶー]$/, /^/, 'すう'], ['値', /[一-龥ァ-ヶーれ]$/, /^/, 'ち'],
];
// 数字ごと読みが変わる語
const WHOLE = { '1人': 'ひとり', '2人': 'ふたり', '2日': 'ふつか', '3日': 'みっか', '4日': 'よっか', '5日': 'いつか', '6日': 'むいか', '7日': 'なのか', '8日': 'ようか', '9日': 'ここのか', '10日': 'とおか' };

// prev：この文字列の直前にある文字（タグをまたいで「3<b>本</b>」のようなとき用）
export function rubyText(s, prev = '') {
  let out = '', i = 0;
  while (i < s.length) {
    const before = prev + s.slice(0, i), d = last(before);
    const wh = !/[\d.]$/.test(before) && s.slice(i).match(/^(\d+)[人日]/);
    if (wh && WHOLE[wh[0]]) { out += `<ruby>${wh[0]}<rt>${WHOLE[wh[0]]}</rt></ruby>`; i += wh[0].length; if (/[分間後目]/.test(s[i] || '')) { out += `<ruby>${s[i]}<rt>${{ 分: 'ぶん', 間: 'かん', 後: 'ご', 目: 'め' }[s[i]]}</rt></ruby>`; i++; } continue; }
    if (d !== null && COUNT[s[i]] && !(s[i] === '分' && s[i + 1] === 'の')) {
      // 「3本」「5分後」など。続きが長い語（分数・人数など）でも、数字の直後なら数える語とみる
      out += `<ruby>${s[i]}<rt>${COUNT[s[i]](d)}</rt></ruby>`; i++; 
      if (/[後前間分目]/.test(s[i] || '') || (s[i] === '引' && s[i - 1] === '割')) { const c = s[i]; out += `<ruby>${c}<rt>${{ 後: 'ご', 前: 'まえ', 間: 'かん', 分: 'ぶん', 目: 'め', 引: 'びき' }[c]}</rt></ruby>`; i++; }
      continue;
    }
    if (HEAD.has(s[i])) {
      let hit = null;
      for (let n = Math.min(MAX, s.length - i); n > 0; n--) { const w = s.slice(i, i + n); if (DICT.has(w)) { hit = w; break; } }
      const cx = (!hit || hit.length === 1) && CTX.find(([c, a, b]) => c === s[i] && a.test(before) && b.test(s.slice(i + 1)));
      if (cx) { out += `<ruby>${s[i]}<rt>${cx[3]}</rt></ruby>`; i++; continue; }
      if (hit) { out += align(hit, DICT.get(hit)); i += hit.length; continue; }
    }
    out += s[i++];
  }
  return out;
}

export function rubyHTML(html, onText = null) {
  let prev = '';
  return html.split(/(<[^>]+>|&[a-z#0-9]+;)/).map((seg, i) => {
    if (i % 2) { if (/^<(br|div|td|th|p)/.test(seg)) prev = ''; return seg; }
    const r = onText ? onText(seg, prev) : rubyText(seg, prev);
    if (seg) prev = (prev + seg).slice(-12);
    return r;
  }).join('');
}

// 検査用：ふりがながつかない漢字が残っていないか
export const uncovered = html => (rubyHTML(html).replace(/<ruby>.*?<\/ruby>/g, ' ').replace(/<[^>]+>/g, '').match(/[一-龥々]+/g) || []);
