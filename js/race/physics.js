// 車の動き。車は地面の上の位置（x, z）・進む向き・車体の向きを持ち、タイヤのグリップの範囲で曲がる
// 限界をこえると、曲がりきれずに外へふくらみ、タイヤがすべってスピードも落ちる（スピンはしない）
import { L, W, APRON, D_OUT, D_IN, at, pos, project, gap, lineD, LINE, N, STEP, sample } from './course.js';

const G = 9.81, GAS = .95;
export const CAR_L = 4.4, CAR_W = 1.85, V0 = 25; // V0：スタートの速さ（ローリングスタート 90km/h）
const D_MAX = D_OUT - CAR_W / 2;
const COAST = 2.4, BRAKE = 8.5, SCRUB = 14, HEAT = 2, FADE_G = .16, FADE_P = .6; // HEAT〜：すべるとタイヤが熱くなり、しばらくグリップと加速がもどらない
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const ang = a => Math.atan2(Math.sin(a), Math.cos(a));

// 車のデータ → レースの性能。power・grip・aero は carStats の値（パーツの分をふくむ）
// gear：ギア比（−3＝加速 〜 ＋3＝最高速）、df：ダウンフォース（−3＝へらす 〜 ＋3＝ふやす）
export function perf({ ps, kg, power, grip, aero, drive = 'FR', gear = 0, df = 0 }) {
  const bonus = Math.max(0, power - Math.min(100, Math.round(ps / 4.2)));
  const hp = ps * (1 + bonus * .012), P = hp * 735.5 * .84, m = kg + 75;
  const air = 1 + df * .2 + df * df * .02, vtop = 190 / 3.6 * Math.cbrt(hp / 130 / air);
  return { P, m, vtop, gear, drag: P / vtop ** 3 / m, mu: .74 + (grip - 50) * .003, aero: Math.max(0, Math.max(0, aero - 30) * .9e-5 + df * 2e-4), trac: { '4WD': 8.5, MR: 7.4, FR: 6.8, FF: 6.4 }[drive] || 6.8 };
}
export const latLimit = (pf, v, bank, f = 1, grass = false) => { const mu = (grass ? .45 : pf.mu) * f, t = Math.tan(bank); return G * (mu + t) / (1 - mu * t) + pf.aero * v * v; };
// ギア：加速よりは低い速さで、最高速よりは高い速さで力が出る。どちらも、よせすぎると全体の力が少し落ちる
const gearing = (g, v) => g ? 1 + g * .07 * clamp((v - 39) / 16, -1, 1) - .005 * g * g : 1;
const push = (pf, v) => Math.min(pf.trac, pf.P / pf.m / Math.max(v, 3) * gearing(pf.gear, v));

// おすすめラインの各地点で「出してよい速さ」。coast＝アクセルを離すだけで間に合う、brake＝ブレーキで間に合う
export function profile(pf) {
  const lim = LINE.k.map((k, i) => { let v = pf.vtop; for (let j = 0; j < 6; j++) v = Math.min(pf.vtop, Math.sqrt(latLimit(pf, v, LINE.bank[i], GAS) / Math.max(1e-5, Math.abs(k))) * .98); return v; });
  const back = dec => { const v = [...lim]; for (let r = 0; r < 2; r++) for (let i = N - 1; i >= 0; i--) { const n = v[(i + 1) % N]; v[i] = Math.min(v[i], Math.sqrt(n * n + 2 * (dec + pf.drag * n * n) * LINE.len[i])); } return v; };
  return { lim, coast: back(COAST), brake: back(BRAKE * .85) };
}
// 1周のタイムの見積もり（skill：出してよい速さの何割で走るか）
export function lapEstimate(pf, skill = 1, power = 1) {
  const pr = profile(pf); let v = V0, t = 0;
  for (let i = 0; i < N; i++) { const a = push(pf, v) * power - pf.drag * v * v - .1; v = Math.min(pr.brake[i] * skill, Math.sqrt(Math.max(9, v * v + 2 * a * LINE.len[i]))); t += LINE.len[i] / v; }
  return t;
}

export function makeCar(id, pf, s0, d0, extra = {}) {
  const p = pos(s0, d0);
  return { id, pf, prof: profile(pf), x: p.x, z: p.z, course: p.th, head: p.th, slip: 0, v: V0, s: ((s0 % L) + L) % L, d: d0, dist: s0, steer: 0, bias: d0 - lineD(s0), over: 0, heat: 0, use: 0, gas: 0, brake: 0, wall: 0, hit: 0, draft: 0, finished: null, ...extra };
}

// ライン（＋横のずれ off）へ向かう曲がり方：少し先の点をねらう
export function follow(c, off = 0) {
  const la = 9 + c.v * .5, s = c.s + la, d = clamp(lineD(s) + off, -W / 2 + 1.2, D_MAX - .5), p = pos(s, d);
  const a = ang(Math.atan2(-(p.z - c.z), p.x - c.x) - c.course);
  return 2 * Math.sin(a) / Math.hypot(p.x - c.x, p.z - c.z);
}

function move(c, inp, dt) {
  const pf = c.pf, tr = at(c.s), v = c.v, grass = c.d < -W / 2 - APRON;
  const bank = c.d > -W / 2 ? tr.bank : 0;
  const f = inp.brake ? .9 : inp.gas ? GAS : 1;
  c.heat += (c.over > .07 ? Math.min(1, (c.over - .07) * 8) * HEAT * (1 - c.heat) : -c.heat * .55) * dt;
  const aL = latLimit(pf, v, inp.kappa < 0 ? -bank : bank, f * (1 - FADE_G * c.heat), grass);
  const need = v * v * Math.abs(inp.kappa), over = Math.max(0, need / aL - 1);
  const k = Math.sign(inp.kappa) * Math.min(Math.abs(inp.kappa), aL / Math.max(9, v * v));
  c.use = need / aL; c.over += (Math.min(.6, over) - c.over) * Math.min(1, dt * 8);
  c.gas = inp.gas; c.brake = inp.brake;
  let a = inp.gas * push(pf, v) * (1 - FADE_P * c.heat) - pf.drag * v * v * (1 - .4 * c.draft) + inp.gas * c.draft * .5 - .1 - (inp.gas ? 0 : COAST) - inp.brake * BRAKE - c.over * SCRUB;
  if (grass) a -= 4 * Math.min(1, v / 15);
  c.v = Math.max(6, v + a * dt);
  c.course += k * c.v * dt;
  // 車体の向き：曲がるほど、すべるほど、鼻先が内側を向く
  const slip = Math.sign(k) * (Math.min(1, c.use) ** 2 * .05 + c.over * .22);
  c.slip += (slip - c.slip) * Math.min(1, dt * 6);
  c.x += Math.cos(c.course) * c.v * dt; c.z -= Math.sin(c.course) * c.v * dt;
  settle(c, dt);
}
// 位置からコース上の場所を出し、ウォールに当たっていればもどす
function settle(c, dt = 0) {
  const q = project(c.x, c.z, c.s); c.dist += gap(c.s, q.s); c.s = q.s; c.d = q.d;
  const th = at(c.s).th; let rel = ang(c.course - th);
  c.wall = Math.max(0, c.wall - dt); c.hit = 0;
  const out = c.d > D_MAX, inn = c.d < D_IN;
  if (out || inn) {
    c.d = out ? D_MAX : D_IN; const p = pos(c.s, c.d); c.x = p.x; c.z = p.z;
    const into = c.v * Math.sin(out ? -rel : rel);
    if (into > 0) { c.hit = into; if (into > .6) c.wall = .5; c.v = Math.max(6, c.v - into * .9 - (2 + c.v * .2) * dt); rel = out ? .015 : -.015; }
  }
  c.course = th + clamp(rel, -.8, .8); c.head = c.course + c.slip;
}

// 自分の車の操作 → 曲がり方。btn = { steer(−1〜1 右が正), gas, brake }
function playerInput(c, btn, assist, dt) {
  c.steer += clamp(btn.steer - c.steer, -dt * 5, dt * 5);
  let gas = btn.gas, brake = btn.brake;
  if (assist) {
    // 道とラインに自動で沿う。◀ ▶ は「ラインからどれだけ横にずれるか」を動かす
    c.bias += btn.steer ? btn.steer * 6 * dt : -clamp(c.bias, -dt * 1.6, dt * 1.6);
    c.bias = clamp(c.bias, -W / 2 + 1.2 - lineD(c.s), D_MAX - .5 - lineD(c.s));
    if (c.d > D_MAX - 1.3 && ang(c.course - at(c.s).th) < .01) gas = 0; // 壁の手前で助ける
    return { kappa: follow(c, c.bias), gas, brake };
  }
  const kmax = Math.min(.05, 1.03 * latLimit(c.pf, c.v, at(c.s).bank) / (c.v * c.v));
  return { kappa: -c.steer * kmax, gas, brake };
}

function rivalInput(c, cars, dt) {
  const ai = c.ai; let want = ai.lane;
  for (const o of cars) if (o !== c) {
    const g = gap(c.s, o.s), dd = o.d - c.d;
    if (g > -CAR_L && g < 7 + Math.max(0, c.v - o.v) * 2.5 && Math.abs(dd) < 2.5) want = ai.lane + (o.d > lineD(c.s) + .5 ? -3.6 : 3.6);
  }
  c.bias += clamp(want - c.bias, -dt * 2.6, dt * 2.6);
  const tgt = sample(c.prof.brake, c.s + c.v * .12) * ai.skill;
  return { kappa: follow(c, c.bias), gas: c.v < tgt - .2 ? ai.power : 0, brake: c.v > tgt + 1 ? Math.min(1, (c.v - tgt) / 4) : 0 };
}

function contact(cars) {
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j], g = gap(a.s, b.s), dd = b.d - a.d;
    const ol = CAR_L - Math.abs(g), ow = CAR_W + .1 - Math.abs(dd);
    if (ol <= 0 || ow <= 0) continue;
    a.touch = b.touch = .4;
    if (ow < ol * .6) { // 横：左右に押し合う
      const sg = dd >= 0 ? 1 : -1;
      for (const [c, k] of [[a, -sg], [b, sg]]) { const p = pos(c.s, clamp(c.d + k * ow / 2, D_IN, D_MAX)); c.x = p.x; c.z = p.z; c.course += -k * .006; settle(c); }
    } else { // 前後：うしろの車だけが下がる（前の車が得をしない）
      const [bk, fr] = g > 0 ? [a, b] : [b, a];
      bk.x -= Math.cos(bk.course) * ol; bk.z += Math.sin(bk.course) * ol; bk.v = Math.max(6, Math.min(bk.v, fr.v - .4)); settle(bk);
    }
  }
}

export function createRace({ player, rivals = [], assist = true }) {
  const cars = [player, ...rivals];
  const R = { cars, player, t: 0, rec: [], next: 0, log: { wall: [0, 0], over: [0, 0], draft: 0, early: 0 } };
  R.step = (dt, btn) => {
    for (const c of cars) {
      let best = 0;
      for (const o of cars) if (o !== c) { const g = gap(c.s, o.s); if (g > CAR_L && g < 26) best = Math.max(best, clamp(1.6 - Math.abs(o.d - c.d) / 1.4, 0, 1) * clamp((26 - g) / 12, 0, 1)); }
      c.draft += (best - c.draft) * Math.min(1, dt * 4);
      if (c.touch) c.touch = Math.max(0, c.touch - dt);
    }
    if (R.next <= R.t && player.finished == null) { R.rec.push(Math.round(player.dist * 10), Math.round(player.d * 100)); R.next += .1; }
    R.t += dt;
    for (const c of cars) {
      const was = c.dist;
      const inp = c === player && c.finished == null ? playerInput(c, btn, assist, dt) : c.ai ? rivalInput(c, cars, dt) : { kappa: follow(c, c.bias), gas: 0, brake: 0 };
      if (c.finished != null) { inp.gas = 0; if (c.v < 22) inp.gas = .3; }
      move(c, inp, dt);
      if (c.dist >= L && c.finished == null) c.finished = R.t - dt * (c.dist - L) / Math.max(1e-6, c.dist - was);
    }
    contact(cars);
    if (player.finished == null) { // リザルトの「コツ」のための記録
      const h = player.dist < L / 2 ? 0 : 1;
      if (player.hit > .6) R.log.wall[h]++;
      if (player.over > .04) R.log.over[h] += dt;
      if (player.draft > .5) R.log.draft += dt;
    }
  };
  R.order = () => [...cars].sort((a, b) => (a.finished ?? 1e9) - (b.finished ?? 1e9) || b.dist - a.dist);
  R.place = () => R.order().indexOf(player) + 1;
  return R;
}
// ゴースト：記録 [dist×10, d×100, …]（0.1秒ごと）から時刻 t の位置
export function ghostAt(rec, t) {
  const n = rec.length / 2, f = t * 10, i = Math.floor(f); if (i >= n - 1) return null;
  const u = f - i, g = k => rec[i * 2 + k] + (rec[i * 2 + 2 + k] - rec[i * 2 + k]) * u;
  return { dist: g(0) / 10, d: g(1) / 100 };
}
