// レースの計算：車の動き（コースに沿った座標）・ライバルAI・当たり判定・ゴースト
import { L, W, APRON, BANK_STR, BANK_TURN, at, wrap } from './track.js';

const G = 9.81;
export const LAPS = 3;
export const CAR_LEN = 4.4, CAR_W = 1.85;
const D_MAX = W / 2 + 1.2 - CAR_W / 2 - .05;   // 外側のウォール
const D_APRON = -W / 2 - APRON;                 // ここより内側は芝
const D_MIN = D_APRON - 6;

// 車の性能：p = { ps, kg, power, grip, aero }（power/grip/aero は carStats の値）
export function perf({ ps, kg, power, grip, aero, gear = 0, df = 0 }) {
  const base = Math.min(100, Math.round(ps / 4.2));
  const bonus = Math.max(0, power - base);                 // エンジンのパーツの分
  const P = ps * 735.5 * .82 * (1 + bonus * .012);         // 車輪に伝わるパワー（W）
  // 最高速：パワーの3乗根に比例（130ps で約190km/h）。ギア比を最高速寄りにすると少し伸びる
  const vtop = 190 / 3.6 * Math.cbrt(ps * (1 + bonus * .012) / 130) * (1 + gear * .025) * (1 - df * .015);
  return {
    mass: kg + 75, P, k: P / vtop ** 3, vtop,
    mu: .82 + (grip - 50) / 400,
    dfk: Math.max(0, aero - 25) * .00002 * (1 + df * .25),  // ダウンフォース（速いほどグリップが増える）
    accel: 1 - gear * .06,                                     // ギア比を加速寄りにすると力が増える
  };
}

// その地点・その速さで曲がれる横向きの加速度の上限（バンクの分をふくむ）
function latLimit(c, v, d, onGrass) {
  const t = d > -W / 2 ? Math.tan(c.bank) : 0;
  const mu = (onGrass ? .5 : c.muCar) + c.dfk * v * v / G;
  return G * (mu + t) / Math.max(.3, 1 - mu * t);
}
// 走りやすいライン：直線では外側、コーナーでは内側
export function racingLine(s) {
  const b = at(s).bank, w = (b - BANK_STR) / (BANK_TURN - BANK_STR);
  return 4 - 9 * w;
}

export function makeCar(id, pf, s0, d0, opt = {}) {
  return { id, pf, s: wrap(s0), dist: s0, d: d0, v: 0, vd: 0, ratio: 0, wall: 0, lap: 0, laps: [], lapStart: 0, finished: null, ai: opt.ai || null, lane: 0, throttle: 0, brake: 0, steer: 0 };
}

// 1台を dt 秒すすめる。inp = { steer(−1〜1), throttle(0〜1), brake(0〜1) }
function stepCar(c, inp, dt, t) {
  const pf = c.pf, tr = at(c.s);
  const k = tr.k, onGrass = c.d < D_APRON;
  const kd = k ? k / (1 + k * c.d) : 0;                   // 横のずれ d での曲率（外側ほどゆるい）
  const ctx = { bank: c.d > -W / 2 ? tr.bank : 0, muCar: pf.mu, dfk: pf.dfk };
  const aReq = c.v * c.v * kd, aLim = latLimit(ctx, c.v, c.d, onGrass);
  const ratio = k ? aReq / aLim : 0; c.ratio = ratio;
  // 前後：駆動力（タイヤが空転しない範囲）、空気抵抗、ころがり抵抗、ブレーキ
  const trac = pf.mu * G * .62 * pf.accel;
  let a = inp.throttle * Math.min(trac, pf.P * pf.accel / (pf.mass * Math.max(c.v, 2))) - pf.k * c.v * c.v / pf.mass - .12 - inp.brake * 9.5;
  if (onGrass) a -= 5 * Math.min(1, c.v / 10);
  // 限界を超えたら、タイヤがすべってスピードが落ちる
  if (ratio > 1) a -= (ratio - 1) * 10;
  c.v = Math.max(0, c.v + a * dt);
  // 横：ハンドルで横に動く。限界の近くでは外へふくらむ
  const auth = 13 * Math.min(1, c.v / 12);
  c.vd += inp.steer * auth * dt;
  let push = 0;
  if (ratio > .8) push += (ratio - .8) * 6;
  if (ratio > 1) push += (ratio - 1) * 28;
  c.vd += push * dt;
  c.vd -= c.vd * 3.2 * dt;
  c.vd = Math.max(-9, Math.min(9, c.vd));
  c.d += c.vd * dt;
  // ウォール
  c.wall = Math.max(0, c.wall - dt);
  if (c.d > D_MAX) {
    const hit = Math.max(0, c.vd);
    c.d = D_MAX;
    if (hit > .5) { c.v = Math.max(0, c.v - hit * 1.4 - 1); c.wall = .5; }
    c.vd = -Math.abs(c.vd) * .3;
    c.v = Math.max(0, c.v - 2.5 * dt);
  }
  if (c.d < D_MIN) { c.d = D_MIN; c.vd = Math.abs(c.vd) * .3; }
  // 前へ
  const ds = c.v * dt / (1 + k * c.d);
  const before = c.dist;
  c.dist += ds; c.s = wrap(c.s + ds);
  // ラップ
  const lapNo = Math.floor(c.dist / L), lapOld = Math.floor(before / L);
  if (lapNo > lapOld && lapNo >= 1) {
    const tc = t - (c.dist - lapNo * L) / Math.max(c.v, 1); // 線を越えた時刻
    c.laps.push(tc - c.lapStart); c.lapStart = tc; c.lap = lapNo;
    if (lapNo >= LAPS && c.finished == null) c.finished = tc;
  }
}

// プレイヤーのアシスト：何もしないときはラインに沿わせ、限界の近くではアクセルをゆるめる
function assist(c, inp, on) {
  const out = { ...inp };
  if (!on) return out;
  const nearWall = c.d > D_MAX - 1.6;
  if (!inp.steer) out.steer = Math.max(-1, Math.min(1, (racingLine(c.s) - c.d) * .22 - c.vd * .5));
  else if (nearWall && inp.steer > 0) out.steer = 0;
  if (nearWall && c.vd > 0) out.steer = Math.min(out.steer, -.8);
  if (c.ratio > .96 && out.throttle > 0) out.throttle *= .25;
  if (c.ratio > 1.05) out.brake = Math.max(out.brake, .3);
  // 次のコーナーに速すぎるときは、手前で少しアクセルをゆるめる
  if (c.ahead > 1.04 && out.throttle > 0) out.throttle *= .4;
  return out;
}
// 先（lookahead m）の地点で、今のままの速さで曲がれるか（比で返す）
function aheadRatio(c, look) {
  const tr = at(c.s + look);
  if (!tr.k) return 0;
  const d = c.d, kd = tr.k / (1 + tr.k * d);
  return c.v * c.v * kd / latLimit({ bank: d > -W / 2 ? tr.bank : 0, muCar: c.pf.mu, dfk: c.pf.dfk }, c.v, d, false);
}

// ライバルの操作
function aiInput(c, cars) {
  const ai = c.ai;
  // 前の車をよける：近くて速さが上なら、横へ
  let wantLane = 0;
  for (const o of cars) {
    if (o === c) continue;
    let ds = wrap(o.s - c.s); if (ds > L / 2) ds -= L;
    if (ds > 0 && ds < 18 && Math.abs(o.d - c.d) < 2.6 && c.v > o.v - .5) wantLane = o.d > racingLine(c.s) - 1 ? -4.5 : 4.5;
  }
  c.lane += ((wantLane || 0) - c.lane) * .02;
  const target = Math.max(D_APRON + 1, Math.min(D_MAX - .6, racingLine(c.s) + c.lane + ai.offset));
  const steer = Math.max(-1, Math.min(1, (target - c.d) * .3 - c.vd * .55));
  let throttle = 1, brake = 0;
  if (c.ratio > ai.limit) throttle = 0;
  if (c.ratio > 1.02) brake = .3;
  if (c.ahead > ai.limit + .03) { throttle = 0; brake = Math.min(1, (c.ahead - ai.limit) * 3); }
  return { steer, throttle: throttle * ai.power, brake };
}

// 当たり判定：重なったら横に押し合い、うしろの車は少し減速（スピンはしない）
function collide(cars) {
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j];
    let ds = wrap(b.s - a.s); if (ds > L / 2) ds -= L;
    const dd = b.d - a.d;
    if (Math.abs(ds) >= CAR_LEN || Math.abs(dd) >= CAR_W + .1) continue;
    const overD = CAR_W + .1 - Math.abs(dd), overS = CAR_LEN - Math.abs(ds);
    if (overD < overS * .45) { // 横から当たった
      const sgn = dd >= 0 ? 1 : -1;
      a.d -= sgn * overD / 2; b.d += sgn * overD / 2;
      const vm = (a.vd + b.vd) / 2; a.vd = vm - sgn * 1.2; b.vd = vm + sgn * 1.2;
    } else { // うしろから当たった
      const [back, front] = ds > 0 ? [a, b] : [b, a];
      const shift = overS;
      back.dist -= shift / 2; back.s = wrap(back.s - shift / 2);
      front.dist += shift / 2; front.s = wrap(front.s + shift / 2);
      const vm = (back.v + front.v) / 2;
      back.v = Math.max(0, Math.min(back.v, vm) - .6); front.v = Math.max(front.v, vm);
    }
  }
}

// レース全体
export function createRace({ player, rivals = [], assistOn = true }) {
  const cars = [player, ...rivals];
  const R = { cars, player, t: 0, started: false, assistOn, ghostRec: [], recAcc: 0 };
  R.step = (dt, inp) => {
    if (!R.started) return;
    R.t += dt;
    for (const c of cars) c.ahead = aheadRatio(c, Math.max(25, c.v * 1.6));
    for (const c of cars) {
      if (c === player) {
        const i = player.finished != null ? { steer: 0, throttle: .3, brake: 0 } : assist(c, inp, R.assistOn);
        c.throttle = i.throttle; c.brake = i.brake; c.steer = i.steer;
        stepCar(c, i, dt, R.t);
      } else stepCar(c, aiInput(c, cars), dt, R.t);
    }
    collide(cars);
    // ゴーストの記録（0.1秒ごと）
    R.recAcc += dt;
    while (R.recAcc >= .1 && player.finished == null) { R.recAcc -= .1; R.ghostRec.push(Math.round(player.dist * 10), Math.round(player.d * 100)); }
  };
  // 順位（走った距離の順。ゴールした車はゴールの早い順）
  R.order = () => [...cars].sort((a, b) => (a.finished != null && b.finished != null) ? a.finished - b.finished : (b.finished != null) - (a.finished != null) || b.dist - a.dist);
  R.position = () => R.order().indexOf(player) + 1;
  return R;
}

// ゴースト：記録 [dist×10, d×100, …]（0.1秒ごと）から、時刻 t の位置
export function ghostAt(rec, t) {
  const n = rec.length / 2; if (!n) return null;
  const f = Math.max(0, t * 10), i = Math.min(n - 1, Math.floor(f)), j = Math.min(n - 1, i + 1), u = f - i;
  const dist = (rec[i * 2] + (rec[j * 2] - rec[i * 2]) * u) / 10, d = (rec[i * 2 + 1] + (rec[j * 2 + 1] - rec[i * 2 + 1]) * u) / 100;
  return { s: wrap(dist), dist, d, done: f >= n - 1 };
}
