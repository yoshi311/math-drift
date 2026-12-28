// 中3「全国決戦編」の登場人物と話
export const CHARS = {
  hayate: { name: '葉山 ハヤテ', color: '#5fd0ff', role: 'FUJI SKY RACING',
    look: { hair: 'messy', hairC: '#6fc4e8', eye: 'normal', eyeC: '#3aa06a', outfit: 'suitopen', c1: '#1c4a6a', c2: '#e8f4fa', patch: 'SKY', acc: [], rim: '#5fd0ff' } },
  shiranui: { name: '不知火 レイ', color: '#ff6a3d', role: 'SUZUKA FLAME',
    look: { hair: 'long', hairC: '#241a20', gender: 'f', eye: 'sharp', eyeC: '#a03028', outfit: 'suitopen', c1: '#2a1214', c2: '#ff6a3d', patch: 'FLM', acc: [], inner: '#140c0e', rim: '#ff6a3d' } },
};

export const SCENES = {
  'g3-c1-intro': { title: 'STAGE 1　全国への第一歩', bg: 'pass-night', lines: [
    ['nar', '全国決戦。北から南まで、8人の代表と戦う大会が始まった。'],
    ['mc', 'さあ開幕戦！　舞台は富士スピードウェイ、相手は葉山ハヤテだーっ！'],
    ['hayate', 'よろしくっ！　オレ、長い直線が大好きなんだ。計算もスピード勝負でいこう！', 'smile'],
    ['mio', 'パネルの面積をすばやく出すには、展開と因数分解だね。', 'smile'],
    ['me', '式を広げて、まとめて、形を読む。順番にやれば大丈夫だ！', 'serious'],
  ] },
  'g3-c1-outro': { title: 'STAGE 1 CLEAR', bg: 'pass-night', lines: [
    ['hayate', 'まいった！　式の形を見ただけで、答えの道すじがわかるんだな。', 'surprise'],
    ['hayate', 'そうだ。SHADOWの車を、鈴鹿で見たって人がいたよ。気をつけて！', 'serious'],
    ['gen', 'あいつらも「最後のノート」をねらってるんだ。急ぐぞ！', 'serious'],
  ] },
  'g3-c2-intro': { title: 'STAGE 2　鈴鹿の炎', bg: 'pass-night', lines: [
    ['shiranui', '不知火レイ。鈴鹿では、だいたいの数で走る人から消えていくわ。', 'serious'],
    ['me', '2乗して2になる数……。1.4 でも 1.5 でも、ぴったりにならない。'],
    ['mio', 'だから √ を使うんだよ。√2 と書けば、ぴったりの長さになる！', 'smile'],
    ['kaito', 'ごまかしのない数で走れ。それが鈴鹿だ。', 'serious'],
  ] },
  'g3-c2-outro': { title: 'STAGE 2 CLEAR', bg: 'pass-night', lines: [
    ['shiranui', '……正確ね。1ミリのごまかしもない走りだった。', 'smile'],
    ['shiranui', 'SHADOWのゼロが、ここに来たわ。「ノートの答えは√の先にある」と言っていた。', 'serious'],
    ['me', 'じいちゃんのノートと、√……？　次のコースで確かめよう。', 'serious'],
    ['nar', '全国決戦は続く。次のステージは、ただいま準備中。'],
  ] },
};
