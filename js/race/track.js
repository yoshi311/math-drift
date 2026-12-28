// オーバルコース：形のデータ（コースに沿った距離 s と、中心からの横のずれ d で位置を表す）と、3Dモデル
// 座標：y が上。車は左回り（上から見て反時計回り）。d は進む向きの右（＝コーナーの外側）が正
import * as THREE from '../vendor/three/three.module.min.js';

export const R = 120;            // コーナーの半径（m）
export const HALF = 200;         // 直線の半分の長さ（m）
export const W = 18;             // 走路の幅（m）
export const APRON = 7;          // 内側のエプロンの幅（m）
export const BANK_TURN = 24 * Math.PI / 180, BANK_STR = 5 * Math.PI / 180;
const ARC = Math.PI * R;
// 区間：[長さ, 曲率]（曲率＝1/半径。左に曲がるのが正）
const SECS = [[HALF, 0], [ARC, 1 / R], [HALF * 2, 0], [ARC, 1 / R], [HALF, 0]];
export const L = SECS.reduce((a, s) => a + s[0], 0); // 1周の長さ（約1554m）
export const TURNS = [[HALF, HALF + ARC], [HALF * 3 + ARC, HALF * 3 + ARC * 2]];

// 1m ごとに、中心線の位置・向き・曲率・バンク角を持つ
const N = Math.ceil(L) + 2;
const TX = new Float32Array(N), TZ = new Float32Array(N), TH = new Float32Array(N), TK = new Float32Array(N), TB = new Float32Array(N);
(() => {
  let x = 0, z = R, th = 0, s = 0, si = 0, acc = 0;
  for (let i = 0; i < N; i++) {
    while (si < SECS.length - 1 && i >= acc + SECS[si][0]) { acc += SECS[si][0]; si++; }
    const k = SECS[si][1];
    TX[i] = x; TZ[i] = z; TH[i] = th; TK[i] = k;
    // 1m 進める（中点法）
    const tm = th + k * .5;
    x += Math.cos(tm); z -= Math.sin(tm); th += k; s++;
  }
  // バンク：コーナーの前後40mでなめらかに変える
  const sm = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  for (let i = 0; i < N; i++) {
    let w = 0;
    for (const [a, b] of TURNS) w = Math.max(w, Math.min(sm((i - a + 40) / 80), sm((b + 40 - i) / 80)));
    TB[i] = BANK_STR + (BANK_TURN - BANK_STR) * w;
  }
})();

export const wrap = s => ((s % L) + L) % L;
// s での中心線の情報
export function at(s) {
  s = wrap(s);
  const i = Math.floor(s), t = s - i, j = i + 1;
  const th = TH[i] + (TH[j] - TH[i]) * t;
  return { x: TX[i] + (TX[j] - TX[i]) * t, z: TZ[i] + (TZ[j] - TZ[i]) * t, th, k: TK[i], bank: TB[i] + (TB[j] - TB[i]) * t };
}
// 横のずれ d の地点の高さ（走路の内側の端を0として、外側ほど高い）
export function height(bank, d) {
  if (d <= -W / 2) return 0;
  return (Math.min(d, W / 2 + 2) + W / 2) * Math.tan(bank);
}
// (s, d) の世界座標と、向き（前・上・右）
export function pose(s, d, out = {}) {
  const c = at(s);
  const fx = Math.cos(c.th), fz = -Math.sin(c.th);      // 前
  const rx = Math.sin(c.th), rz = Math.cos(c.th);       // 右（外側）
  const b = d > -W / 2 ? c.bank : 0;
  out.x = c.x + rx * d; out.z = c.z + rz * d; out.y = height(c.bank, d);
  out.f = [fx, 0, fz];
  out.up = [-rx * Math.sin(b), Math.cos(b), -rz * Math.sin(b)]; // 外側が高い面の法線
  out.r = [rx * Math.cos(b), Math.sin(b), rz * Math.cos(b)];
  out.k = c.k; out.bank = b;
  return out;
}
// ミニマップ用：上から見た中心線（SVG の path）
export function mapPath(scale = .1, pad = 10) {
  const pts = [];
  for (let s = 0; s < L; s += 12) { const c = at(s); pts.push([c.x, c.z]); }
  return { d: 'M' + pts.map(([x, z]) => `${(x * scale + mapOff.x * scale + pad).toFixed(1)},${(z * scale + mapOff.z * scale + pad).toFixed(1)}`).join('L') + 'Z', w: (2 * HALF + 2 * R + 30) * scale + pad * 2, h: (2 * R + 30) * scale + pad * 2 };
}
export const mapOff = { x: HALF + R + 15, z: R + 15 };
export const mapXY = (x, z, scale = .1, pad = 10) => [(x + mapOff.x) * scale + pad, (z + mapOff.z) * scale + pad];

// ===== 3Dモデル =====
function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); }
  return t;
}
const rnd = (() => { let a = 12345; return () => { a = (a * 1103515245 + 12345) & 0x7fffffff; return a / 0x7fffffff; }; })();

// 走路の帯：d0〜d1 の幅で、s に沿ったリボン
function ribbon(d0, d1, mat, { step = 4, y0 = 0, vScale = 1, lift = 0, s0 = 0, s1 = L, vert = null } = {}) {
  const pos = [], uv = [], idx = [];
  const p = {};
  let n = 0;
  for (let s = s0; s <= s1 + .001; s += step) {
    for (const [d, u] of [[d0, 0], [d1, 1]]) {
      pose(s, d, p);
      if (vert) { const c = at(s); const rx = Math.sin(c.th), rz = Math.cos(c.th); const base = height(c.bank, vert.d); pos.push(c.x + rx * vert.d, base + (u ? vert.h : 0) + y0, c.z + rz * vert.d); }
      else pos.push(p.x, p.y + y0 + lift, p.z);
      uv.push(u, s / vScale);
    }
    if (n) { const a = (n - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true;
  return m;
}

export function buildTrack() {
  const G = new THREE.Group();
  // 地面（芝）
  const grass = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#3d6b2c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${20 + rnd() * 60},${70 + rnd() * 70},${20 + rnd() * 30},.5)`; g.fillRect(rnd() * w, rnd() * h, 2, 2); } for (let y = 0; y < h; y += 64) { g.fillStyle = 'rgba(255,255,255,.04)'; g.fillRect(0, y, w, 32); } }, [60, 60]);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, -.08, 0); G.add(ground);
  // アスファルト
  const asph = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#3a3d42'; g.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { const v = 40 + rnd() * 50; g.fillStyle = `rgba(${v},${v},${v + 4},.55)`; g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5); } for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(20,20,22,.18)'; g.fillRect(w * (.3 + i * .08), 0, 6, h); } }, [1, 1]);
  asph.repeat.set(4, 1);
  const road = new THREE.MeshStandardMaterial({ map: asph, roughness: .88, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1 });
  G.add(ribbon(-W / 2, W / 2 + 1.2, road, { vScale: 24 }));
  // エプロン（内側の平らな帯）と、内側の芝との境
  const apronM = new THREE.MeshStandardMaterial({ color: '#55585e', roughness: .9, polygonOffset: true, polygonOffsetFactor: -1 });
  G.add(ribbon(-W / 2 - APRON, -W / 2, apronM));
  // 白線（走路の内側の端）と、エプロンの黄色の二重線
  const line = c => new THREE.MeshBasicMaterial({ color: c, polygonOffset: true, polygonOffsetFactor: -3 });
  G.add(ribbon(-W / 2 + .15, -W / 2 + .45, line('#f2f2f2'), { lift: .01 }));
  G.add(ribbon(-W / 2 - .55, -W / 2 - .35, line('#f5c400'), { lift: .01 }));
  G.add(ribbon(-W / 2 - .95, -W / 2 - .75, line('#f5c400'), { lift: .01 }));
  // 外側のウォール（SAFERバリア）と、その上のフェンス
  const wallT = canvasTex(512, 64, (g, w, h) => { g.fillStyle = '#e9ecef'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d4fd6'; g.fillRect(0, h * .62, w, h * .14); g.fillStyle = '#c8102e'; g.fillRect(0, h * .78, w, h * .06); for (let x = 0; x < w; x += 64) { g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x, 0, 2, h); } }, [1, 1]);
  wallT.wrapS = THREE.RepeatWrapping;
  const wallM = new THREE.MeshStandardMaterial({ map: wallT, roughness: .7, side: THREE.DoubleSide });
  const wall = ribbon(0, 1, wallM, { vert: { d: W / 2 + 1.2, h: 1.3 }, step: 4 });
  // 壁はリボンの u（0/1）が高さ方向。テクスチャは s 方向に伸ばす
  const wu = wall.geometry.attributes.uv; for (let i = 0; i < wu.count; i++) { const u = wu.getX(i), v = wu.getY(i); wu.setXY(i, v / 8, u); }
  G.add(wall);
  const fenceT = canvasTex(128, 128, (g, w, h) => { g.strokeStyle = 'rgba(200,205,215,.65)'; g.lineWidth = 2; for (let i = -h; i < w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke(); } g.fillStyle = 'rgba(80,85,95,.9)'; g.fillRect(0, 0, 4, h); }, [1, 1]);
  const fence = ribbon(0, 1, new THREE.MeshBasicMaterial({ map: fenceT, transparent: true, side: THREE.DoubleSide, depthWrite: false }), { vert: { d: W / 2 + 1.25, h: 5 }, y0: 1.3, step: 6 });
  const fu = fence.geometry.attributes.uv; for (let i = 0; i < fu.count; i++) { const u = fu.getX(i), v = fu.getY(i); fu.setXY(i, v / 4, u * 1.2); }
  G.add(fence);
  // 内側の低いピットウォール（ホームストレート）
  const pitW = ribbon(0, 1, new THREE.MeshStandardMaterial({ color: '#d9dde3', roughness: .8, side: THREE.DoubleSide }), { vert: { d: -W / 2 - APRON - 9, h: 1 }, s0: L - HALF + 30, s1: L, step: 5 });
  G.add(pitW, ribbon(0, 1, pitW.material, { vert: { d: -W / 2 - APRON - 9, h: 1 }, s0: 0, s1: HALF - 30, step: 5 }));
  // スタート・フィニッシュライン（チェッカー）
  const chk = canvasTex(128, 16, (g, w, h) => { for (let x = 0; x < w; x += 8) for (let y = 0; y < h; y += 8) { g.fillStyle = ((x + y) / 8) % 2 ? '#111' : '#f4f4f4'; g.fillRect(x, y, 8, 8); } });
  G.add(ribbon(-W / 2, W / 2 + 1.2, new THREE.MeshBasicMaterial({ map: chk, polygonOffset: true, polygonOffsetFactor: -4 }), { s0: -1, s1: 1, step: 2, lift: .02 }));
  // ゲート（スタート地点の門）
  const p0 = pose(0, 0);
  const gate = new THREE.Group();
  const post = new THREE.MeshStandardMaterial({ color: '#2b2f38', metalness: .6, roughness: .4 });
  for (const d of [-W / 2 - 1.5, W / 2 + 2.5]) { const m = new THREE.Mesh(new THREE.BoxGeometry(.6, 11, .6), post); const q = pose(0, d); m.position.set(q.x, 5.5, q.z); gate.add(m); }
  const ban = canvasTex(1024, 128, (g, w, h) => { g.fillStyle = '#0b0e16'; g.fillRect(0, 0, w, h); g.fillStyle = '#00e5ff'; g.fillRect(0, h - 10, w, 10); g.font = 'italic 900 76px Orbitron, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText('MATH DRIFT SPEEDWAY', w / 2, h / 2); });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(.5, 2.2, W + 6), [new THREE.MeshBasicMaterial({ map: ban }), new THREE.MeshBasicMaterial({ map: ban }), post, post, post, post]);
  const q = pose(0, .5); banner.position.set(q.x, 10, q.z); banner.rotation.y = 0; gate.add(banner);
  G.add(gate);
  // スタンド（ホームストレートとバックストレートの外側）
  const crowd = canvasTex(512, 128, (g, w, h) => { g.fillStyle = '#20242c'; g.fillRect(0, 0, w, h); const cs = ['#ff2d55', '#00e5ff', '#ffd400', '#f4f4f4', '#2bff88', '#ff8a00', '#5a6b8c', '#b26bff']; for (let y = 4; y < h; y += 9) for (let x = 2; x < w; x += 5) { if (rnd() < .82) { g.fillStyle = cs[Math.floor(rnd() * cs.length)]; g.fillRect(x, y + rnd() * 2, 3, 5); } } for (let y = 0; y < h; y += 9) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, y, w, 1); } }, [1, 1]);
  crowd.wrapS = THREE.RepeatWrapping; crowd.repeat.set(10, 1);
  const standM = new THREE.MeshStandardMaterial({ map: crowd, roughness: .9 });
  const roofM = new THREE.MeshStandardMaterial({ color: '#c9ced6', metalness: .4, roughness: .5 });
  for (const [cx, cz, len, side] of [[0, R, 360, 1], [0, -R, 260, -1]]) {
    const st = new THREE.Group();
    const depth = 26, hgt = 18, off = W / 2 + 9;
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(depth, hgt); sh.lineTo(depth, 0); sh.lineTo(0, 0);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false });
    geo.translate(0, 0, -len / 2);
    // 斜面のUV：奥行きと高さ
    const P = geo.attributes.position, U = geo.attributes.uv;
    for (let i = 0; i < P.count; i++) U.setXY(i, (P.getZ(i) + len / 2) / len, P.getY(i) / hgt);
    const m = new THREE.Mesh(geo, standM); m.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; st.add(m);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(len, .6, depth * .7), roofM); roof.position.set(0, hgt + 6, side * (depth * .62)); st.add(roof);
    st.position.set(cx, 0, cz + side * off);
    G.add(st);
  }
  // 内側の芝の上の照明塔
  const towerM = new THREE.MeshStandardMaterial({ color: '#8a919c', metalness: .5, roughness: .5 });
  for (const [x, z] of [[-HALF, 0], [HALF, 0], [0, 0]]) { const t = new THREE.Mesh(new THREE.CylinderGeometry(.5, .8, 30, 8), towerM); t.position.set(x, 15, z); G.add(t); const h = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 1), new THREE.MeshStandardMaterial({ color: '#e8eef5', emissive: '#fff8e0', emissiveIntensity: .4 })); h.position.set(x, 30, z); G.add(h); }
  return G;
}

// 空（背景と映り込み用）
export function skyScene() {
  const sc = new THREE.Scene();
  const geo = new THREE.SphereGeometry(900, 32, 16), P = geo.attributes.position, cols = [];
  const top = new THREE.Color('#2f6fd0'), hor = new THREE.Color('#cfe3f5'), bot = new THREE.Color('#5d6a58'), c = new THREE.Color();
  for (let i = 0; i < P.count; i++) { const y = P.getY(i) / 900; if (y > 0) c.copy(hor).lerp(top, Math.min(1, Math.pow(y, .5))); else c.copy(hor).lerp(bot, Math.min(1, Math.pow(-y, .3))); cols.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  sc.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false })));
  const sun = new THREE.Mesh(new THREE.SphereGeometry(30, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 7.6, 6.8), fog: false }));
  sun.position.set(300, 500, 200); sc.add(sun);
  return sc;
}
