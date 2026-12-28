// レースの音（WebAudio で合成）：エンジン・タイヤ・風
export function raceSound(on) {
  let c = null; if (on) try { c = new (window.AudioContext || window.webkitAudioContext)(); } catch {}
  if (!c) return { update() {}, stop() {} };
  const wake = () => c.resume().catch(() => {}); wake(); // スタートのタップの中で音を有効にする（iPad）
  const out = c.createGain(); out.gain.value = 0; out.connect(c.destination);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; const eg = c.createGain(); eg.gain.value = .1; lp.connect(eg).connect(out);
  const osc = [['sawtooth', 1, .5], ['square', .5, .35], ['sawtooth', 1.51, .18]].map(([type, r, v]) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; g.gain.value = v; o.connect(g).connect(lp); o.start(); return [o, r]; });
  const buf = c.createBuffer(1, c.sampleRate, c.sampleRate), a = buf.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
  const noise = (type, f, q) => { const n = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); n.buffer = buf; n.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; n.connect(b).connect(g).connect(out); n.start(); return g; };
  const tire = noise('bandpass', 1500, 5), wind = noise('lowpass', 600, .5), bump = noise('lowpass', 180, .5);
  const GEARS = [0, 16, 26, 36, 47, 60, 90]; let dead = false;
  const set = (p, v, t = .05) => p.setTargetAtTime(v, c.currentTime, t);
  return {
    update(p) {
      if (dead) return; if (c.state === 'suspended') wake();
      set(out.gain, document.hidden ? 0 : 1, .1);
      let g = 1; while (g < 6 && p.v > GEARS[g]) g++;
      const r = (p.v - GEARS[g - 1] * .55) / (GEARS[g] - GEARS[g - 1] * .55), hz = 55 + 125 * r;
      osc.forEach(([o, k]) => set(o.frequency, hz * k, .03));
      set(lp.frequency, (p.gas ? 900 : 380) + r * 900); set(eg.gain, p.gas ? .1 : .055);
      set(tire.gain, Math.min(.12, Math.max(0, p.over - .03) * .7)); set(wind.gain, (p.v / 60) ** 2 * .07); if (p.hit > .6) { bump.gain.cancelScheduledValues(c.currentTime); bump.gain.setValueAtTime(.5, c.currentTime); bump.gain.setTargetAtTime(0, c.currentTime + .05, .08); }
    },
    stop() { if (dead) return; dead = true; set(out.gain, 0, .08); setTimeout(() => c.close(), 400); },
  };
}
