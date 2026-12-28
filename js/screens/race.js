// オーバルレース：準備 → レース（1周） → リザルト
import { state, save } from '../state.js';
import { esc, sfx, confirmBox } from '../util.js';
import { topbar, chara } from '../ui.js';
import { carById } from '../../data/cars.js';
import { carStats } from '../../data/parts.js';
import { CHARS } from '../../data/story/index.js';
import { GRADES } from '../../data/curriculum/index.js';
import { carSVG, getConfig, defaultConfig } from '../components/car-render.js';
import { addGP, FUEL_MAX, checkAchievements } from '../gamify.js';
import { L, pos, wrap, sample } from '../race/course.js';
import { perf, makeCar, createRace, ghostAt, V0 } from '../race/physics.js';
import { makeRivals, around, GRID, LEVELS } from '../race/rivals.js';
import { createHud, fmtTime } from '../race/hud.js';
import { raceSound } from '../race/sound.js';

const stockStats = car => carStats(car, defaultConfig(car));
function rivalList() {
  const chs = GRADES.flatMap(g => g.chapters), i = chs.findIndex(c => !state.battles[c.id]?.cleared);
  return around(i < 0 ? chs.length - 1 : i, chs.length).map((k, n) => { const r = chs[k].rival, c = CHARS[r.char]; return { id: r.char, name: c.name, color: c.color, car: carById(r.car), lv: LEVELS[n].name }; });
}
// 走りの記録から、次に速くなるコツを1つ選ぶ
function advice(log, assist) {
  const w = log.wall[0] + log.wall[1], o = log.over[0] + log.over[1], c = log.over[1] > log.over[0] ? '2つ目' : '1つ目';
  if (w > 2) return `${log.wall[1] > log.wall[0] ? '2つ目' : '1つ目'}のコーナーで壁に当たったよ。コーナーの前で、早めにアクセルを はなそう。`;
  if (o > .6) return `${c}のコーナーでタイヤがすべったよ。矢印が黄色になったら、アクセルを はなそう。`;
  if (log.draft < 1) return '前の車の まうしろを走ると、空気の抵抗がへって速くなるよ。';
  return assist ? 'とてもいい走り！ 赤い矢印のときだけブレーキを使うと、もっと速くなるよ。' : 'とてもいい走り！ ガレージでタイヤやエンジンを強くすると、もっと速くなるよ。';
}

export function raceScreen(app) {
  const test = /[?&]test=1/.test(location.hash);
  let stop = null, dead = false;
  entry();

  function entry() {
    const r = state.race, id = state.garage.current, car = carById(id), rv = rivalList(), as = state.settings.raceAssist;
    app.innerHTML = `${topbar('🏁 オーバルレース')}<div class="page race-entry">
      <section class="panel neon re-main"><div class="re-car">${carSVG(id, getConfig(state, id))}</div>
        <div class="re-info"><div class="en hud-label">MATH DRIFT SPEEDWAY</div><h2>${esc(car.name)}</h2>
          <div class="re-recs"><div><small>この車のベスト</small><b class="en">${fmtTime(r.best[id])}</b></div><div><small>全体のベスト</small><b class="en">${fmtTime(r.bestAll)}</b></div><div><small>1位になった回数</small><b class="en">${r.wins}</b></div></div>
          <div class="fuel">⛽ 燃料${Array.from({ length: FUEL_MAX }, (_, i) => `<i class="${i < r.fuel ? 'on' : ''}"></i>`).join('')}<b class="en">${r.fuel}/${FUEL_MAX}</b></div>
          ${r.fuel ? '' : '<p class="hl small">燃料がないよ。<b>ステップをクリア</b>するともらえる。</p>'}
          <div class="row wrap"><button class="btn btn-red btn-lg" data-act="start" ${r.fuel ? '' : 'disabled'}>スタート ▶</button><a class="btn" href="#/garage">車を変える</a></div>
        </div></section>
      <section class="panel re-how"><div class="panel-title">走り方</div><ol><li><b class="c-blue">青い矢印</b>：アクセルを おす</li><li><b class="c-yel">黄色い矢印</b>：アクセルを はなす</li><li><b class="c-red">赤い矢印</b>：ブレーキ</li></ol>
        <div class="set-row"><span>アシスト</span><button class="btn btn-sm ${as ? 'btn-primary' : ''}" data-as="1">ON</button><button class="btn btn-sm ${as ? '' : 'btn-primary'}" data-as="0">OFF</button><small class="muted">${as ? '自動で道に沿って曲がる。◀ ▶ で走る場所をずらせる' : 'ハンドルも自分で動かす（むずかしい）'}</small></div></section>
      <section class="panel"><div class="panel-title">いっしょに走るライバル</div><div class="re-rivals">${rv.map(v => `<div class="re-rv"><span class="rv-chara">${chara(v.id, 'normal')}</span><b style="color:${v.color}">${esc(v.name)}</b><small>${esc(v.car.name)}</small><span class="chip">${v.lv}</span></div>`).join('')}</div></section></div>`;
    app.onclick = e => {
      const a = e.target.closest('[data-as]'); if (a) { state.settings.raceAssist = a.dataset.as === '1'; save(); entry(); return; }
      if (e.target.closest('[data-act=start]') && state.race.fuel > 0) { app.onclick = null; race(id, rv); }
    };
  }

  async function race(id, rv) {
    app.innerHTML = '<div class="race-screen"><canvas></canvas><div class="rc-load en">LOADING…</div></div>';
    const wrapEl = app.firstElementChild, ghost = state.race.ghost, assist = state.settings.raceAssist;
    let S = null, hud = null, snd = null, raf = 0, on = true, c3 = null;
    const resize = () => S && S.size();
    const close = () => { if (!on) return; on = false; cancelAnimationFrame(raf); window.removeEventListener('resize', resize); hud?.destroy(); snd?.stop(); S?.dispose(); c3?.setModelKeep(3); stop = null; };
    stop = close; snd = raceSound(state.settings.sound && !test);
    try {
      c3 = await import('../components/car3d.js'); if (!on) return; c3.setModelKeep(5);
      await Promise.all([...new Set([id, ...rv.map(v => v.car.id), ghost?.car].filter(Boolean))].map(k => c3.loadModel(k))); if (!on) return;
      const { createScene } = await import('../race/scene.js'); if (!on) return;
      S = createScene(wrapEl.querySelector('canvas'), state.race.quality || 0);
    } catch (e) { console.warn('race start failed', e); close(); if (dead) return; app.innerHTML = `${topbar('🏁 オーバルレース')}<div class="page center"><div class="panel">レースの3D表示を始められませんでした。燃料はへっていません。<br><br><a class="btn" href="#/home">ホームへ</a></div></div>`; return; }
    const cfg = getConfig(state, id), car = carById(id), pf = perf({ ...car, ...carStats(car, cfg) });
    const me = makeCar('me', pf, ...GRID), rivals = makeRivals(rv, pf, stockStats), R = createRace({ player: me, rivals, assist });
    const V = new Map([[me, S.addCar(id, cfg, { main: true })], ...rivals.map((c, i) => [c, S.addCar(rv[i].car.id, defaultConfig(rv[i].car))])]);
    const gv = ghost ? S.addCar(ghost.car, ghost.cfg || defaultConfig(carById(ghost.car)), { ghost: true }) : null;
    wrapEl.querySelector('.rc-load').remove(); hud = createHud(wrapEl, R.cars.length); window.addEventListener('resize', resize);
    hud.el.querySelector('.rc-exit').onclick = async () => { pause = true; const ok = await confirmBox('レースをやめる？', '燃料はへりません。', 'やめる', 'つづける'); pause = false; last = performance.now(); if (ok && on) { close(); entry(); } };

    let pause = false, last = performance.now(), cd = test ? .4 : 3.2, acc = 0, endT = 0, slow = 0, seen = 0, frames = 0, ms = 0, gd = null;
    const H = 1 / 120, FAST = test ? 8 : 1;
    const bot = () => { const t = sample(me.prof.brake, me.s + me.v * .15); return { steer: 0, gas: me.v < t ? 1 : 0, brake: me.v > t + 1.5 ? 1 : 0 }; };
    const show = dt => { // 置く。スタート前は、同じ速さで近づいてくる
      const off = cd > 0 ? -cd * V0 : 0;
      for (const [c, v] of V) { const p = pos(c.s + off, c.d); if (!off) { p.x = c.x; p.z = c.z; } S.place(v, p, off ? p.th : c.head, c.v, dt, { steer: (c.course - p.th) * .5 + c.slip * 1.5, brake: c.brake }); if (c === me) { p.course = off ? p.th : c.course; S.camera(v, p, dt || 1, c.v, c); } }
      if (gv) { const g = cd <= 0 && ghostAt(ghost.rec, R.t); gv.g.visible = !!g; if (g) { const p = pos(g.dist, g.d); S.place(gv, p, p.th, 40, dt); gd = (g.dist - me.dist) / Math.max(15, me.v); } else gd = null; }
      S.paintGuide(me);
    };
    show(0);
    const loop = now => {
      if (!on) return; raf = requestAnimationFrame(loop);
      const real = (now - last) / 1000; last = now; if (pause) return;
      const dt = Math.min(.05, real);
      if (cd > 0) { const b = Math.ceil(cd); cd -= dt; const n = Math.ceil(cd); if (cd <= 0) { cd = 0; hud.msg('GO!', 'go'); sfx.boost(); setTimeout(() => on && hud.msg(''), 900); } else if (n !== b && n <= 3) { hud.msg(String(n)); sfx.tap(); } }
      else {
        acc = Math.min(acc + (test ? Math.min(.1, real) : dt) * FAST, 1); const btn = test ? bot() : hud.input();
        while (acc >= H) { R.step(H, btn); acc -= H; if (me.hit > .6) seen = Math.max(seen, me.hit); }
        if (me.finished == null) { const a = me.s + me.v * .45, k = me.v > sample(me.prof.brake, a) + 1 ? 'brake' : me.v > sample(me.prof.coast, a) ? 'lift' : 'gas'; hud.cue(k === 'gas' ? (btn.gas ? '' : 'gas') : k === 'lift' ? (btn.gas ? 'lift' : '') : btn.brake ? '' : btn.gas ? 'lift' : 'brake', now); }
        else if (!endT) { endT = now; hud.cue('', now + 999); hud.msg('FINISH!', 'fin'); S.showGuide(false); sfx.fanfare(); }
        else if (now - endT > (test ? 300 : 2400)) { const out = { id, cfg, total: me.finished, place: R.place(), n: R.cars.length, rec: R.rec, tip: advice(R.log, assist) }; close(); result(out); return; }
      }
      me.hit = seen; show(dt); snd.update(me); seen = 0; me.hit = 0; S.effects([...V].map(([c, v]) => [v, c]), dt); S.render(); hud.update(R, now, me.finished == null ? gd : null);
      // 重いときは画質を1段ずつ下げる（次のレースでも、その画質から始める）
      frames++; ms += real * 1000; if (real > .024) slow++; if (frames % 90 === 0) { if (slow > 55 && S.quality < 3 && !test) { S.setQ(S.quality + 1); state.race.quality = S.quality; } slow = 0; }
      if (test) window.__race = { t: R.t, v: me.v, s: me.s, cd, calls: S.info.calls, tris: S.info.triangles, ms: ms / frames };
    };
    raf = requestAnimationFrame(loop);
  }

  function result({ id, cfg, total, place, n, rec, tip }) {
    const r = state.race, old = r.best[id], t = +total.toFixed(2), first = old == null, best = first || t < old, rw = [['完走', 30]];
    r.fuel = Math.max(0, r.fuel - 1); r.runs++;
    if (best) { r.best[id] = t; if (!first) rw.push(['ベスト更新', 50]); }
    if (place === 1) { r.wins++; rw.push(['1位', 50]); }
    if (r.bestAll == null || t < r.bestAll) { r.bestAll = t; r.ghost = { car: id, cfg, total: t, rec }; }
    save(true); rw.forEach(([w, g]) => addGP(g, w, true)); checkAchievements(); sfx.coin();
    app.innerHTML = `${topbar('🏁 レースの結果')}<div class="page result-page race-result"><div class="result-hero ${place === 1 ? 'win' : ''}">
        <div class="en rh-pos">${place}<small>/${n}</small></div><div class="en rh-label">${place}位${place === 1 ? '！ おめでとう' : ''}</div><div class="rh-score en">${fmtTime(t)}<small> 秒</small></div>
        ${first ? '<div class="hl">はじめての記録！</div>' : best ? `<div class="hl">ベスト更新！　${(old - t).toFixed(2)}秒 速くなった</div>` : `<div class="muted">この車のベスト ${fmtTime(old)} 秒</div>`}
        <div class="rh-gp en">+${rw.reduce((a, x) => a + x[1], 0)} GP</div><div class="small">${rw.map(([w, g]) => `${w} +${g}`).join('　')}</div></div>
      <div class="panel"><div class="panel-title">次に速くなるコツ</div><p>${tip}</p></div>
      <div class="row wrap result-btns"><button class="btn btn-red btn-lg" data-act="again">もう一度　⛽${r.fuel}/${FUEL_MAX}</button><a class="btn" href="#/garage">ガレージ</a><a class="btn" href="#/home">ホーム</a></div></div>`;
    app.onclick = e => { if (e.target.closest('[data-act=again]')) entry(); };
  }
  return () => { dead = true; stop?.(); app.onclick = null; };
}
