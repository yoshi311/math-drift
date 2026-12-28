// レース中の表示（順位・周回・タイム・ゴーストとの差・ミニマップ・スピード）と、操作ボタン
import { mapPath, mapXY, at } from './track.js';
import { LAPS } from './sim.js';

export const fmtTime = t => {
  if (t == null || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
};

export function createHud(root, { names }) {
  const mp = mapPath(.115, 8);
  const el = document.createElement('div');
  el.className = 'race-hud';
  el.innerHTML = `
    <div class="rc-top">
      <button class="rc-exit" data-act="exit" aria-label="やめる">✕</button>
      <div class="rc-box rc-pos"><small class="en">POS</small><b class="en"><span class="v-pos">-</span><i>/${names.length}</i></b></div>
      <div class="rc-box rc-lap"><small class="en">LAP</small><b class="en"><span class="v-lap">1</span><i>/${LAPS}</i></b></div>
      <div class="rc-box rc-time"><small class="en">TIME</small><b class="en v-time">0:00.00</b><span class="en v-delta"></span></div>
      <svg class="rc-map" viewBox="0 0 ${mp.w.toFixed(0)} ${mp.h.toFixed(0)}"><path d="${mp.d}" fill="none" stroke="#9aa4ba" stroke-width="5" stroke-linejoin="round"/><g class="dots"></g></svg>
    </div>
    <div class="rc-msg en"></div>
    <div class="rc-laps"></div>
    <div class="rc-speed"><b class="en v-kmh">0</b><small class="en">km/h</small></div>
    <div class="rc-pad left">
      <button class="pad pad-l" data-k="left" aria-label="左">◀</button>
      <button class="pad pad-r" data-k="right" aria-label="右">▶</button>
    </div>
    <div class="rc-pad right">
      <button class="pad pad-brake" data-k="brake">ブレーキ</button>
      <button class="pad pad-gas" data-k="gas">アクセル</button>
    </div>`;
  root.appendChild(el);
  const $ = s => el.querySelector(s);
  // 操作：指ごとに押しているボタンを覚える（2本の指で同時に押せる）
  const keys = { left: false, right: false, gas: false, brake: false };
  const ptr = new Map();
  const sync = () => {
    for (const k in keys) keys[k] = false;
    for (const k of ptr.values()) if (k) keys[k] = true;
    for (const k of Object.keys(kb)) if (kb[k]) keys[k] = true;
    el.querySelectorAll('.pad').forEach(b => b.classList.toggle('on', keys[b.dataset.k]));
  };
  const keyAt = (x, y) => { const b = document.elementFromPoint(x, y)?.closest('.pad'); return b && el.contains(b) ? b.dataset.k : null; };
  const down = e => { const b = e.target.closest('.pad'); if (!b) return; e.preventDefault(); ptr.set(e.pointerId, b.dataset.k); sync(); };
  const move = e => { if (!ptr.has(e.pointerId)) return; ptr.set(e.pointerId, keyAt(e.clientX, e.clientY)); sync(); };
  const up = e => { if (!ptr.has(e.pointerId)) return; ptr.delete(e.pointerId); sync(); };
  el.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  el.addEventListener('contextmenu', e => e.preventDefault());
  const kb = {};
  const KM = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'gas', ' ': 'gas', ArrowDown: 'brake' };
  const kd = e => { const k = KM[e.key]; if (!k) return; e.preventDefault(); kb[k] = true; sync(); };
  const ku = e => { const k = KM[e.key]; if (!k) return; kb[k] = false; sync(); };
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);

  let lastSlow = 0;
  return {
    el, keys,
    input() { return { steer: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), throttle: keys.gas ? 1 : 0, brake: keys.brake ? 1 : 0 }; },
    msg(html, cls = '') { const m = $('.rc-msg'); m.innerHTML = html; m.className = 'rc-msg en ' + cls; },
    update(R, now, ghostDelta) {
      const p = R.player;
      $('.v-kmh').textContent = Math.round(p.v * 3.6);
      if (now - lastSlow < 90) return;
      lastSlow = now;
      $('.v-pos').textContent = R.position();
      $('.v-lap').textContent = Math.min(LAPS, p.lap + 1);
      $('.v-time').textContent = fmtTime(p.finished ?? Math.max(0, R.t));
      const dl = $('.v-delta');
      if (ghostDelta == null) dl.textContent = '';
      else { dl.textContent = (ghostDelta > 0 ? '+' : '−') + Math.abs(ghostDelta).toFixed(2); dl.className = 'en v-delta ' + (ghostDelta > 0 ? 'r' : 'g'); }
      $('.rc-laps').innerHTML = p.laps.map((t, i) => `<div><small>LAP${i + 1}</small> <b class="en">${fmtTime(t)}</b></div>`).join('');
      const dots = R.cars.map((c, i) => { const q = at(c.s); const [x, y] = mapXY(q.x, q.z, .115, 8); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${c === p ? 9 : 6.5}" fill="${c === p ? '#00e5ff' : c.color || '#ff2d55'}" stroke="#000" stroke-width="1.5"/>`; });
      $('.dots').innerHTML = dots.join('');
    },
    destroy() {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku);
      el.remove();
    },
  };
}
