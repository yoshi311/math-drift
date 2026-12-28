// レースの3D：夕暮れのスピードウェイ・車・カメラ・煙と火花・おすすめライン
import * as THREE from '../vendor/three/three.module.min.js';
import { L, W, APRON, D_OUT, D_IN, TURNS, N, STEP, LINE, at, pos, wrap, gap, sample } from './course.js';
import { buildCar, dispose as disposeCar } from '../components/car3d.js';

const tex = (w, h, draw, rx = 1, ry = 1, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t; };
const rand = (() => { let s = 7; return () => (s = s * 16807 % 2147483647) / 2147483647; })();
const TOWERS = Array.from({ length: 14 }, (_, i) => (i + .5) / 14 * L);
const lit = s => { let v = 0; for (const t of TOWERS) v = Math.max(v, 1 - Math.abs(gap(s, t)) / 60); return .62 + .38 * Math.max(0, v); }; // 照明塔の下ほど明るい

// コースに沿った帯。a・b＝[横のずれ, 高さ]。u は横、v は進む向き（m / vs）
function ribbon(a, b, mat, { s0 = 0, s1 = L, step = 5, vs = 10, us = 1, shade = false } = {}) {
  const P = [], U = [], I = [], C = [], n = Math.max(1, Math.round((s1 - s0) / step));
  for (let i = 0; i <= n; i++) {
    const s = s0 + (s1 - s0) * i / n;
    for (const [e, u] of [[a, 0], [b, us]]) { const p = pos(s, e[0]); P.push(p.x, p.y + e[1], p.z); U.push(u, s / vs); if (shade) { const l = lit(s); C.push(l, l, l); } }
    if (i) { const q = i * 2 - 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); if (shade) { g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); mat.vertexColors = true; }
  g.setIndex(I); g.computeVertexNormals(); return new THREE.Mesh(g, mat);
}

function skyColors(dirY) { // 地平線はオレンジ、上は紺
  const c = new THREE.Color('#ff8a4a'); const mix = (hex, t) => c.lerp(new THREE.Color(hex), Math.max(0, Math.min(1, t)));
  mix('#b8497a', dirY / .1); mix('#3b2a6b', (dirY - .08) / .18); mix('#0b1030', (dirY - .22) / .4); return c;
}
function skyMesh(r) {
  const g = new THREE.SphereGeometry(r, 32, 40), p = g.attributes.position, C = [];
  for (let i = 0; i < p.count; i++) { const west = .72 + .28 * p.getX(i) / r, c = skyColors(Math.max(0, p.getY(i) / r) / west); C.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
}
function envMap(ren) { // 車体への映り込み：夕空＋照明の帯
  const sc = new THREE.Scene(); sc.add(skyMesh(50));
  const fl = new THREE.Mesh(new THREE.CircleGeometry(49, 24), new THREE.MeshBasicMaterial({ color: '#15171c' })); fl.rotation.x = -Math.PI / 2; fl.position.y = -1; sc.add(fl);
  for (const [x, z, w] of [[-14, 0, 3], [14, 0, 3], [0, -16, 9], [0, 16, 9], [0, 0, 5]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w > 4 ? 1.6 : 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 7.4, 8), side: THREE.DoubleSide })); m.position.set(x, 13, z); m.rotation.x = Math.PI / 2; sc.add(m); }
  const pm = new THREE.PMREMGenerator(ren), t = pm.fromScene(sc, .02).texture; pm.dispose(); return t;
}

function buildWorld() {
  const G = new THREE.Group(), std = o => new THREE.MeshStandardMaterial({ roughness: .9, ...o }), add = (...m) => G.add(...m);
  const flat = o => new THREE.MeshBasicMaterial(o);
  // 地面
  const ground = new THREE.Mesh(new THREE.CircleGeometry(1000, 48), std({ color: '#141b18', roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -.25; add(ground);
  const grass = tex(128, 128, (g, w, h) => { g.fillStyle = '#2c5230'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${30 + rand() * 40},${75 + rand() * 60},${35 + rand() * 25},.5)`; g.fillRect(rand() * w, rand() * h, 1.5, 3); } });
  const infield = ribbon([-60, -.06], [-W / 2 - APRON, -.02], std({ map: grass, roughness: 1 }), { vs: 8, us: 6, shade: true }); add(infield);
  // 路面：細かい骨材・タイヤのゴムの筋・つなぎ目（流れて見えるのでスピード感が出る）
  const road = tex(512, 512, (g, w, h) => {
    g.fillStyle = '#4a4d55'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26000; i++) { const v = 50 + rand() * 65; g.fillStyle = `rgba(${v},${v},${v + 6},.5)`; g.fillRect(rand() * w, rand() * h, 1.6, 1.6); }
    for (let i = 0; i < 26; i++) { const x = w * (.12 + rand() * .7); g.fillStyle = `rgba(12,12,15,${.05 + rand() * .1})`; g.fillRect(x, 0, 6 + rand() * 20, h); }
    g.fillStyle = 'rgba(15,15,18,.5)'; g.fillRect(0, 0, w, 4); g.fillRect(w * .5, 0, 2, h);
    for (let i = 0; i < 4; i++) { g.strokeStyle = 'rgba(14,14,17,.3)'; g.lineWidth = 1.2; g.beginPath(); let x = rand() * w, y = rand() * h; g.moveTo(x, y); for (let j = 0; j < 5; j++) g.lineTo(x += rand() * 50 - 25, y += rand() * 40); g.stroke(); }
  });
  const roadM = ribbon([-W / 2, 0], [D_OUT, 0], std({ map: road, roughness: .72, metalness: .05 }), { vs: 18, step: 4, shade: true }); roadM.receiveShadow = true; add(roadM);
  const apron = ribbon([-W / 2 - APRON, 0], [-W / 2, 0], std({ color: '#6b6f78' }), { shade: true }); apron.receiveShadow = true; add(apron);
  const line = (d, w, c) => add(ribbon([d, .012], [d + w, .012], flat({ color: c, polygonOffset: true, polygonOffsetFactor: -2 }), { shade: true }));
  line(-W / 2, .22, '#ffffff'); line(-W / 2 - .7, .16, '#ffcf1a'); line(D_OUT - .7, .18, '#ffffff');
  // コーナーの内側の縁石
  const kerb = tex(8, 64, (g, w, h) => { g.fillStyle = '#e8303f'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, w, h / 2); });
  for (const [a, b] of TURNS) add(ribbon([-W / 2 - 1.9, .03], [-W / 2 - .9, .03], flat({ map: kerb, color: '#cfcfd6' }), { s0: a - 20, s1: b + 20, vs: 3 }));
  // ウォール：架空のスポンサーの看板（光る）
  const ads = [['MATH DRIFT', '#00e5ff', '#07141c'], ['高宮ファクトリー', '#ffd400', '#1c1606'], ['GHOST LINE', '#f4f6ff', '#2a0f3a'], ['ミオのピット飯', '#ff6b8f', '#260812'], ['SIGMA TIRE', '#2bff88', '#06190f'], ['赤城オイル', '#ff8a00', '#1c0f04']];
  const wall = tex(4096, 128, (g, w, h) => ads.forEach(([t, c, b], i) => { const x = i * w / 6, q = w / 6; g.fillStyle = b; g.fillRect(x, 0, q, h); g.fillStyle = c; g.fillRect(x, h - 10, q, 10); g.fillRect(x, 0, q, 6); g.font = 'italic 900 78px Orbitron, "M PLUS 1p", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + q / 2, h / 2 + 2, q * .86); }));
  wall.wrapS = THREE.RepeatWrapping; wall.repeat.set(1, 1);
  { // 横長の看板なので、u を進む向き、v を高さにする（右手のウォールを内側から見て左→右）
    const m = ribbon([D_OUT, 0], [D_OUT, 1.25], flat({ map: wall, side: THREE.DoubleSide, color: '#d8d8e0' }), { step: 4 }), u = m.geometry.attributes.uv, REP = Math.round(L / 60);
    for (let i = 0; i < u.count; i++) u.setXY(i, -Math.floor(i / 2) / (u.count / 2 - 1) * REP, i % 2); add(m);
  }
  add(ribbon([D_OUT, 1.25], [D_OUT + .5, 1.25], std({ color: '#9aa0ac' }), {}));
  const fence = tex(64, 64, (g, w, h) => { g.strokeStyle = 'rgba(190,200,220,.55)'; g.lineWidth = 2; g.beginPath(); for (let i = -64; i < 128; i += 16) { g.moveTo(i, 0); g.lineTo(i + 64, 64); g.moveTo(i + 64, 0); g.lineTo(i, 64); } g.stroke(); });
  add(ribbon([D_OUT + .3, 1.25], [D_OUT + .5, 5], flat({ map: fence, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: .5 }), { vs: 2, us: 2 }));
  const inst = (geo, mat, list) => { const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(); list.forEach((f, i) => { o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); f(o); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); add(m); return m; };
  const atS = (o, s, d, y) => { const p = pos(s, d); o.position.set(p.x, y, p.z); o.rotation.y = p.th; };
  inst(new THREE.BoxGeometry(.14, 5.4, .14), std({ color: '#5a6070', metalness: .6 }), Array.from({ length: Math.floor(L / 12) }, (_, i) => o => atS(o, i * 12, D_OUT + .55, 3 + pos(i * 12, D_OUT).y - .5)));
  // 照明塔と光
  inst(new THREE.CylinderGeometry(.25, .5, 32, 6), std({ color: '#525866', metalness: .5 }), TOWERS.map(s => o => atS(o, s, D_OUT + 34, 16)));
  inst(new THREE.BoxGeometry(8, 3.4, .6), flat({ color: new THREE.Color(3, 3.1, 3.4) }), TOWERS.map(s => o => atS(o, s, D_OUT + 33.4, 32)));
  const glow = tex(128, 128, (g, w) => { const r = g.createRadialGradient(64, 64, 2, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.18, 'rgba(220,235,255,.55)'); r.addColorStop(.5, 'rgba(150,190,255,.12)'); r.addColorStop(1, 'rgba(120,160,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  const pts = (list, size, color, op = 1) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(), 3)); const p = new THREE.Points(g, new THREE.PointsMaterial({ map: glow, size, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); add(p); return p; };
  pts(TOWERS.map(s => { const p = pos(s, D_OUT + 32.5); return [p.x, 32, p.z]; }), 34, '#cfe0ff', .85);
  // スタンド：ホームストレートの外側と、2つのコーナーの外側
  const crowd = tex(512, 128, (g, w, h) => { g.fillStyle = '#1d2230'; g.fillRect(0, 0, w, h); const cs = ['#ff5a76', '#38d9ee', '#ffd94a', '#e8e8f0', '#55e89a', '#ff9a3a', '#6a7aa8', '#a678e8', '#2c3350']; for (let y = 2; y < h; y += 8) for (let x = 0; x < w; x += 5) { g.fillStyle = cs[Math.floor(rand() * cs.length)]; g.globalAlpha = .55 + rand() * .45; g.fillRect(x + rand() * 2, y + 3, 3, 4); g.fillStyle = '#d9a984'; g.fillRect(x + 1, y + 1, 2, 2); } g.globalAlpha = 1; });
  const stand = (s0, s1, h) => {
    const n = Math.round((s1 - s0) / 40);
    add(ribbon([D_OUT + 7, 2.2], [D_OUT + 7 + h * 1.5, 2.2 + h], flat({ map: crowd, color: '#b8bccb', side: THREE.DoubleSide }), { s0, s1, vs: 40, us: 1, step: 8 }));
    const g = [...Array(n + 1).keys()].map(i => s0 + (s1 - s0) * i / n); G.children[G.children.length - 1].geometry.attributes.uv.array.forEach((_, i, a) => { if (i % 2 === 0) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } });
    add(ribbon([D_OUT + 7, -2], [D_OUT + 7, 2.2], std({ color: '#39415a', side: THREE.DoubleSide }), { s0, s1 }));
    add(ribbon([D_OUT + 12, h + 9], [D_OUT + 12 + h * 1.4, h + 11], std({ color: '#242a3a', side: THREE.DoubleSide }), { s0, s1 }));
    add(ribbon([D_OUT + 11.9, h + 8.4], [D_OUT + 11.9, h + 9.1], flat({ color: '#00d5ee', side: THREE.DoubleSide }), { s0, s1 }));
    inst(new THREE.BoxGeometry(.5, h + 11, .5), std({ color: '#3a4258' }), g.map(s => o => atS(o, s, D_OUT + 13 + h * 1.4, (h + 11) / 2)));
  };
  stand(-165, 150, 14); stand(TURNS[0][0] + 60, TURNS[0][1] - 60, 9); stand(TURNS[1][0] + 50, TURNS[1][1] - 50, 9); stand(TURNS[0][1] + 60, TURNS[1][0] - 60, 8);
  // スタートライン・ゲート
  const chk = tex(80, 16, (g) => { for (let y = 0; y < 2; y++) for (let x = 0; x < 10; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); } });
  add(ribbon([-W / 2, .014], [D_OUT, .014], flat({ map: chk, polygonOffset: true, polygonOffsetFactor: -3 }), { s0: -1.2, s1: 1.2, step: 2.4, vs: 2.4 }));
  const gate = new THREE.Group(), gp = pos(0, 0); gate.position.set(gp.x, 0, gp.z); gate.rotation.y = gp.th;
  const ban = tex(1024, 128, (g, w, h) => { g.fillStyle = '#080b14'; g.fillRect(0, 0, w, h); g.fillStyle = '#00e5ff'; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5); g.font = 'italic 900 70px Orbitron, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText('MATH DRIFT SPEEDWAY', w / 2, h / 2 + 4); });
  const steel = std({ color: '#4a5164', metalness: .6, roughness: .4 }), bf = flat({ map: ban });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(.8, 2.6, W + 10), [bf, bf, steel, steel, steel, steel]); beam.position.set(0, 9.6, -1.5); gate.add(beam);
  for (const z of [-W / 2 - APRON - .4, D_OUT + 2]) { const m = new THREE.Mesh(new THREE.BoxGeometry(.7, 11, .7), steel); m.position.set(0, 5.4, z); gate.add(m); } add(gate);
  // ピット（内側）
  const pit = tex(512, 64, (g, w, h) => { g.fillStyle = '#20273a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { g.fillStyle = i % 3 ? '#ffe9b0' : '#9fe8ff'; g.fillRect(i * 64 + 6, 16, 52, 40); g.fillStyle = '#10141f'; g.fillRect(i * 64 + 14 + rand() * 18, 36, 16, 20); } });
  const pb = new THREE.Mesh(new THREE.BoxGeometry(190, 6, 10), [steel, steel, steel, steel, flat({ map: pit }), steel]); atS(pb, 0, -W / 2 - 42, 3); add(pb);
  // 遠くの街と山
  const city = tex(2048, 128, (g, w, h) => { g.clearRect(0, 0, w, h); for (let x = 0; x < w;) { const bw = 14 + rand() * 34, bh = 20 + rand() * rand() * 100; g.fillStyle = '#12142a'; g.fillRect(x, h - bh, bw, bh); for (let y = h - bh + 4; y < h - 4; y += 6) for (let i = x + 3; i < x + bw - 3; i += 5) if (rand() < .35) { g.fillStyle = rand() < .8 ? '#ffcf8a' : '#8fdcff'; g.globalAlpha = .8; g.fillRect(i, y, 2, 3); g.globalAlpha = 1; } x += bw + rand() * 5; } }, 3, 1);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(900, 900, 80, 60, 1, true), flat({ map: city, transparent: true, side: THREE.BackSide, fog: false })); ring.position.y = 36; add(ring);
  const mt = new THREE.Mesh(new THREE.CylinderGeometry(960, 960, 1, 120, 1, true), flat({ color: '#2a1f45', side: THREE.BackSide, fog: false })), mp = mt.geometry.attributes.position; for (let i = 0; i < mp.count; i++) { const a = i % 121 / 120 * Math.PI * 2; mp.setY(i, i < 121 ? 60 + 35 * Math.sin(a * 3 + 1) + 18 * Math.sin(a * 8) + 7 * Math.sin(a * 21) : -5); } add(mt);
  pts(Array.from({ length: 260 }, () => { const a = rand() * 6.283, y = .3 + rand() * .7, r = Math.sqrt(1 - y * y); return [Math.cos(a) * r * 1100, y * 1100, Math.sin(a) * r * 1100]; }), 9, '#dfe6ff', .6);
  return G;
}

export function createScene(canvas, quality = 0) {
  const ren = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  ren.outputColorSpace = THREE.SRGBColorSpace; ren.toneMapping = THREE.ACESFilmicToneMapping; ren.toneMappingExposure = 1.15;
  ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap;
  const sc = new THREE.Scene(); sc.fog = new THREE.Fog('#3a2a52', 180, 900); sc.environment = envMap(ren);
  const sky = skyMesh(1400); sc.add(sky, new THREE.HemisphereLight('#c8d4ff', '#3a3340', 1.7));
  const sun = new THREE.DirectionalLight('#fff2e2', 2.6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 60 }); sun.shadow.bias = -.0008; sun.shadow.normalBias = .03; sc.add(sun, sun.target);
  const world = buildWorld(); sc.add(world);
  const cam = new THREE.PerspectiveCamera(56, 4 / 3, .2, 2400);

  // おすすめライン：1枚の帯。自分の車の少し先だけ、出してよい速さに合わせて色を付ける
  const guide = (() => {
    const P = [], I = [], U = [];
    for (let i = 0; i < N; i++) { const a = pos(i * STEP, LINE.d[i]), b = pos((i + .62) * STEP, sample(LINE.d, (i + .62) * STEP)); for (const [q, s] of [[a, i * STEP], [b, (i + .62) * STEP]]) for (const w of [-.55, .55]) { const e = pos(s, sample(LINE.d, s) + w); P.push(e.x, e.y + .03, e.z); } const k = i * 4; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); U.push(0, 0, 1, 0, 0, 1, 1, 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 16), 4)); g.setIndex(I);
    const arrow = tex(32, 32, g2 => { g2.fillStyle = '#fff'; g2.beginPath(); g2.moveTo(0, 6); g2.lineTo(16, 32); g2.lineTo(32, 6); g2.lineTo(32, 0); g2.lineTo(0, 0); g2.fill(); }); arrow.flipY = false;
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: arrow, vertexColors: true, transparent: true, toneMapped: false, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4 })); m.frustumCulled = false; sc.add(m); return m;
  })();
  const BLUE = [.05, .55, 1], YEL = [1, .72, .02], RED = [1, .06, .1];
  function paintGuide(c) {
    const a = guide.geometry.attributes.color, i0 = Math.floor(c.s / STEP);
    a.array.fill(0);
    for (let j = 2; j < 30; j++) { const i = (i0 + j) % N, far = j * STEP, col = c.v > c.prof.brake[i] + .5 ? RED : c.v > c.prof.coast[i] + .3 ? YEL : BLUE, al = .95 * Math.min(1, (j - 1) / 2) * (1 - far / 200); for (let k = 0; k < 4; k++) a.array.set([...col, al], (i * 4 + k) * 4); }
    a.needsUpdate = true;
  }

  // 煙・火花
  const parts = (n, size, map, blend) => {
    const g = new THREE.BufferGeometry(), P = new Float32Array(n * 3).fill(-999), C = new Float32Array(n * 4); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 4));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ size, map, vertexColors: true, transparent: true, depthWrite: false, blending: blend, fog: false })); m.frustumCulled = false; sc.add(m);
    const A = Array.from({ length: n }, () => ({ t: 1, T: 1, v: [0, 0, 0] })); let nx = 0;
    return { emit(x, y, z, v, T, col) { const i = nx++ % n; P.set([x, y, z], i * 3); Object.assign(A[i], { t: 0, T, v, col }); }, tick(dt, grav, al) { for (let i = 0; i < n; i++) { const p = A[i]; if (p.t >= p.T) { C[i * 4 + 3] = 0; continue; } p.t += dt; p.v[1] -= grav * dt; for (let k = 0; k < 3; k++) P[i * 3 + k] += p.v[k] * dt; C.set([...p.col, al * Math.max(0, 1 - p.t / p.T) * Math.min(1, p.t * 12)], i * 4); } g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true; } };
  };
  const puff = tex(64, 64, g => { const r = g.createRadialGradient(32, 32, 1, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(.5, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  const smoke = parts(130, 2.6, puff, THREE.NormalBlending), spark = parts(60, .22, puff, THREE.AdditiveBlending);

  // 車
  const cars = [];
  function addCar(id, cfg, { ghost = false, main = false } = {}) {
    const g = new THREE.Group(), m = buildCar(id, cfg), len = m.userData.len, mats = []; m.position.x = -len / 2; g.add(m); sc.add(g);
    const seen = new Map(), own = x => { if (!seen.has(x)) { const y = x.clone(); y.userData.own = true; if (Object.hasOwn(x, 'onBeforeCompile')) { y.onBeforeCompile = x.onBeforeCompile; y.customProgramCacheKey = x.customProgramCacheKey; } seen.set(x, y); mats.push([y, y.transparent, y.opacity, y.depthWrite]); } return seen.get(x); };
    m.traverse(o => { if (!o.isMesh) return; o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material); o.castShadow = main && !o.userData.glass && o.name !== 'blob'; if (ghost && o.name === 'blob') o.visible = false; });
    const lamp = []; for (const z of [-1, 1]) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: '#ff1a24', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); s.position.set(-len / 2 - .06, .72, z * m.userData.width * .36); g.add(s); lamp.push(s); if (ghost) s.visible = false; }
    let fade = 1;
    const c = { g, m, lamp, spin: 0, steer: 0, setFade(f) { if (Math.abs(f - fade) < .02) return; fade = f; for (const [x, tr, op, dw] of mats) { x.transparent = tr || f < 1; x.opacity = op * f; x.depthWrite = dw && f > .5; } }, dispose() { sc.remove(g); disposeCar(m); mats.forEach(([x]) => x.dispose()); lamp.forEach(s => s.material.dispose()); } };
    if (ghost) { c.setFade(.28); mats.forEach(([x]) => { if (x.color) x.color.lerp(new THREE.Color('#5fe8ff'), .6); }); }
    c.ghost = ghost; cars.push(c); return c;
  }
  const F = new THREE.Vector3(), U = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), v1 = new THREE.Vector3(), cp = new THREE.Vector3(), cl = new THREE.Vector3();
  // 車を路面に合わせて置く（p：x, y, z, th, bank。head：車体の向き）
  function place(c, p, head, v = 0, dt = 0, st = {}) {
    U.set(-Math.sin(p.th) * Math.sin(p.bank), Math.cos(p.bank), -Math.cos(p.th) * Math.sin(p.bank));
    F.set(Math.cos(head), 0, -Math.sin(head)); F.addScaledVector(U, -F.dot(U)).normalize(); Z.crossVectors(F, U);
    c.g.quaternion.setFromRotationMatrix(M.makeBasis(F, U, Z)); c.g.position.set(p.x, p.y, p.z);
    c.spin += v * dt / (c.m.userData.tireR || .31); c.steer += ((st.steer || 0) - c.steer) * Math.min(1, dt * 8);
    for (const w of c.m.userData.wheels || []) { w.rotation.z = -c.spin; if (w.position.x > c.m.userData.len / 2) w.rotation.y = c.steer; }
    for (const s of c.lamp) { const on = st.brake > 0; s.scale.setScalar(on ? 1.1 : .45); s.material.opacity = on ? 1 : .5; }
  }
  // カメラ：車のすぐ後ろ。速いほど視野が広がり、壁に当たるとゆれる
  let shake = 0, fov = 56, ch = null;
  function camera(c, p, dt, v, extra = {}) {
    const h = p.course ?? p.th; ch = ch == null ? h : ch + Math.atan2(Math.sin(h - ch), Math.cos(h - ch)) * Math.min(1, dt * 7);
    if (extra.hit > .6) shake = Math.min(.25, .08 + extra.hit * .03); shake *= Math.exp(-dt * 6);
    U.set(-Math.sin(p.th) * Math.sin(p.bank), Math.cos(p.bank), -Math.cos(p.th) * Math.sin(p.bank));
    const portrait = cam.aspect < 1, back = portrait ? 7.4 : 5.5, len = c.m.userData.len;
    F.set(Math.cos(ch), 0, -Math.sin(ch)); F.addScaledVector(U, -F.dot(U)).normalize(); v1.set(p.x, p.y, p.z);
    cp.copy(v1).addScaledVector(F, -(back + (len - 4.3) * .5 + v * .008)).addScaledVector(U, 1.75); cl.copy(v1).addScaledVector(F, 6).addScaledVector(U, .75);
    if (shake > .004) { cp.y += (Math.random() - .5) * shake; cp.x += (Math.random() - .5) * shake; }
    cam.position.copy(cp); cam.up.lerpVectors(new THREE.Vector3(0, 1, 0), U, .55).normalize(); cam.lookAt(cl);
    const wf = 52 + v * .22 + (extra.draft || 0) * 3; fov += (wf - fov) * Math.min(1, dt * 3); cam.fov = portrait ? fov + 8 : fov; cam.updateProjectionMatrix();
    sky.position.set(cp.x, 0, cp.z); sun.position.copy(v1).add(cl.set(-9, 24, 7)); sun.target.position.copy(v1);
    for (const o of cars) if (o !== c) { const near = o.g.position.distanceTo(cam.position); const f = Math.max(.12, Math.min(1, (near - 2.6) / 1.8)); o.setFade(o.ghost ? f * .28 : f); }
  }
  function effects(cs, dt) {
    for (const [c, k] of cs) {
      if (k.over > .06 && Math.random() < dt * 60) for (const z of [-.7, .7]) { v1.set(-1.4, .25, z).applyQuaternion(c.g.quaternion).add(c.g.position); const q = Math.min(1, k.over * 3); smoke.emit(v1.x, v1.y, v1.z, [Math.cos(k.course) * k.v * .25 + Math.random() - .5, 1 + Math.random(), -Math.sin(k.course) * k.v * .25 + Math.random() - .5], .5 + q * .5, [.72, .72, .8]); }
      if (k.wall > 0 && k.d > 0 && Math.random() < dt * 80) { v1.set(Math.random() * 3 - 1.5, .5, .95).applyQuaternion(c.g.quaternion).add(c.g.position); spark.emit(v1.x, v1.y, v1.z, [Math.cos(k.course) * k.v * .6 + Math.random() * 4 - 2, 2 + Math.random() * 3, -Math.sin(k.course) * k.v * .6 + Math.random() * 4 - 2], .5, [1, .75, .3]); }
    }
    smoke.tick(dt, -.3, .34); spark.tick(dt, 9, 1);
  }
  const PR = [1.5, 1.2, 1, .8]; let q = quality;
  const size = () => { const w = canvas.clientWidth || 800, h = canvas.clientHeight || 600; ren.setPixelRatio(Math.min(PR[q], window.devicePixelRatio || 1)); ren.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  const setQ = n => { q = Math.min(PR.length - 1, n); if (q >= 2) { ren.shadowMap.enabled = false; sun.castShadow = false; } size(); }; setQ(q);
  return { addCar, place, camera, effects, paintGuide, size, setQ, showGuide(v) { guide.visible = v; }, get quality() { return q; }, get info() { return ren.info.render; }, render() { ren.render(sc, cam); },
    dispose() { cars.forEach(c => c.dispose()); sc.traverse(o => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); } }); sc.environment.dispose(); ren.dispose(); ren.forceContextLoss?.(); } };
}
