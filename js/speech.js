// 読み上げ：数式を日本語の読みに直して、端末の声で読む
const KANA = { a: 'エー', b: 'ビー', c: 'シー', d: 'ディー', e: 'イー', f: 'エフ', g: 'ジー', h: 'エイチ', i: 'アイ', k: 'ケー', l: 'エル', m: 'エム', n: 'エヌ', p: 'ピー', q: 'キュー', r: 'アール', s: 'エス', t: 'ティー', u: 'ユー', v: 'ブイ', w: 'ダブリュー', x: 'エックス', y: 'ワイ', z: 'ゼット', o: 'オー', j: 'ジェイ' };
const UNITS = [['km/h', 'キロメートル毎時'], ['km', 'キロメートル'], ['cm', 'センチメートル'], ['mm', 'ミリメートル'], ['kg', 'キログラム'], ['mL', 'ミリリットル'], ['kPa', 'キロパスカル'], ['rpm', '回転'], ['ps', '馬力'], ['GP', 'ジーピー'], ['L', 'リットル'], ['m', 'メートル'], ['g', 'グラム']];
const letters = s => [...s].map(c => KANA[c.toLowerCase()] || c).join('');

// 問題文などの元の書き方（{a/b}・x^2・HTML）を、読み上げる文にする
export function toSpeech(src) {
  let t = String(src ?? '').replace(/<br\s*\/?>/g, '。').replace(/<rt>.*?<\/rt>/g, '').replace(/□/g, 'しかく')
    .replace(/<[^>]+>/g, '').replace(/&lt;/g, '＜').replace(/&gt;/g, '＞').replace(/&amp;/g, '＆').replace(/-/g, '−').replace(/\+/g, '＋');
  // 単位（数字の後ろ、または空白をはさんだ文字の後ろ）。数字のすぐ後ろの m・g は、式の文字かもしれないので、後ろに演算記号があるときは読みかえない
  for (const [u, y] of UNITS) {
    const e = u.replace('/', '\\/');
    t = t.replace(new RegExp(`([0-9}）)] ?|[a-zπ] |何)${e}([²³]|\\^[23])?${u.length === 1 ? '(?![A-Za-z^²³/])' : '(?![A-Za-z])'}${u.length === 1 ? '(?![＋−×÷＝])' : ''}`, 'g'), (_, n, p) => n + (p ? (/[²2]/.test(p) ? '平方' : '立方') : '') + y);
  }
  t = t.replace(/√\[([^\]]*)\]/g, 'ルート $1').replace(/√/g, 'ルート').replace(/±/g, 'プラスマイナス').replace(/≒/g, ' およそ ').replace(/∽/g, ' 相似 ');
  t = t.replace(/\{([^{}]+?)\/([^{}]+?)\}/g, (_, a, b) => `${b} 分の ${a} `);
  t = t.replace(/\^\(([^()]+)\)/g, '^$1').replace(/²/g, '^2').replace(/³/g, '^3').replace(/([0-9a-zA-Zπℓ径）)く])\^([0-9]+|[a-z]|しかく)/g, '$1の$2乗 ');
  t = t.replace(/∠([A-Za-z]+)/g, (_, a) => '角' + letters(a)).replace(/△([A-Z]+)/g, (_, a) => '三角形' + letters(a)).replace(/▱([A-Z]+)/g, (_, a) => '平行四辺形' + letters(a));
  // 記号（−は、前に数や文字があれば「ひく」、なければ「マイナス」）
  t = t.replace(/([0-9a-zA-Zπ）)乗])\s*−/g, '$1 ひく ').replace(/−/g, 'マイナス').replace(/([0-9a-zA-Zπ）)乗])\s*＋/g, '$1 たす ').replace(/＋/g, 'プラス');
  t = t.replace(/×/g, ' かける ').replace(/÷/g, ' わる ').replace(/≦/g, ' 小なりイコール ').replace(/≧/g, ' 大なりイコール ').replace(/＜|</g, ' 小なり ').replace(/＞|>/g, ' 大なり ').replace(/≠/g, ' ノットイコール ').replace(/[＝=]/g, ' イコール ');
  t = t.replace(/∥|\/\//g, ' 平行 ').replace(/⊥/g, ' 垂直 ').replace(/≡/g, ' 合同 ').replace(/([0-9a-zA-Z])\s*[:：]\s*(?=[0-9a-zA-Z])/g, '$1 たい ').replace(/π/g, 'パイ').replace(/ℓ/g, 'エル').replace(/∠/g, '角').replace(/△/g, '三角').replace(/[{}]/g, ' ').replace(/℃/g, '度').replace(/°/g, '度').replace(/[％%]/g, 'パーセント');
  t = t.replace(/[→⇒]/g, '、').replace(/[{}]/g, ' ').replace(/[（）()「」『』【】]/g, ' ').replace(/[・…]/g, '、');
  // 式の中の文字。車の型（R32・AE86 など）はそのまま
  t = t.replace(/(?<![A-Za-z])[A-Z]+[0-9]+[A-Z0-9]*|[A-Za-z]+/g, w => /[0-9]/.test(w) ? w : w.length <= 3 && (w === w.toLowerCase() || w.length <= 2) ? letters(w) : w);
  return t.replace(/\s+/g, ' ').replace(/ ?、 ?/g, '、').replace(/ ?。 ?/g, '。').replace(/、+。/g, '。').replace(/^[、。\s]+/, '').trim();
}

export const canSpeak = () => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
let gen = 0, marked = null;
const mark = el => { if (marked) marked.classList.remove('reading'); marked = el || null; if (marked) marked.classList.add('reading'); };
export function stopSpeech() { gen++; mark(null); if (canSpeak()) speechSynthesis.cancel(); }

// items: [{ text, el }]。読んでいるところの el に印（reading）をつける。もう一度押すと止まる
let last = null;
export function speak(items, key = null) {
  if (!canSpeak()) return false;
  const same = key && key === last && speechSynthesis.speaking;
  stopSpeech(); last = key;
  if (same) return false;
  const me = gen, voice = speechSynthesis.getVoices().find(v => /^ja/i.test(v.lang));
  items.filter(i => i.text).forEach((it, n, arr) => {
    const u = new SpeechSynthesisUtterance(toSpeech(it.text));
    u.lang = 'ja-JP'; u.rate = .9; if (voice) u.voice = voice;
    u.onstart = () => { if (me === gen) mark(it.el); };
    u.onend = () => { if (me === gen && n === arr.length - 1) mark(null); };
    speechSynthesis.speak(u);
  });
  return true;
}
