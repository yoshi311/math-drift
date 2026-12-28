// レース中の表示と操作ボタン
import { L, at, pos } from './course.js';

export const fmtTime = t => t == null || !isFinite(t) ? '--.--' : t < 60 ? t.toFixed(2) : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const K = .2, mx = x => 8 + (x + 145) * K * .88 + 20, mz = z => 6 + (z + 135) * K;

export function createHud(root, total) {
  let d = ''; for (let s = 0; s <= L; s += 14) { const c = at(s); d += (s ? 'L' : 'M') + mx(c.x).toFixed(1) + ' ' + mz(c.z).toFixed(1); }
  const el = document.createElement('div'); el.className = 'rc-hud';
  const a = pos(0, -14), b = pos(0, 14);
  el.innerHTML = `<div class="rc-top"><button class="rc-exit" aria-label="やめる">✕</button>
      <div class="rc-box"><small>順位</small><b class="en"><span class="v-pos">-</span><i>/${total}</i></b></div>
      <div class="rc-box rc-time"><small>タイム</small><b class="en v-time">0.00</b></div><div class="rc-delta en"></div>
      <svg class="rc-map" viewBox="-30 0 160 62"><path d="${d}Z"/><path class="st" d="M${mx(a.x)} ${mz(a.z)}L${mx(b.x)} ${mz(b.z)}"/><g></g></svg></div>
    <div class="rc-msg en"></div><div class="rc-cue"></div><div class="rc-draft">スリップストリーム！　前の車のうしろは速い</div>
    <div class="rc-speed"><b class="en">0</b><small class="en">km/h</small><div class="rc-bar"><i></i><u></u></div></div>
    <div class="rc-pads l"><button class="pad" data-k="left" aria-label="左">◀</button><button class="pad" data-k="right" aria-label="右">▶</button></div>
    <div class="rc-pads r"><button class="pad brake" data-k="brake">ブレーキ</button><button class="pad gas" data-k="gas">アクセル</button></div>`;
  root.append(el);
  const $ = q => el.querySelector(q), keys = {}, ptr = new Map(), kb = {}, pads = [...el.querySelectorAll('.pad')];
  const sync = () => { for (const k of ['left', 'right', 'gas', 'brake']) keys[k] = !!kb[k] || [...ptr.values()].includes(k); pads.forEach(p => p.classList.toggle('on', keys[p.dataset.k])); };
  const pick = e => { const p = document.elementFromPoint(e.clientX, e.clientY)?.closest('.pad'); return p && el.contains(p) ? p.dataset.k : null; };
  const on = [[el, 'pointerdown', e => { const p = e.target.closest('.pad'); if (!p) return; e.preventDefault(); ptr.set(e.pointerId, p.dataset.k); sync(); }],
    [window, 'pointermove', e => { if (ptr.has(e.pointerId)) { ptr.set(e.pointerId, pick(e)); sync(); } }], [window, 'pointerup', e => { ptr.delete(e.pointerId); sync(); }], [window, 'pointercancel', e => { ptr.delete(e.pointerId); sync(); }],
    [window, 'blur', () => { ptr.clear(); for (const k in kb) kb[k] = false; sync(); }], [el, 'contextmenu', e => e.preventDefault()], [el, 'touchstart', e => { if (e.target.closest('.pad')) e.preventDefault(); }],
    ...['keydown', 'keyup'].map(t => [window, t, e => { const k = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'gas', ' ': 'gas', ArrowDown: 'brake' }[e.key]; if (!k) return; e.preventDefault(); kb[k] = t === 'keydown'; sync(); }])];
  on.forEach(([t, n, f]) => t.addEventListener(n, f, { passive: false })); sync();
  let last = 0, cue = '', cueT = 0;
  return {
    el, input: () => ({ steer: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), gas: keys.gas ? 1 : 0, brake: keys.brake ? 1 : 0 }),
    msg(t, cls = '') { const m = $('.rc-msg'); m.textContent = t; m.className = 'rc-msg en ' + cls; },
    // 合図：gas（押す）/ lift（離す）/ brake。ちらつかないように、少しの間は変えない
    cue(k, now) { if (k === cue || now - cueT < 260) return; cue = k; cueT = now; const c = $('.rc-cue'); c.className = 'rc-cue ' + k; c.textContent = { lift: 'アクセルを はなす！', brake: 'ブレーキ！', gas: 'アクセルを おす！' }[k] || ''; },
    update(R, now, delta) {
      const p = R.player; $('.rc-speed b').textContent = Math.round(p.v * 3.6); $('.rc-bar i').style.width = Math.min(100, p.use * 78) + '%'; $('.rc-bar').classList.toggle('hot', p.over > .06);
      if (now - last < 80) return; last = now;
      $('.v-pos').textContent = R.place(); $('.v-time').textContent = fmtTime(p.finished ?? R.t); $('.rc-draft').classList.toggle('on', p.draft > .45 && p.finished == null);
      const dl = $('.rc-delta'); dl.textContent = delta == null ? '' : `ゴースト ${delta > 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)}`; dl.className = 'rc-delta en ' + (delta > 0 ? 'r' : 'g');
      $('.rc-map g').innerHTML = [...R.cars].reverse().map(c => `<circle cx="${mx(c.x).toFixed(1)}" cy="${mz(c.z).toFixed(1)}" r="${c === p ? 4.6 : 3.4}" fill="${c === p ? '#00e5ff' : c.color}"/>`).join('');
    },
    destroy() { on.forEach(([t, n, f]) => t.removeEventListener(n, f)); el.remove(); },
  };
}
