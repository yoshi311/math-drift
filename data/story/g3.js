// 中3「全国決戦編」の登場人物と話
export const CHARS = {
  hayate: { name: '葉山 ハヤテ', color: '#5fd0ff', role: 'FUJI SKY RACING',
    look: { hair: 'messy', hairC: '#6fc4e8', eye: 'normal', eyeC: '#3aa06a', outfit: 'suitopen', c1: '#1c4a6a', c2: '#e8f4fa', patch: 'SKY', acc: [], rim: '#5fd0ff' } },
  shiranui: { name: '不知火 レイ', color: '#ff6a3d', role: 'SUZUKA FLAME',
    look: { hair: 'long', hairC: '#241a20', gender: 'f', eye: 'sharp', eyeC: '#a03028', outfit: 'suitopen', c1: '#2a1214', c2: '#ff6a3d', patch: 'FLM', acc: [], inner: '#140c0e', rim: '#ff6a3d' } },
  todoroki: { name: '轟 ダイチ', color: '#ff8c2e', role: 'SUGO MOUNTAIN CREW',
    look: { hair: 'messy', hairC: '#4a3222', eye: 'normal', eyeC: '#8a5a2a', outfit: 'suitopen', c1: '#5a2c0c', c2: '#ff8c2e', patch: 'SMC', acc: [], rim: '#ff8c2e' } },
  shiranami: { name: '白波 ソウ', color: '#52d6a0', role: 'AUTOPOLIS CLASSICS',
    look: { hair: 'long', hairC: '#7a9a88', eye: 'sharp', eyeC: '#3a8a5a', outfit: 'ma1', c1: '#143024', c2: '#52d6a0', patch: 'APC', acc: [], rim: '#52d6a0' } },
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
    ['nar', '次は東北。山のサーキットへ。'],
  ] },

  'g3-c3-intro': { title: 'STAGE 3　山の力持ち', bg: 'pass-night', lines: [
    ['todoroki', 'オレは轟ダイチ！　山道できたえた足まわり、見せてやるぞ！', 'smile'],
    ['gen', 'コースは上って下る。止まりたい場所から、逆に速さを決めるんだ。', 'serious'],
    ['me', '止まる距離はわかっている。わからないのは速さ……。x とおけば、式になる！'],
    ['mio', 'x^2 が入った方程式だね。答えは2つ出るけど、合うのはどっちかな？', 'smile'],
  ] },
  'g3-c3-outro': { title: 'STAGE 3 CLEAR', bg: 'pass-night', lines: [
    ['todoroki', 'がっはっは！　答えが2つあっても、ちゃんと選べるとはな！', 'smile'],
    ['todoroki', '九州に、じいさんの昔の仲間がいる。古いZに乗った、物静かな男だ。', 'normal'],
    ['kaito', 'ノートの手がかりかもしれないな。行くぞ。', 'serious'],
  ] },
  'g3-c4-intro': { title: 'STAGE 4　曲線の美学', bg: 'pass-night', lines: [
    ['shiranami', '白波ソウです。私の父は、鷹宮源一郎さんの整備を手伝っていました。', 'normal'],
    ['shiranami', '速さが2倍になると、止まる距離は4倍。この曲線を知らない人は、必ず飛び出します。', 'serious'],
    ['me', '2乗に比例する関数……。グラフにすれば、ブレーキの場所が見える！', 'serious'],
    ['mio', 'まっすぐじゃなくて、だんだん急になる曲線だよ。気をつけて！'],
  ] },
  'g3-c4-outro': { title: 'STAGE 4 CLEAR', bg: 'pass-night', lines: [
    ['shiranami', 'お見事です。止まる場所まで、すべて計算していましたね。', 'smile'],
    ['shiranami', '父の工具箱に、ノートの1ページがありました。同じ形の車が、大きさを変えて並んだ絵です。', 'serious'],
    ['me', '同じ形で、大きさがちがう……。次の手がかりは「相似」だ！', 'smile'],
    ['nar', '全国決戦は続く。次のステージは、ただいま準備中。'],
  ] },
};
