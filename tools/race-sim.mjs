// レースの自動走行テスト：全車で「押しっぱなし」と「上手い走り」のタイムを比べる
// node tools/race-sim.mjs
import { CARS } from '../data/cars.js';
import { carStats } from '../data/parts.js';
import { L, N, STEP, LINE, TURNS, at, project, pos, sample, lineD, W } from '../js/race/course.js';
import { perf, makeCar, createRace, lapEstimate } from '../js/race/physics.js';
import { makeRivals, GRID, around } from '../js/race/rivals.js';

let bad = 0; const check = (ok, m) => { if (!ok) { bad++; console.log('NG ' + m); } };
// コース：つなぎ目がずれていない・(s,d) と座標が行き来できる
for (let s = 0; s < L; s += 1) { const a = at(s), b = at(s + 1); check(Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - 1) < .01, 'つなぎ目 ' + s); const p = pos(s, 7), q = project(p.x, p.z, s + 3); check(Math.abs(q.d - 7) < .02, '投影 ' + s); }
console.log(`1周 ${L.toFixed(0)}m  コーナー ${TURNS.flat().map(x => x.toFixed(0))}  ラインの最小半径 ${(1 / Math.max(...LINE.k)).toFixed(0)}m`);

const stock = c => carStats(c, { lip: 0, skirt: 0, wing: 0, height: 0, inch: 15 });
const full = c => carStats(c, { lip: 3, skirt: 2, wing: 3, height: -5, inch: 19, susp: 'susp-coil', engine: 4, tire: 3, bonnet: true });
export const BOT = {
  flat: () => ({ steer: 0, gas: 1, brake: 0 }),
  lift: c => ({ steer: 0, gas: c.v < sample(c.prof.coast, c.s + c.v * .1) ? 1 : 0, brake: 0 }),
  good: c => { const t = sample(c.prof.brake, c.s + c.v * .15); return { steer: 0, gas: c.v < t ? 1 : 0, brake: c.v > t + 1.5 ? 1 : 0 }; },
  // アシストOFF：ボタンの短い連打で、ラインに合わせる人
  manual: c => { const b = BOT.good(c), tr = at(c.s + 14 + c.v * .35), p = pos(c.s + 14 + c.v * .35, lineD(c.s + 14 + c.v * .35)); const a = Math.atan2(-(p.z - c.z), p.x - c.x) - c.course, e = Math.atan2(Math.sin(a), Math.cos(a)); return { ...b, steer: e > .035 ? -1 : e < -.035 ? 1 : 0 }; },
};
export function run(pf, bot, { assist = true, rivals = [] } = {}) {
  const p = makeCar('me', pf, ...GRID), R = createRace({ player: p, rivals, assist }); let v = 0, wall = 0;
  while (p.finished == null && R.t < 200) { R.step(1 / 120, BOT[bot](p)); v = Math.max(v, p.v); if (p.hit > .6) wall++; if (!Number.isFinite(p.x)) break; }
  return { t: p.finished ?? 999, v: v * 3.6, wall, R };
}
const f = x => x.toFixed(2).padStart(6);
console.log('車       押しっぱ 離すだけ 上手い  差  | OFF上手い OFF押し | フルチューン 最高速 壁');
const rows = CARS.map(c => {
  const pf = perf({ ...c, ...stock(c) }), a = run(pf, 'flat'), l = run(pf, 'lift'), g = run(pf, 'good'), m = run(pf, 'manual', { assist: false }), mf = run(pf, 'flat', { assist: false }), t = run(perf({ ...c, ...full(c) }), 'good');
  console.log(c.id.padEnd(8), f(a.t), f(l.t), f(g.t), f(a.t - g.t), '|', f(m.t), f(mf.t), '|', f(t.t), g.v.toFixed(0), a.wall);
  check(a.t < 90 && mf.t < 120, c.id + ' 完走'); check(a.t - g.t >= 2 && a.t - g.t <= 4, c.id + ' 上手さの差 ' + (a.t - g.t).toFixed(2)); check(t.t < g.t - .5, c.id + ' カスタムの効果');
  return { c, g: g.t, est: lapEstimate(pf) };
});
const by = [...rows].sort((a, b) => a.g - b.g).map(r => r.c.id); console.log('速い順', by.join(' '));
check(by.indexOf('lfa') < 4 && by.indexOf('r35') < 4 && by.indexOf('ae86') > 16, '性能の順');
// レース設定：車によって、いちばん速いギアがちがう。動かすとタイムがちゃんと変わる
{
  const best = CARS.map(c => { const w = { lip: 2, skirt: 1, wing: 3, height: 0, inch: 15 }, T = []; for (let gear = -3; gear <= 3; gear++) for (let df = -3; df <= 3; df++) T.push([lapEstimate(perf({ ...c, ...carStats(c, { ...w, gear, df }) }), .97), gear, df]); T.sort((a, b) => a[0] - b[0]); return { id: c.id, b: T[0], w: T[T.length - 1] }; });
  console.log('おすすめ設定（ギア・ダウンフォース・いちばん悪い設定との差）', best.map(x => `${x.id}:${x.b[1]}/${x.b[2]}/${(x.w[0] - x.b[0]).toFixed(1)}`).join(' '));
  check(new Set(best.map(x => x.b[1])).size >= 3, 'ギアの最適が車でちがう'); check(best.every(x => x.w[0] - x.b[0] > .4), '設定の効果が小さい');
}
// ライバル：ノーマルAE86で、上手く走れば1人には勝てる。押しっぱなしでは1位になれない
const order = ['s13', 'ek9', 'r32', 'gc8', 's15', 'a80', 'nsx', 'fd3s', 'ct9a', 'r34', 'fk8', 'rz34', 'r35', 'lfa', 'fc3s', 's14', 'evo9w', 's30rb'], car = id => CARS.find(c => c.id === id);
for (const [me, st] of [['ae86', stock], ['ae86', full], ['r34', full]]) for (const i of [0, 4, 9, 13]) {
  const out = ['flat', 'good'].map(b => { const pf = perf({ ...car(me), ...st(car(me)) }), rv = makeRivals(around(i, 14).map(k => ({ id: order[k], car: car(order[k]) })), pf, stock), r = run(pf, b, { rivals: rv }); return [b, r.t.toFixed(1), r.R.place() + '位']; });
  console.log(me, st === full ? 'フル' : 'ノーマル', '章' + (i + 1), out.join('  ')); check(parseInt(out[1][2]) <= 3, `${me} 章${i + 1} 上手く走って最下位`);
}
console.log(bad ? `NG ${bad}件` : 'ALL OK'); process.exitCode = bad ? 1 : 0;
