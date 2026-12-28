// エアロ・ワイドボディ：glbの車体の表面を測り、その形に沿わせて作る（単位 m。前が +x、上が +y、中心が z=0）
import * as THREE from '../vendor/three/three.module.min.js';

const C = .02; // 測る細かさ（2cm）
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const median = a => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : NaN; };
const smooth = (a, r = 2, n = 1) => { for (let k = 0; k < n; k++) a = a.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++) { s += a[j]; c++; } return s / c; }); return a; };

// ===== 表面の地図：横（x,y → 半幅）と上（x,|z| → 高さ） =====
// body：ホイールを外した車体、wheels：{FL,FR,RL,RR} の中心（.r つき）
export function measure(body, len, wheels) {
  const nx = Math.ceil(len / C) + 12, ny = 90, nz = 60, side = new Float32Array(nx * ny).fill(-1), top = new Float32Array(nx * nz).fill(-1);
  const V = new THREE.Vector3(), low = [];
  const fw = Object.values(wheels).filter(w => w.x > len / 2), rw = Object.values(wheels).filter(w => w.x <= len / 2);
  const avg = (l, k) => l.reduce((s, w) => s + (k === 'z' ? Math.abs(w[k]) : w[k]), 0) / (l.length || 1);
  const F = { x: avg(fw, 'x'), y: avg(fw, 'y'), z: avg(fw, 'z'), r: avg(fw, 'r') }, R = { x: avg(rw, 'x'), y: avg(rw, 'y'), z: avg(rw, 'z'), r: avg(rw, 'r') };
  const plot = (map, w, h, u0, v0, d0, u1, v1, d1, u2, v2, d2) => { // 三角形を地図に描く（大きいほうを残す）
    const a = Math.max(0, Math.floor(Math.min(u0, u1, u2))), b = Math.min(w - 1, Math.ceil(Math.max(u0, u1, u2))), c = Math.max(0, Math.floor(Math.min(v0, v1, v2))), d = Math.min(h - 1, Math.ceil(Math.max(v0, v1, v2)));
    const det = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2); if (Math.abs(det) < 1e-9) return;
    for (let u = a; u <= b; u++) for (let v = c; v <= d; v++) {
      const p = ((v1 - v2) * (u - u2) + (u2 - u1) * (v - v2)) / det, q = ((v2 - v0) * (u - u2) + (u0 - u2) * (v - v2)) / det, r = 1 - p - q;
      if (p < -.01 || q < -.01 || r < -.01) continue;
      const z = p * d0 + q * d1 + r * d2, i = u * h + v; if (z > map[i]) map[i] = z;
    }
  };
  body.traverse(o => {
    if (!o.isMesh || !o.visible) return;
    const P = o.geometry.attributes.position, I = o.geometry.index?.array, n = I ? I.length : P.count, Q = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { V.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); Q[i * 3] = V.x; Q[i * 3 + 1] = V.y; Q[i * 3 + 2] = Math.abs(V.z); if (V.x > F.x + F.r + .02 && V.y < .6) low.push([V.x, V.y, Math.abs(V.z)]); }
    for (let t = 0; t < n; t += 3) {
      const [a, b, c] = I ? [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3] : [t * 3, t * 3 + 3, t * 3 + 6];
      plot(side, nx, ny, Q[a] / C, Q[a + 1] / C, Q[a + 2], Q[b] / C, Q[b + 1] / C, Q[b + 2], Q[c] / C, Q[c + 1] / C, Q[c + 2]);
      plot(top, nx, nz, Q[a] / C, Q[a + 2] / C, Q[a + 1], Q[b] / C, Q[b + 2] / C, Q[b + 1], Q[c] / C, Q[c + 2] / C, Q[c + 1]);
    }
  });
  const get = (m, h) => (u, v) => { // なめらかに読む（穴は無視）
    u /= C; v /= C; const i = Math.floor(u), j = Math.floor(v); let s = 0, k = 0;
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const x = i + a, y = j + b; if (x < 0 || x >= nx || y < 0 || y >= h) continue; const z = m[x * h + y]; if (z < 0) continue; const w = (1 - Math.abs(u - x)) * (1 - Math.abs(v - y)) + 1e-6; s += z * w; k += w; }
    return k ? s / k : -1;
  };
  const M = { len, F, R, side: get(side, ny), top: get(top, nz), low };
  // サイドの下端：前後のタイヤの間で、いちばん張り出した面の下のふち
  const xa = R.x + R.r + .12, xb = F.x - F.r - .12, ys = [];
  for (let x = xa; x < xb; x += .06) { let mx = 0; for (let y = .15; y < .7; y += C) mx = Math.max(mx, M.side(x, y)); for (let y = .08; y < .5; y += C) if (M.side(x, y) > mx - .1) { ys.push(y); break; } }
  M.sill = median(ys) || .2;
  // 前バンパーの下端
  const lo = low.filter(p => p[0] > len - .55 && p[2] < .55).map(p => p[1]).sort((a, b) => a - b); M.chin = clamp(lo[Math.floor(lo.length * .01)] ?? .2, .09, .34);
  return M;
}

// ===== 純正ウイングを外す =====
// つながった部品（島）のうち、箱 [x0,x1,y0,y1] にすっぽり入り、上のはしが y1 に近いものを消す
const STOCK = { r32: [.09, .5, .92, 1.11], gc8: [.09, .5, .93, 1.23], s15: [.05, .51, .83, 1.03], a80: [.06, .58, .89, 1.19], fd3s: [.08, .52, .81, 1.04], ct9a: [.03, .45, 1.04, 1.35], r34: [.1, .48, .96, 1.22], r35: [.11, .59, 1.01, 1.16] };
const CUT = new Map();
export function cutStockWing(id, body) {
  const box = STOCK[id]; if (!box) return;
  if (!CUT.has(id)) CUT.set(id, new Map());
  const memo = CUT.get(id), v = new THREE.Vector3(); let no = 0;
  body.traverse(o => {
    if (!o.isMesh || !o.geometry.index) return; const k = no++;
    if (!memo.has(k)) {
      const P = o.geometry.attributes.position, I = o.geometry.index.array, n = P.count, par = new Int32Array(n), at = new Map(), X = new Float32Array(n), Y = new Float32Array(n); let near = false;
      const f = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); X[i] = v.x; Y[i] = v.y; par[i] = i; if (v.x < box[1] && v.y > box[2]) near = true; const q = Math.round(v.x * 2000) + ',' + Math.round(v.y * 2000) + ',' + Math.round(v.z * 2000), j = at.get(q); if (j === undefined) at.set(q, i); else par[i] = j; }
      let out = null;
      if (near) {
        for (let t = 0; t < I.length; t += 3) { const a = f(I[t]); par[f(I[t + 1])] = a; par[f(I[t + 2])] = a; }
        const ok = new Uint8Array(n).fill(1), hi = new Float32Array(n);
        for (let i = 0; i < n; i++) { const r = f(i); if (X[i] < box[0] - .02 || X[i] > box[1] + .02 || Y[i] < box[2] - .02 || Y[i] > box[3] + .02) ok[r] = 0; hi[r] = Math.max(hi[r], Y[i]); }
        const keep = []; for (let t = 0; t < I.length; t += 3) { const r = f(I[t]); if (!(ok[r] && hi[r] > box[3] - .14)) keep.push(I[t], I[t + 1], I[t + 2]); }
        if (keep.length < I.length) out = keep;
      }
      memo.set(k, out);
    }
    const keep = memo.get(k); if (keep) { o.geometry = o.geometry.clone(); o.geometry.setIndex(keep); o.userData.shared = false; }
  });
}

// ===== 形を作る道具 =====
// 断面の列（frames[i] = 点の配列）をつないで面にする。角は、つながずにくっきり出す
function loft(frames, mat, { close = false, caps = true } = {}) {
  const pos = [], idx = [], m = frames[0].length, segs = close ? m : m - 1;
  for (let s = 0; s < segs; s++) {
    const b = pos.length / 3;
    frames.forEach(f => { pos.push(...f[s], ...f[(s + 1) % m]); });
    for (let i = 0; i < frames.length - 1; i++) { const k = b + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  if (caps && m > 2) for (const f of [frames[0], frames[frames.length - 1]]) { const b = pos.length / 3; f.forEach(p => pos.push(...p)); for (let i = 1; i < m - 1; i++) idx.push(b, b + i, b + i + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  let mt = mat; if (mat.side !== THREE.DoubleSide) { mt = mat.clone(); mt.side = THREE.DoubleSide; }
  const o = new THREE.Mesh(g, mt); o.castShadow = true; return o;
}
const mirror = frames => frames.map(f => f.map(([x, y, z]) => [x, y, -z]));
// 点の集まりを囲む外側の線（凸包）
function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = l => { const h = []; for (const q of l) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half(p.reverse())];
}
function resample(line, n) {
  const d = [0]; for (let i = 1; i < line.length; i++) d.push(d[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const out = []; let k = 0;
  for (let i = 0; i < n; i++) { const t = d[d.length - 1] * i / (n - 1); while (k < line.length - 2 && d[k + 1] < t) k++; const u = (t - d[k]) / ((d[k + 1] - d[k]) || 1); out.push([line[k][0] + (line[k + 1][0] - line[k][0]) * u, line[k][1] + (line[k + 1][1] - line[k][1]) * u]); }
  return out;
}
// 翼の断面（前 → 上 → 後ろ → 下）。ch：前後の長さ、th：厚み、cam：そり
function foil(ch, th, cam) {
  const up = [], dn = [], N = 9;
  for (let i = 0; i <= N; i++) { const t = .5 - .5 * Math.cos(Math.PI * i / N), y = 5 * th * (.2969 * Math.sqrt(t) - .126 * t - .3516 * t * t + .2843 * t ** 3 - .1015 * t ** 4), c = -4 * cam * t * (1 - t); up.push([-t * ch, c + y]); if (i && i < N) dn.unshift([-t * ch, c - y]); }
  return [...up, ...dn];
}

// ===== フロント：バンパーの下のふちを一周する =====
export function frontLip(M, lv, mats) {
  const g = new THREE.Group(), xs = M.F.x + M.F.r + .07;
  const band = M.low.filter(p => p[0] > xs && p[1] < M.chin + .2); if (band.length < 8) return g;
  const h = hull(band.flatMap(p => [[p[0], p[2]], [p[0], -p[2]]]));
  // 後ろ側の直線は使わない：右後ろ → 前 → 左後ろ の順に並べる
  const front = h.filter(p => p[0] > xs + .015).sort((a, b) => a[1] - b[1]); if (front.length < 4) return g;
  let line = resample(front, 49); line = [0, 1].reduce(l => { const x = smooth(l.map(p => p[0]), 1), z = smooth(l.map(p => p[1]), 1); return l.map((p, i) => i && i < 48 ? [x[i], z[i]] : p); }, line);
  const out = [.022, .045, .07][lv - 1], drop = [.03, .055, .045][lv - 1], y = M.chin;
  const fr = line.map((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(48, i + 1)], tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1, nx = tz / l, nz = -tx / l;
    const e = Math.min(1, Math.min(i, 48 - i) / 7), o = out * (.45 + .55 * e), at = (d, yy) => [p[0] + nx * d, yy, p[1] + nz * d];
    return lv === 3 ? [at(-.09, y + .012), at(.004, y + .012), at(o, y - .012), at(o, y - .026), at(-.12, y - .026)]
      : [at(-.05, y + .03), at(.006, y + .034), at(o * .75, y - drop * .5), at(o, y - drop), at(o * .9, y - drop - .012), at(-.09, y - drop - .008)];
  });
  g.add(loft(fr, mats.trim, { close: true }));
  if (lv === 3) for (const s of [-1, 1]) { // カナード（角にそえる小さな羽）と、両はしの板
    for (const [dy, w] of [[.17, .1], [.29, .08]]) {
      const pts = []; for (let i = 0; i <= 8; i++) { const x = xs + .1 + (M.len - xs - .32) * i / 8, z = M.side(x, y + dy + i * -.006); if (z > .3) pts.push([x, z, i]); }
      if (pts.length > 4) { const f = pts.map(([x, z, i], k) => { const o = w * Math.sin(Math.PI * Math.min(1, (k + .6) / pts.length)) + .004, yy = y + dy + .055 - i * .011; return [[x, yy, s * (z - .02)], [x, yy + .006, s * (z + o)], [x, yy - .004, s * (z + o)], [x, yy - .01, s * (z - .02)]]; }); g.add(loft(f, mats.trim, { close: true })); }
    }
    const [ex, ez] = s > 0 ? line[45] : line[3]; const pl = new THREE.Mesh(new THREE.BoxGeometry(.2, .1, .008), mats.trim); pl.position.set(ex + .02, y + .02, ez + s * .05); pl.castShadow = true; g.add(pl);
  }
  return g;
}

// ===== サイド：ドアの下のふちに沿う =====
export function sideSkirt(M, lv, mats, wide = 0) {
  const g = new THREE.Group(), a = M.R.x + M.R.r + .085, b = M.F.x - M.F.r - .085, n = 36, y = M.sill, hw = [];
  for (let i = 0; i <= n; i++) { const x = a + (b - a) * i / n; let z = 0; for (let k = 0; k < 6; k++) z = Math.max(z, M.side(x, y + .01 + k * C)); hw.push(z > .4 ? z : NaN); }
  const md = median(hw); if (!md) return g; const z = smooth(hw.map(v => Number.isFinite(v) && Math.abs(v - md) < .12 ? v : md), 3, 2);
  const o = [.03, .065][lv - 1], fr = z.map((w, i) => {
    const x = a + (b - a) * i / n, t = i / n, ends = Math.max(0, 1 - Math.min(t, 1 - t) * 7), e = o + wide * ends ** 2 + (lv === 2 ? .025 * (1 - t) ** 3 : 0), up = .075 + (lv === 2 ? .03 : 0) + ends ** 2 * .04;
    return lv === 1 ? [[x, y + up, w - .012], [x, y + up - .008, w + .008], [x, y + .012, w + e], [x, y - .022, w + e - .006], [x, y - .024, w - .1]]
      : [[x, y + up, w - .012], [x, y + up - .012, w + .012], [x, y + .03, w + e * .55], [x, y - .012, w + e], [x, y - .03, w + e], [x, y - .032, w - .1]];
  });
  for (const f of [fr, mirror(fr)]) g.add(loft(f, mats.trim, { close: true }));
  if (lv === 2) for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(.2, .085, .008), mats.trim); f.position.set(a + .12, y + .015, s * (z[2] + o + .015)); f.castShadow = true; g.add(f); }
  return g;
}

// ===== ワイドボディ：タイヤの上のふちを広げる =====
export const WIDE = [0, .035, .055]; // 片側の広がり（ホイールもこの分だけ外に出る）
export function fenders(M, lv, mats) {
  const g = new THREE.Group(), add = WIDE[lv], N = 44, mat = lv === 1 ? mats.trim : mats.paint;
  for (const [W, rear] of [[M.F, 0], [M.R, 1]]) {
    const e = W.z + .05; // このくらい外側に面があれば「フェンダー」とみなす
    const th = i => (-.1 + 1.2 * i / N) * Math.PI, edge = [];
    for (let i = 0; i <= N; i++) { const c = Math.cos(th(i)), s = Math.sin(th(i)); let r = NaN; for (let q = W.r * .92; q < W.r + .22; q += .008) { const z = M.side(W.x + c * q, W.y + s * q); if (z > e - .04 && z > .55) { r = q; break; } } edge.push(r); }
    const md = median(edge.slice(8, N - 7)) || W.r + .05; const r = smooth(edge.map(v => Number.isFinite(v) ? clamp(v, md - .03, md + .05) : md), 3, 3);
    const band = rear && lv === 2 ? .17 : lv === 2 ? .14 : .085, fr = [], bolts = [];
    let lz = NaN; const zAt = (x, y) => { const z = M.side(x, y); if (z > W.z) lz = z; return Number.isFinite(lz) ? lz : W.z + .1; };
    const zs = [], K = 6;
    for (let i = 0; i <= N; i++) { const c = Math.cos(th(i)), s = Math.sin(th(i)); zs.push(Array.from({ length: K + 1 }, (_, k) => zAt(W.x + c * (r[i] + band * k / K), Math.max(M.sill - .02, W.y + s * (r[i] + band * k / K))))); }
    const zz = Array.from({ length: K + 1 }, (_, k) => smooth(zs.map(v => v[k]), 3, 2)), zmax = i => Math.max(...zz.map(l => l[i]));
    for (let i = 0; i <= N; i++) {
      const c = Math.cos(th(i)), s = Math.sin(th(i)), fade = clamp(Math.min(i, N - i) / 7, 0, 1) ** .7, ad = add * (.25 + .75 * fade), bd = band * (.5 + .5 * fade);
      const at = (q, z) => [W.x + c * q, Math.max(M.sill - .03, W.y + s * q), z], zo = zmax(i) + ad, f = [];
      for (let k = K; k >= 0; k--) { const t = k / K, base = zz[k][i], u = 1 - t; f.push(at(r[i] - .006 + bd * t, lv === 1 ? Math.max(base + .006, base + (zo - base) * Math.min(1, u * 2.2)) - (k === K ? .012 : 0) : base + (zo - base) * (u * u * (3 - 2 * u)) + (k === K ? -.006 : .003))); }
      f.push(at(r[i] - .02, zo - .012), at(r[i] - .02, zo - .1)); fr.push(f);
      if (lv === 1 && i % 6 === 4 && fade > .8) bolts.push(at(r[i] + bd * .72, zz[4][i] + ad * .72));
    }
    for (const s of [1, -1]) { g.add(loft(s > 0 ? fr : mirror(fr), mat, { caps: false })); for (const [x, y, z] of bolts) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.009, .009, .012, 10), mats.chrome); b.rotation.x = Math.PI / 2; b.position.set(x, y, s * z); g.add(b); } }
  }
  return g;
}

// ===== リア =====
// at = [x, y]：トランクの後ろのふち（data/car-shapes.js の wingAt・単位 m）
export function rearWing(M, lv, mats, at, clear = 0) {
  const g = new THREE.Group(), tail = (() => { for (let x = 0; x < 1; x += C) if (M.top(x, .1) > at[1] - .16) return x; return at[0] - .1; })();
  const hwAt = (x, y) => { let w = 0; for (let k = -2; k <= 1; k++) w = Math.max(w, M.side(x, y - .06 + k * .03)); return w > .4 ? w : .7; };
  const deck = (x, z) => { const y = M.top(x, Math.abs(z)); return y > at[1] - .3 && y < at[1] + .25 ? y : NaN; };
  if (lv === 1) { // ダックテール：トランクの後ろのふちを、なめらかにはね上げる
    const half = Math.min(hwAt(tail + .12, at[1]) - .06, .74), N = 40, E = [], ys = [[], [], []];
    for (let i = 0; i <= N; i++) { const z = half * (i / N * 2 - 1); let e = NaN; for (let x = Math.max(0, tail - .1); x < tail + .3; x += C) if (deck(x, z) > at[1] - .11) { e = x; break; } E.push(e); }
    const me = median(E), ex = smooth(E.map(v => Number.isFinite(v) ? clamp(v, me - .03, me + .14) : me), 3, 3);
    for (let i = 0; i <= N; i++) { const z = half * (i / N * 2 - 1); [.02, .12, .24].forEach((d, k) => ys[k].push(deck(ex[i] + d, z))); }
    const Y = ys.map(l => { const m = median(l); return smooth(l.map(v => Number.isFinite(v) && Math.abs(v - m) < .09 ? v : m), 3, 2); });
    const fr = []; for (let i = 0; i <= N; i++) { const z = half * (i / N * 2 - 1), k = 1 - Math.abs(i / N * 2 - 1) ** 5, x = ex[i], up = .012 + .06 * k; fr.push([[x + .25, Y[2][i] - .004, z], [x + .17, (Y[1][i] + Y[2][i]) / 2 + .006 + up * .12, z], [x + .1, Y[1][i] + up * .38, z], [x + .03, Y[0][i] + up * .85, z], [x - .035, Y[0][i] + up * 1.25, z], [x - .045, Y[0][i] + up * 1.1, z], [x - .012, Y[0][i] - .03, z]]); }
    g.add(loft(fr, mats.paint, { close: true })); return g;
  }
  const gt = lv === 3, ch = gt ? .3 : .22, H = gt ? .3 : .15, half = gt ? Math.min(.82, M.F.z + .12) : Math.min(hwAt(tail + .15, at[1]) - .05, .7), x0 = tail + (gt ? .3 : .2), y0 = Math.max(at[1] + H, clear + .1), sec = foil(ch, gt ? .034 : .03, gt ? .03 : .018), tilt = gt ? .13 : .09, fr = [], N = 24;
  for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1, z = half * u, dy = gt ? -.012 * u * u : (Math.abs(u) > .8 ? -(((Math.abs(u) - .8) / .2) ** 2) * .05 : 0), k = gt ? 1 : 1 - .12 * u * u; fr.push(sec.map(([x, y]) => [x0 + x * k, y0 + dy + y - x * tilt, z])); }
  g.add(loft(fr, gt ? mats.carbon || mats.trim : mats.paint, { close: true }));
  const sz = gt ? .4 : half * .97;
  for (const s of [-1, 1]) {
    const z = s * sz, xb = x0 - ch * .35, yb = deck(xb, z), foot = Number.isFinite(yb) ? yb : at[1] - .02;
    if (gt) { // 上から翼をつる支柱と、両はしの板
      const t = .007, pf = [[xb + .1, foot - .01], [xb + .05, foot + .09], [xb + .13, y0 - .05], [xb + .1, y0 + .045], [xb + .04, y0 + .05], [xb - .02, y0 + .045], [xb + .06, y0 + .015], [xb - .02, foot + .1], [xb - .06, foot - .01]];
      const sh = new THREE.Shape(pf.map(p => new THREE.Vector2(...p))), e = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: t * 2, bevelEnabled: false }), mats.alu || mats.chrome); e.position.z = z - t; e.castShadow = true; g.add(e);
      const p = new THREE.Shape(); p.moveTo(.03, .04); p.quadraticCurveTo(-.18, .085, -ch - .025, .075); p.lineTo(-ch - .01, -.075); p.quadraticCurveTo(-.1, -.095, .03, -.04); p.closePath();
      const ep = new THREE.Mesh(new THREE.ExtrudeGeometry(p, { depth: .007, bevelEnabled: false }), mats.trim); ep.position.set(x0, y0 - .01, s * half - .0035); ep.castShadow = true; g.add(ep);
    } else { // ボディと同じ色の、太い足
      const f = []; for (let k = 0; k <= 8; k++) { const t = k / 8, y = foot - .02 + (y0 - foot + .005) * t, w = .1 - .03 * t, zz = z - s * .03 * (1 - t) * -1, xc = xb + .02 - .02 * t; f.push([[xc + w * .5, y, zz - .018], [xc + w * .5, y, zz + .018], [xc - w * .7, y, zz + .014], [xc - w * .7, y, zz - .014]]); }
      g.add(loft(f, mats.paint, { close: true }));
    }
  }
  return g;
}
