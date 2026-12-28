// カスタムパーツ（GPで購入。購入済みパーツはどの車にも使える）
// finish（塗装の仕上げ）：solid＝ソリッド、metallic＝メタリック、pearl＝パール（見る角度で色が少し変わる）、matte＝つや消し
export const FINISH_NAME = { solid: 'ソリッド', metallic: 'メタリック', pearl: 'パール', matte: 'マット' };
export const COLORS = [
  { id: 'color-white', name: 'ホワイト', hex: '#f4f4f4', price: 0, finish: 'solid' },
  { id: 'color-black', name: 'ブラック', hex: '#141414', price: 0, finish: 'solid' },
  { id: 'color-red', name: 'レッド', hex: '#c8102e', price: 0, finish: 'solid' },
  { id: 'color-silver', name: 'シルバー', hex: '#b8bcc2', price: 150, finish: 'metallic' },
  { id: 'color-gunmetal', name: 'ガンメタ', hex: '#3a3f47', price: 250, finish: 'metallic' },
  { id: 'color-yellow', name: 'イエロー', hex: '#f5d300', price: 250, finish: 'solid' },
  { id: 'color-blue', name: 'ベイサイドブルー', hex: '#2f56b8', price: 300, finish: 'metallic' },
  { id: 'color-orange', name: 'オレンジ', hex: '#ff7a00', price: 300, finish: 'solid' },
  { id: 'color-wrblue', name: 'ラリーブルー', hex: '#1d3f9e', price: 400, finish: 'pearl' },
  { id: 'color-green', name: 'ミレニアムジェイド', hex: '#5f7d6a', price: 450, finish: 'pearl' },
  { id: 'color-pearl', name: 'パールホワイト', hex: '#fffdf5', price: 450, finish: 'pearl' },
  { id: 'color-purple', name: 'ミッドナイトパープル', hex: '#3b1d5a', price: 900, finish: 'pearl' },
  { id: 'color-neon', name: 'ネオンシアン', hex: '#00d5ee', price: 750, finish: 'solid' },
  { id: 'color-pink', name: 'ホットピンク', hex: '#ff3d8b', price: 600, finish: 'solid' },
  { id: 'color-gold', name: 'ゴールド', hex: '#c9a227', price: 1200, finish: 'metallic' },
  { id: 'color-mattegray', name: 'マットグレー', hex: '#5d626a', price: 900, finish: 'matte' },
  { id: 'color-matteblack', name: 'マットブラック', hex: '#1d1e21', price: 1050, finish: 'matte' },
  { id: 'color-custom', name: 'カスタムカラー（自由に調色）', hex: null, price: 2250 },
];

export const PARTS = {
  // 性能パーツ（見た目は変わらない。drop:'SR' は部品箱でしか出ない限定品）
  engine: [
    { id: 'engine-0', name: 'ノーマル', v: 0, price: 0, free: true },
    { id: 'engine-1', name: '吸排気チューン（エアクリ＋マフラー）', v: 1, price: 600 },
    { id: 'engine-2', name: 'ECUチューン（燃調・点火時期）', v: 2, price: 1350 },
    { id: 'engine-3', name: 'タービン交換', v: 3, price: 2700 },
    { id: 'engine-4', name: 'フルチューンエンジン', v: 4, drop: 'SR' },
  ],
  tire: [
    { id: 'tire-0', name: 'ノーマル', v: 0, price: 0, free: true },
    { id: 'tire-1', name: 'スポーツラジアル', v: 1, price: 450 },
    { id: 'tire-2', name: 'ハイグリップラジアル', v: 2, price: 1200 },
    { id: 'tire-3', name: 'Sタイヤ（競技用）', v: 3, drop: 'SR' },
  ],
  tone: [
    { id: 'tone-none', name: 'なし', v: false, price: 0, free: true },
    { id: 'tone-on', name: 'ツートン（下半分の色を変える）', v: true, price: 600 },
  ],
  wheel: [
    { id: 'wheel-stock', name: '純正', v: 'stock', price: 0 },
    { id: 'wheel-steel', name: 'スチール', v: 'steel', price: 0 },
    { id: 'wheel-mesh', name: 'メッシュ', v: 'mesh', price: 0 },
    { id: 'wheel-5spoke', name: '5本スポーク', v: '5spoke', price: 450 },
    { id: 'wheel-6spoke', name: '6本スポーク', v: '6spoke', price: 750 },
    { id: 'wheel-deep', name: '深リム', v: 'deep', price: 900 },
    { id: 'wheel-disc', name: 'エアロディスク', v: 'disc', price: 1200 },
  ],
  wcolor: [
    { id: 'wcolor-silver', name: 'シルバー', v: '#c9ced6', price: 0, free: true },
    { id: 'wcolor-black', name: 'ブラック', v: '#1d1f24', price: 250 },
    { id: 'wcolor-white', name: 'ホワイト', v: '#f2f2f2', price: 250 },
    { id: 'wcolor-bronze', name: 'ブロンズ', v: '#b8862b', price: 400 },
    { id: 'wcolor-gold', name: 'ゴールド', v: '#e2b33c', price: 450 },
    { id: 'wcolor-red', name: 'レッド', v: '#d0202e', price: 450 },
  ],
  inch: [
    { id: 'inch-14', name: '14インチ', v: 14, price: 0, free: true },
    { id: 'inch-15', name: '15インチ', v: 15, price: 0, free: true },
    { id: 'inch-16', name: '16インチ', v: 16, price: 300 },
    { id: 'inch-17', name: '17インチ', v: 17, price: 600 },
    { id: 'inch-18', name: '18インチ', v: 18, price: 1050 },
    { id: 'inch-19', name: '19インチ', v: 19, price: 1500 },
  ],
  susp: [
    { id: 'susp-stock', name: 'ノーマル（車高0）', v: [0, 0], price: 0, free: true },
    { id: 'susp-down', name: 'ダウンサス（−2まで）', v: [-2, 0], price: 450 },
    { id: 'susp-coil', name: '車高調（−5〜＋2）', v: [-5, 2], price: 1500 },
  ],
  lip: [
    { id: 'lip-0', name: 'なし', v: 0, price: 0, free: true },
    { id: 'lip-1', name: 'リップスポイラー', v: 1, price: 300 },
    { id: 'lip-2', name: 'フロントスポイラー', v: 2, price: 600 },
    { id: 'lip-3', name: 'カナード付きディフューザー', v: 3, price: 1050 },
  ],
  skirt: [
    { id: 'skirt-0', name: 'なし', v: 0, price: 0, free: true },
    { id: 'skirt-1', name: 'サイドステップ', v: 1, price: 450 },
    { id: 'skirt-2', name: 'ワイドサイドスカート', v: 2, price: 750 },
  ],
  wing: [
    { id: 'wing-0', name: 'なし', v: 0, price: 0, free: true },
    { id: 'wing-1', name: 'ダックテール', v: 1, price: 300 },
    { id: 'wing-2', name: 'リアウイング', v: 2, price: 750 },
    { id: 'wing-3', name: 'GTウイング', v: 3, price: 1500 },
  ],
  bonnet: [
    { id: 'bonnet-0', name: 'ノーマル', v: false, price: 0, free: true },
    { id: 'bonnet-1', name: 'カーボンボンネット', v: true, price: 900 },
  ],
  livery: [
    { id: 'livery-none', name: 'なし', v: 'none', price: 0, free: true },
    { id: 'livery-stripe', name: 'レーシングストライプ', v: 'stripe', price: 450 },
    { id: 'livery-line', name: 'サイドライン', v: 'line', price: 300 },
    { id: 'livery-slash', name: 'スラッシュ', v: 'slash', price: 600 },
    { id: 'livery-check', name: 'チェッカー', v: 'check', price: 900 },
    { id: 'livery-geo', name: 'ジオメトリック', v: 'geo', price: 1200 },
    { id: 'livery-ghost', name: 'GHOST LINE ステッカー', v: 'ghost', price: 600 },
    { id: 'livery-fire', name: 'ファイヤーパターン', v: 'fire', price: 1200 },
    { id: 'livery-shop', name: 'TAKAMIYA FACTORY ロゴ', v: 'shop', price: 750 },
  ],
  num: [
    { id: 'num-none', name: 'なし', v: false, price: 0, free: true },
    { id: 'livery-number', name: 'ゼッケン', v: true, price: 300 },
  ],
  fender: [
    { id: 'fender-0', name: 'なし', v: 0, price: 0, free: true },
    { id: 'fender-1', name: 'オーバーフェンダー（ボルト止め）', v: 1, price: 900 },
    { id: 'fender-2', name: 'ワイドボディ', v: 2, price: 2400 },
  ],
  tint: [
    { id: 'tint-0', name: 'なし', v: 0, price: 0, free: true },
    { id: 'tint-1', name: 'ライトスモーク', v: 1, price: 150 },
    { id: 'tint-2', name: 'ダークスモーク', v: 2, price: 300 },
  ],
  neon: [
    { id: 'neon-none', name: 'なし', v: null, price: 0, free: true },
    { id: 'neon-cyan', name: 'シアン', v: '#00e5ff', price: 750 },
    { id: 'neon-red', name: 'レッド', v: '#ff2d55', price: 750 },
    { id: 'neon-green', name: 'グリーン', v: '#2bff88', price: 750 },
    { id: 'neon-purple', name: 'パープル', v: '#b26bff', price: 900 },
  ],
};

// デザイン・ゼッケンに使える色（無料）
export const INK = ['#ffffff', '#111111', '#e0202e', '#ff7a00', '#ffd400', '#1fae54', '#00d5ee', '#2456d6', '#7a3bd1', '#ff3d8b', '#c9a227', '#9aa1aa'];

export const PART_LABELS = {
  engine: 'エンジン', tire: 'タイヤ', color: 'ボディカラー', tone: 'ツートン', wheel: 'ホイール', wcolor: 'ホイール色', inch: 'インチ', susp: 'サスペンション',
  lip: 'フロントエアロ', skirt: 'サイドエアロ', wing: 'リアウイング', fender: 'フェンダー', bonnet: 'ボンネット', livery: 'デザイン', num: 'ゼッケン', tint: 'ガラス', neon: 'アンダーネオン',
};

// パーツによる性能ボーナス（バトルで効く：POWER＝前に出る／GRIP＝ミスをカバー／AERO＝スタート時のコンボ）
export const PART_BONUS = {
  'engine-1': { power: 5 }, 'engine-2': { power: 10 }, 'engine-3': { power: 18 }, 'engine-4': { power: 28 },
  'tire-1': { grip: 5 }, 'tire-2': { grip: 10 }, 'tire-3': { grip: 18 },
  'lip-1': { aero: 3 }, 'lip-2': { aero: 6 }, 'lip-3': { aero: 10 },
  'skirt-1': { aero: 3 }, 'skirt-2': { aero: 5 },
  'wing-1': { aero: 3 }, 'wing-2': { aero: 8 }, 'wing-3': { aero: 14 },
  'fender-1': { grip: 5 }, 'fender-2': { grip: 9 },
  'bonnet-1': { power: 3, grip: 2 },
  'susp-down': { grip: 4 }, 'susp-coil': { grip: 10 },
  'inch-16': { grip: 2 }, 'inch-17': { grip: 4 }, 'inch-18': { grip: 6 }, 'inch-19': { grip: 7 },
};

export function carStats(car, cfg) {
  const base = { power: Math.min(100, Math.round(car.ps / 4.2)), grip: car.drive === '4WD' ? 62 : car.drive === 'MR' ? 60 : 52, aero: 30 };
  const ids = [`lip-${cfg.lip}`, `skirt-${cfg.skirt}`, `wing-${cfg.wing}`, `fender-${cfg.fender || 0}`, cfg.bonnet ? 'bonnet-1' : '', cfg.susp || '', `inch-${cfg.inch}`, `engine-${cfg.engine || 0}`, `tire-${cfg.tire || 0}`];
  ids.forEach(id => { const b = PART_BONUS[id]; if (b) for (const k in b) base[k] += b[k]; });
  base.grip += Math.max(0, -cfg.height);
  for (const k in base) base[k] = Math.min(100, base[k]);
  // レース設定。ダウンフォースは、フロントかリアのエアロがあるときだけ変えられる
  return { ...base, gear: cfg.gear || 0, df: cfg.lip || cfg.wing ? cfg.df || 0 : 0 };
}
// バトルでの効果
export function battlePerks(st) {
  return {
    saves: st.grip >= 85 ? 2 : st.grip >= 65 ? 1 : 0,          // ミスをカバーできる回数（勝敗判定のみ）
    startCombo: st.aero >= 55 ? 2 : st.aero >= 40 ? 1 : 0,     // スタート時のコンボ
    pace: Math.max(.55, .7 - Math.max(0, st.power - 30) / 400), // ライバルの進む速さ（演出）
  };
}
export const rarity = p => p.drop || (p.price <= 300 ? 'N' : p.price <= 800 ? 'R' : 'SR');

export function allPartIds() {
  const ids = COLORS.map(c => c.id);
  for (const k of Object.keys(PARTS)) for (const p of PARTS[k]) ids.push(p.id);
  return ids;
}
export function partById(id) {
  const c = COLORS.find(c => c.id === id); if (c) return { ...c, cat: 'color' };
  for (const k of Object.keys(PARTS)) { const p = PARTS[k].find(p => p.id === id); if (p) return { ...p, cat: k }; }
  return null;
}
