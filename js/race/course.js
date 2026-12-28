// オーバルコースの形（計算だけ。three.js は使わない → node でテストできる）
// 大きさの違う2つのコーナーを、2本の直線でつないだ「たまご形」。上から見て左回り
// s：スタートラインからコースに沿った距離、d：中心線からの横のずれ（進む向きの右＝外側が正）
export const R1 = 125, R2 = 90;     // 1コーナー（大きい）・2コーナー（きつい）の半径
const D = 400;                      // 2つの円の中心の間
export const W = 20, APRON = 6;     // 走路の幅・内側の平らな帯の幅
export const D_OUT = W / 2 + .6;    // 外側のウォール
export const D_IN = -W / 2 - APRON - 8; // 内側の芝の終わり
const DEG = Math.PI / 180;
export const BANKS = { str: 3 * DEG, t1: 13 * DEG, t2: 11 * DEG };

const al = Math.asin((R1 - R2) / D), S = Math.sqrt(D * D - (R1 - R2) ** 2);
const A1 = R1 * (Math.PI + 2 * al), A2 = R2 * (Math.PI - 2 * al);
export const L = S * 2 + A1 + A2;
export const TURNS = [[S / 2, S / 2 + A1], [S * 1.5 + A1, S * 1.5 + A1 + A2]];
const right = th => [Math.sin(th), Math.cos(th)];
const start = [-Math.sin(al) * (R1 + R2) / 2, Math.cos(al) * (R1 + R2) / 2];
const back0 = (() => { const r = right(Math.PI + al); return [D / 2 + R1 * r[0], R1 * r[1]]; })();

export const wrap = s => ((s % L) + L) % L;
export const gap = (from, to) => { const x = wrap(to - from); return x > L / 2 ? x - L : x; }; // to が前なら正
const sm = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const inTurn = (s, [a, b]) => Math.min(sm((s - a + 45) / 60), sm((b + 45 - s) / 60));

// s 地点の中心線：位置 x,z・向き th・曲率 k・バンク bank
export function at(s, o = {}) {
  s = wrap(s);
  const [[a1, b1], [a2, b2]] = TURNS;
  if (s < a1 || s >= b2) {
    const t = s < a1 ? s : s - L; o.th = -al; o.k = 0;
    o.x = start[0] + Math.cos(al) * t; o.z = start[1] + Math.sin(al) * t;
  } else if (s < b1) {
    o.th = -al + (s - a1) / R1; o.k = 1 / R1; o.x = D / 2 + R1 * Math.sin(o.th); o.z = R1 * Math.cos(o.th);
  } else if (s < a2) {
    o.th = Math.PI + al; o.k = 0; o.x = back0[0] + Math.cos(o.th) * (s - b1); o.z = back0[1] - Math.sin(o.th) * (s - b1);
  } else {
    o.th = Math.PI + al + (s - a2) / R2; o.k = 1 / R2; o.x = -D / 2 + R2 * Math.sin(o.th); o.z = R2 * Math.cos(o.th);
  }
  o.bank = BANKS.str + (BANKS.t1 - BANKS.str) * inTurn(s, TURNS[0]) + (BANKS.t2 - BANKS.str) * inTurn(s, TURNS[1]);
  return o;
}
export const height = (bank, d) => d <= -W / 2 ? 0 : (d + W / 2) * Math.tan(bank);
export function pos(s, d) { const c = at(s), r = right(c.th); return { x: c.x + r[0] * d, y: height(c.bank, d), z: c.z + r[1] * d, th: c.th, bank: d > -W / 2 ? c.bank : 0 }; }
// 世界座標 → (s, d)。前回の s の近くから探す
export function project(x, z, s) {
  const c = {}; let d = 0;
  for (let i = 0; i < 4; i++) {
    at(s, c); const dx = x - c.x, dz = z - c.z;
    d = dx * Math.sin(c.th) + dz * Math.cos(c.th);
    s = wrap(s + (dx * Math.cos(c.th) - dz * Math.sin(c.th)) / Math.max(.3, 1 + c.k * d));
  }
  return { s, d };
}

// ===== おすすめライン（外→内→外）：曲がり方がいちばんゆるくなる線を計算でさがす =====
export const DS = 5, N = Math.round(L / DS), STEP = L / N;
export const LINE = (() => {
  const lo = -W / 2 + 1.7, hi = W / 2 - 2.2;
  let n = 0, d = null;
  for (const div of [4, 2, 1]) {
    const m = Math.floor(N / div), old = d, on = n;
    d = Array.from({ length: m }, (_, i) => { if (!old) return 0; const f = i / m * on, a = Math.floor(f); return old[a % on] + (old[(a + 1) % on] - old[a % on]) * (f - a); });
    n = m;
    const P = d.map((_, i) => { const c = at(i / m * L); return [c.x, c.z, Math.sin(c.th), Math.cos(c.th)]; });
    const X = d.map((v, i) => P[i][0] + P[i][2] * v), Z = d.map((v, i) => P[i][1] + P[i][3] * v);
    const q = (A, i) => (4 * (A[(i + 1) % m] + A[(i - 1 + m) % m]) - A[(i + 2) % m] - A[(i - 2 + m) % m]) / 6;
    for (let it = 0; it < 2500; it++) for (let i = 0; i < m; i++) {
      const v = d[i] + ((q(X, i) - X[i]) * P[i][2] + (q(Z, i) - Z[i]) * P[i][3]) * 1.5;
      d[i] = Math.max(lo, Math.min(hi, v)); X[i] = P[i][0] + P[i][2] * d[i]; Z[i] = P[i][1] + P[i][3] * d[i];
    }
  }
  const pts = d.map((v, i) => pos(i * STEP, v));
  const len = i => { const a = pts[i], b = pts[(i + 1) % n]; return Math.hypot(b.x - a.x, b.z - a.z); };
  const raw = pts.map((p, i) => {
    const a = pts[(i - 2 + n) % n], b = pts[(i + 2) % n];
    const h1 = Math.atan2(-(p.z - a.z), p.x - a.x), h2 = Math.atan2(-(b.z - p.z), b.x - p.x);
    return Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)) / ((Math.hypot(p.x - a.x, p.z - a.z) + Math.hypot(b.x - p.x, b.z - p.z)) / 2);
  });
  return { d, len: d.map((_, i) => len(i)), k: raw.map((_, i) => (raw[(i - 1 + n) % n] + raw[i] * 2 + raw[(i + 1) % n]) / 4), bank: pts.map(p => p.bank) };
})();
export function sample(arr, s) { const f = wrap(s) / STEP, i = Math.floor(f) % N, t = f - Math.floor(f); return arr[i] + (arr[(i + 1) % N] - arr[i]) * t; }
export const lineD = s => sample(LINE.d, s);
