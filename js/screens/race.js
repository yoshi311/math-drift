// オーバルレース（タイムアタック）：エントリー → カウントダウン → 1周 → リザルト
// 燃料を1使って走る。ライバル3台と、自分のベストのゴーストが一緒に走る
import * as THREE from '../vendor/three/three.module.min.js';
import { state, save } from '../state.js';
import { esc, sfx, confirmBox } from '../util.js';
import { go } from '../router.js';
import { topbar, chara } from '../ui.js';
import { carById } from '../../data/cars.js';
import { carStats } from '../../data/parts.js';
import { CHARS } from '../../data/story/index.js';
import { GRADES } from '../../data/curriculum/index.js';
import { carSVG, getConfig, defaultConfig } from '../components/car-render.js';
import { buildCar, loadModel, setModelKeep, disposeCar, webglOK } from '../components/car3d.js';
import { addGP, addFuel, FUEL_MAX, checkAchievements } from '../gamify.js';
import { buildTrack, skyScene, pose, L } from '../race/track.js';
import { perf, makeCar, createRace, ghostAt, LAPS } from '../race/sim.js';
import { createHud, fmtTime } from '../race/hud.js';

// ライバル：今進んでいる章の前後3人（あとの章ほど速い）
export function pickRivals() {
  const chs = GRADES.flatMap(g => g.chapters);
  let i = chs.findIndex(ch => !state.battles[ch.id]?.cleared); if (i < 0) i = chs.length - 1;
  const lo = Math.max(0, Math.min(chs.length - 3, i - 1));
  return [0, 1, 2].map(k => {
    const ci = lo + k, ch = chs[ci], ps = 125 + ci * 22;
    return { ci, char: ch.rival.char, car: ch.rival.car, name: CHARS[ch.rival.char]?.name || '', color: CHARS[ch.rival.char]?.color || '#ff2d55',
      spec: { ps, kg: 1150, power: Math.round(ps / 4.2), grip: 52 + ci * 2, aero: 30 }, ai: { limit: .9 + ci * .005, power: 1, offset: (k - 1) * 1.5 } };
  });
}
export function playerSpec(carId) {
  const car = carById(carId), cfg = getConfig(state, carId), st = carStats(car, cfg);
  return { ps: car.ps, kg: car.kg, power: st.power, grip: st.grip, aero: st.aero, gear: cfg.gear || 0, df: cfg.df || 0 };
}

export function raceScreen(app) {
  const test = new URLSearchParams(location.hash.split('?')[1] || '').get('test') === '1';
  let cleanup = null;
  entry();

  function entry() {
    const r = state.race, carId = state.garage.current, car = carById(carId);
    const rivals = pickRivals();
    const fuel = r.fuel;
    app.innerHTML = `${topbar('🏁 オーバルレース')}
    <div class="page race-entry">
      <section class="panel neon re-main">
        <div class="panel-title">MATH DRIFT SPEEDWAY　1周1.55km タイムアタック${LAPS > 1 ? ` × ${LAPS}周` : ''}</div>
        <div class="re-car">${carSVG(carId, getConfig(state, carId))}</div>
        <div class="re-info">
          <h2>${esc(car.name)}</h2>
          <div class="re-recs">
            <div><small>この車のベスト</small><b class="en">${fmtTime(r.best[carId])}</b></div>
            <div><small>走った回数</small><b class="en">${r.runs || 0}<i class="muted" style="font-size:.6em;font-style:normal"> 回（1位 ${r.wins || 0}）</i></b></div>
            <div><small>ゴースト</small><b class="en">${r.ghost ? fmtTime(r.ghost.total) : '---'}</b>${r.ghost ? `<small>${esc(carById(r.ghost.car).name)}</small>` : ''}</div>
          </div>
          <div class="fuel">⛽ 燃料 ${Array.from({ length: FUEL_MAX }, (_, i) => `<i class="${i < fuel ? 'on' : ''}"></i>`).join('')} <b class="en">${fuel}/${FUEL_MAX}</b></div>
          ${fuel ? '' : `<p class="re-nofuel">燃料がありません。<b>ステップをクリア</b>すると燃料がもらえます（初クリア＋2、★アップ＋1、ライバル撃破＋2、今日のメンテ＋1）。</p>`}
          <div class="row wrap re-btns">
            <button class="btn btn-red btn-lg" data-act="start" ${fuel ? '' : 'disabled'}>スタート ▶ <small>（燃料を1使う）</small></button>
            <a class="btn" href="#/garage">ガレージで車を変える</a>
          </div>
          <div class="set-row"><span>ハンドルアシスト</span>
            <button class="btn btn-sm ${state.settings.raceAssist ? 'btn-primary' : ''}" data-assist="1">ON</button>
            <button class="btn btn-sm ${state.settings.raceAssist ? '' : 'btn-primary'}" data-assist="0">OFF</button>
          </div>
          <p class="muted small">アシストONなら、アクセルを押しているだけで走れる。ハンドルで外側・内側を選び、コーナーの手前でアクセルをゆるめるとタイムが縮む。</p>
        </div>
      </section>
      <section class="panel">
        <div class="panel-title">RIVALS　いっしょに走るライバル</div>
        <div class="re-rivals">${rivals.map(rv => `<div class="re-rv"><span class="rv-chara">${chara(rv.char, 'normal')}</span><b style="color:${rv.color}">${esc(rv.name)}</b><small>${esc(carById(rv.car)?.name || '')}</small></div>`).join('')}</div>
      </section>
      <section class="panel small muted">操作：左下の ◀ ▶ でハンドル、右下でアクセル・ブレーキ。2本の指で同時に押せるよ。キーボードなら矢印キー。</section>
    </div>`;
    app.onclick = async e => {
      const a = e.target.closest('[data-act],[data-assist]'); if (!a) return;
      if (a.dataset.assist) { state.settings.raceAssist = a.dataset.assist === '1'; save(); entry(); return; }
      if (a.dataset.act === 'start' && state.race.fuel > 0) {
        if (!webglOK()) { a.textContent = 'この端末では3D表示が使えません'; return; }
        state.race.fuel--; save(true);
        app.onclick = null;
        cleanup = await run(carId, rivals);
      }
    };
  }

  async function run(carId, rivals) {
    setModelKeep(6);
    app.innerHTML = `<div class="race-screen"><canvas class="race-cv"></canvas><div class="race-loading en">LOADING…</div></div>`;
    const wrapEl = app.querySelector('.race-screen'), canvas = app.querySelector('.race-cv');
    const ghost = state.race.ghost;
    await Promise.all([carId, ...rivals.map(r => r.car), ghost?.car].filter(Boolean).map(id => loadModel(id)));
    if (!wrapEl.isConnected) { setModelKeep(3); return () => {}; }
    app.querySelector('.race-loading').remove();

    // 3D
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog('#cfe3f5', 350, 1400);
    const pm = new THREE.PMREMGenerator(renderer);
    const envSc = skyScene();
    scene.environment = pm.fromScene(envSc, .04).texture;
    const sky = new THREE.Group(); skyScene().children.forEach(o => sky.add(o)); scene.add(sky);
    scene.add(new THREE.HemisphereLight('#dfeaff', '#4b5a3c', 1.1));
    const sun = new THREE.DirectionalLight('#fff6e8', 2.4); sun.position.set(300, 500, 200); scene.add(sun);
    const track = buildTrack(); scene.add(track);
    const camera = new THREE.PerspectiveCamera(62, 16 / 9, .3, 2600);

    const mkMesh = (id, cfg) => { const g = new THREE.Group(), m = buildCar(id, cfg); m.position.x = -m.userData.len / 2; g.add(m); scene.add(g); return g; };
    const cfgMe = getConfig(state, carId);
    const me = makeCar('me', perf(playerSpec(carId)), -16, -2.5);
    const rv = rivals.map((r, k) => { const c = makeCar(r.char, perf(r.spec), [-8, -8, -16][k], [2.5, -2.5, 2.5][k], { ai: r.ai }); c.color = r.color; return c; });
    const meshes = new Map([[me, mkMesh(carId, cfgMe)], ...rv.map((c, k) => [c, mkMesh(rivals[k].car, defaultConfig(carById(rivals[k].car)))])]);
    let gMesh = null;
    if (ghost) {
      gMesh = mkMesh(ghost.car, ghost.cfg || defaultConfig(carById(ghost.car)));
      gMesh.traverse(o => { if (!o.isMesh) return; const conv = x => { const c = x.clone(); c.transparent = true; c.opacity = .32; c.depthWrite = false; c.userData.own = true; return c; }; o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material); o.renderOrder = 2; });
    }
    const R = createRace({ player: me, rivals: rv, assistOn: test || state.settings.raceAssist });
    const hud = createHud(wrapEl, { names: [me, ...rv] });

    const resize = () => { const w = wrapEl.clientWidth, h = wrapEl.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    resize(); window.addEventListener('resize', resize);

    const P = {}, F = new THREE.Vector3(), U = new THREE.Vector3(), Rt = new THREE.Vector3(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), QY = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    const place = (g, s, d, vd = 0, v = 1) => {
      pose(s, d, P);
      F.set(...P.f); U.set(...P.up); Rt.crossVectors(F, U).normalize(); F.crossVectors(U, Rt).normalize();
      M4.makeBasis(F, U, Rt); Q.setFromRotationMatrix(M4);
      QY.setFromAxisAngle(Y, -Math.atan2(vd, Math.max(v, 4)) * .8);
      g.quaternion.copy(Q).multiply(QY);
      g.position.set(P.x, P.y, P.z);
    };
    const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmp = new THREE.Vector3();
    const placeCam = (dt, snap) => {
      const g = meshes.get(me);
      F.set(1, 0, 0).applyQuaternion(g.quaternion); F.y = 0; F.normalize();
      const want = tmp.copy(g.position).addScaledVector(F, -5.4); want.y += 1.85;
      const k = snap ? 1 : 1 - Math.exp(-dt * 7);
      camPos.lerp(want, k); camLook.lerp(g.position.clone().addScaledVector(F, 6).add(new THREE.Vector3(0, .85, 0)), snap ? 1 : 1 - Math.exp(-dt * 10));
      camera.position.copy(camPos); camera.lookAt(camLook);
      camera.fov = 54 + Math.min(10, me.v * .15); camera.updateProjectionMatrix();
      sky.position.copy(camera.position);
    };
    const drawAll = () => {
      for (const [c, g] of meshes) place(g, c.s, c.d, c.vd, c.v);
      if (gMesh) { const gp = ghostAt(ghost.rec, R.t); gMesh.visible = !!gp && !gp.done && R.started; if (gp) place(gMesh, gp.s, gp.d); }
    };
    drawAll(); placeCam(0, true);

    // カウントダウン
    let raf = 0, alive = true, last = performance.now(), acc = 0, cd = test ? .3 : 3.4, finishT = null, frames = 0, ftSum = 0;
    const speed = test ? 6 : 1, H = 1 / 120;
    const loop = now => {
      if (!alive) return;
      const dt = Math.min(.1, (now - last) / 1000); last = now;
      const t0 = performance.now();
      if (!R.started) {
        const before = Math.ceil(cd); cd -= dt * (test ? 1 : 1);
        if (cd <= 0) { R.started = true; hud.msg('GO!', 'go'); sfx.boost(); setTimeout(() => alive && hud.msg(''), 900); }
        else { const n = Math.ceil(cd); if (n !== before && n <= 3) { hud.msg(String(n), 'cd'); sfx.rev?.(); } }
      } else {
        acc += dt * speed;
        let n = 0;
        const inp = test ? { steer: 0, throttle: 1, brake: 0 } : hud.input();
        while (acc >= H && n++ < 120) { R.step(H, inp); acc -= H; }
        if (me.finished != null && finishT == null) { finishT = now; hud.msg('FINISH', 'fin'); sfx.fanfare(); }
        if (finishT != null && now - finishT > (test ? 300 : 2600)) { alive = false; done(); return; }
      }
      drawAll(); placeCam(R.started ? dt * speed : dt);
      renderer.render(scene, camera);
      let gd = null;
      if (ghost && R.started && me.finished == null) { const gp = ghostAt(ghost.rec, R.t); if (gp && !gp.done) gd = (gp.dist - me.dist) / Math.max(me.v, 8); }
      hud.update(R, now, gd);
      frames++; ftSum += performance.now() - t0; window.__raceStats = { frames, avgMs: ftSum / frames, t: R.t };
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    hud.el.querySelector('[data-act=exit]').onclick = async () => {
      const ok = await confirmBox('レースをやめる？', '使った燃料はもどりません。');
      if (ok) { dispose(); entry(); }
    };

    function dispose() {
      alive = false; cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      hud.destroy();
      for (const g of meshes.values()) disposeCar(g);
      if (gMesh) disposeCar(gMesh);
      track.traverse(o => { if (o.geometry) o.geometry.dispose(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => { x.map?.dispose(); x.dispose(); }); });
      scene.environment?.dispose(); pm.dispose();
      renderer.dispose(); renderer.forceContextLoss?.();
      setModelKeep(3);
    }
    function done() {
      const pos = R.position(), total = me.finished, bestLap = Math.min(...me.laps);
      dispose();
      result({ carId, cfg: cfgMe, total, laps: me.laps, bestLap, pos, n: R.cars.length, rec: R.ghostRec });
    }
    cleanup = dispose;
    return () => { if (alive) dispose(); };
  }

  function result({ carId, cfg, total, laps, bestLap, pos, n, rec }) {
    const r = state.race;
    const oldBest = r.best[carId], oldAll = r.ghost?.total ?? null;
    const newBest = oldBest == null || total < oldBest, newAll = oldAll == null || total < oldAll;
    const rewards = [['完走', 30]];
    if (newBest) { r.best[carId] = +total.toFixed(2); if (oldBest != null) rewards.push(['この車のベスト更新', 50]); }
    if (r.bestLap[carId] == null || bestLap < r.bestLap[carId]) r.bestLap[carId] = +bestLap.toFixed(2);
    if (r.bestLapAll == null || bestLap < r.bestLapAll) r.bestLapAll = +bestLap.toFixed(2);
    if (pos === 1) { rewards.push(['1位', 50]); r.wins = (r.wins || 0) + 1; }
    r.runs = (r.runs || 0) + 1;
    if (newAll) r.ghost = { car: carId, cfg, total: +total.toFixed(2), rec };
    save();
    rewards.forEach(([why, g]) => addGP(g, why, true));
    const gp = rewards.reduce((a, x) => a + x[1], 0);
    checkAchievements();
    sfx.coin();
    app.innerHTML = `${topbar('🏁 オーバルレース　リザルト', { back: '#/race' })}
    <div class="page result-page race-result">
      <div class="result-hero ${pos === 1 ? 'win' : ''}">
        <div class="en rh-pos">P${pos}<small> / ${n}</small></div>
        <div class="en rh-label">${pos === 1 ? 'WINNER!' : 'FINISH'}</div>
        <div class="rh-score en">${fmtTime(total)}</div>
        ${newBest ? `<div class="rh-gp en">${oldBest == null ? 'FIRST RECORD' : 'NEW RECORD!'}</div>` : `<div class="muted">この車のベスト ${fmtTime(oldBest)}（あと ${(total - oldBest).toFixed(2)} 秒）</div>`}
        ${laps.length < 2 ? '' : `<div class="rr-laps">${laps.map((t, i) => `<div class="${t === bestLap ? 'best' : ''}"><small>LAP ${i + 1}</small><b class="en">${fmtTime(t)}</b></div>`).join('')}</div>`}
        <div class="rh-gp en">+${gp} GP</div>
        ${rewards.map(([w, g]) => `<div class="small">${w}　+${g}GP</div>`).join('')}
        ${newAll && oldAll != null ? '<div class="small hc">ゴーストを、この走りに入れかえたよ</div>' : ''}
      </div>
      <div class="row wrap result-btns">
        <button class="btn btn-red btn-lg" data-act="again" ${state.race.fuel ? '' : 'disabled'}>もう一度走る（燃料 ${state.race.fuel}/${FUEL_MAX}）</button>
        <a class="btn" href="#/garage">ガレージでチューニング</a>
        <a class="btn" href="#/home">ホームへ</a>
      </div>
    </div>`;
    app.onclick = e => { if (e.target.closest('[data-act=again]')) { app.onclick = null; entry(); } };
  }

  return () => { if (cleanup) cleanup(); app.onclick = null; };
}
