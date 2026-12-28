// ライバル：進んでいる章の前後3人。性能は、その車の実際の馬力・重さ・駆動方式から計算する
import { perf, lapEstimate, makeCar } from './physics.js';

// うまさ3段階：skill＝コーナーで限界の何割まで使うか、power＝アクセルの踏み方
export const LEVELS = [{ name: 'ふつう', skill: .9, power: .92 }, { name: 'うまい', skill: .94, power: .97 }, { name: '名人', skill: .975, power: 1 }];
// 進んでいる章 i の前後3つ
export const around = (i, n) => { const a = Math.max(0, Math.min(n - 3, i - 1)); return [a, a + 1, a + 2]; };

// 「ふつう」の1人だけは、今の車で上手に走れば勝てる速さにおさえる
export function makeRivals(list, mine, stats) {
  const goal = lapEstimate(mine) * 1.045;
  return list.map((r, i) => {
    const pf = perf({ ...r.car, ...stats(r.car) }), lv = LEVELS[i]; let { skill, power } = lv;
    if (i === 0) while (lapEstimate(pf, skill, power) < goal && power > .15) { skill -= .01; power -= .03; }
    return makeCar(r.id, pf, [8, 8, 0][i], [3.4, -3.4, 3.4][i], { ai: { skill, power, lane: [1.2, -.8, 0][i] }, color: r.color });
  });
}
export const GRID = [0, -3.4]; // 自分のスタート位置（s, d）
