// Sketchfab の glTF を、ゲーム用の共通形式の glb にする
//  ・座標を焼き込み：単位 m、前が +z、後端 z=0、地面 y=0、左右中央 x=0（実車の全長に合わせて拡大縮小）
//  ・ホイール（タイヤ・リム・ブレーキ）を形から切り出して Wheel_FL / FR / RL / RR に
//  ・ボディ色・ツートン・ガラスのマテリアル名を Paint / Tone / Glass にそろえる
//  ・間引き → テクスチャ縮小WebP → meshopt 圧縮
// 使い方: tools/ で npm i @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer sharp したうえで
//   node model-prep2.mjs <id> <scene.gltf> <out.glb> [--target 300000] [--tex 2048]   設定は model-cars.json、実寸は data/car-shapes.js
//   高画質版（models/hi/）は --target 300000 --tex 2048。リポジトリの場所は環境変数 MD_ROOT（tools/ の外で動かすとき）
import fs from 'fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, compactPrimitive, textureCompress, meshopt, prune, dedup, quantize } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const [id, src, out, ...flags] = process.argv.slice(2);
const RAW = flags.includes('--raw');
const flag = k => { const i = flags.indexOf(k); return i < 0 ? null : +flags[i + 1]; };
const ROOT = process.env.MD_ROOT ? 'file:///' + process.env.MD_ROOT.replace(/\\/g, '/').replace(/\/?$/, '/') : new URL('../', import.meta.url).href;
const CFG = { ...(JSON.parse(fs.readFileSync(new URL('tools/model-cars.json', ROOT), 'utf8'))[id] || {}) };
if (flag('--target')) CFG.target = flag('--target');
if (flag('--tex')) CFG.tex = flag('--tex');
const { SHAPES } = await import(new URL('data/car-shapes.js', ROOT).href);
const S = SHAPES[id]; if (!S) throw new Error('no shape ' + id);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const root = doc.getRoot(), scene = root.listScenes()[0];

// ---- 行列 ----
const mmul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const det3 = m => m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
const AX = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] };
const ey = AX[CFG.up || '+y'], ez = AX[CFG.fwd || '+z'];
const ex = [ey[1] * ez[2] - ey[2] * ez[1], ey[2] * ez[0] - ey[0] * ez[2], ey[0] * ez[1] - ey[1] * ez[0]];
// 列優先：新座標 = R・旧座標（R の行が ex, ey, ez）
const R = [ex[0], ey[0], ez[0], 0, ex[1], ey[1], ez[1], 0, ex[2], ey[2], ez[2], 0, 0, 0, 0, 1];
const drop = new RegExp(CFG.drop || '^$');

// ---- ノードの座標を焼き込み、平らな構造にする ----
const items = [];
scene.traverse(n => { const m = n.getMesh(); if (m) items.push([n, m]); });
const flat = [];
for (const [n, mesh] of items) {
  if (drop.test(n.getName()) && CFG.drop) continue;
  const W = mmul(R, n.getWorldMatrix());
  const flip = det3(W) < 0;
  const nm = doc.createMesh(mesh.getName());
  for (const p0 of mesh.listPrimitives()) {
    const mat = p0.getMaterial();
    if (CFG.drop && mat && drop.test(mat.getName())) continue;
    const p = p0.clone();
    for (const sem of p.listSemantics()) p.setAttribute(sem, p0.getAttribute(sem).clone());
    if (p0.getIndices()) p.setIndices(p0.getIndices().clone());
    const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), v = [0, 0, 0];
    for (let i = 0; i < P.getCount(); i++) { P.getElement(i, v); P.setElement(i, [W[0] * v[0] + W[4] * v[1] + W[8] * v[2] + W[12], W[1] * v[0] + W[5] * v[1] + W[9] * v[2] + W[13], W[2] * v[0] + W[6] * v[1] + W[10] * v[2] + W[14]]); }
    if (N) for (let i = 0; i < N.getCount(); i++) { N.getElement(i, v); let a = [W[0] * v[0] + W[4] * v[1] + W[8] * v[2], W[1] * v[0] + W[5] * v[1] + W[9] * v[2], W[2] * v[0] + W[6] * v[1] + W[10] * v[2]]; const l = Math.hypot(...a) || 1; if (flip) l; N.setElement(i, a.map(x => x / l)); }
    p.setAttribute('TANGENT', null);
    if (flip) { const I = p.getIndices(); if (I) { const a = I.getArray().slice(); for (let t = 0; t < a.length; t += 3) { const k = a[t + 1]; a[t + 1] = a[t + 2]; a[t + 2] = k; } I.setArray(a); } }
    nm.addPrimitive(p);
  }
  if (!nm.listPrimitives().length) continue;
  flat.push(doc.createNode(n.getName() || 'part').setMesh(nm));
}
for (const n of scene.listChildren()) scene.removeChild(n);
for (const n of root.listNodes()) if (!flat.includes(n)) n.dispose();
flat.forEach(n => scene.addChild(n));

// ---- 範囲 → 拡大縮小・平行移動 ----
const prims = () => flat.flatMap(n => n.getMesh().listPrimitives());
const bounds = () => { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], v = [0, 0, 0]; for (const p of prims()) { const P = p.getAttribute('POSITION'); for (let i = 0; i < P.getCount(); i++) { P.getElement(i, v); for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], v[a]); mx[a] = Math.max(mx[a], v[a]); } } } return [mn, mx]; };
let [mn, mx] = bounds();
const s = (S.len / 1000) / (mx[2] - mn[2]);
const cxo = (mn[0] + mx[0]) / 2;
for (const p of prims()) { const P = p.getAttribute('POSITION'), v = [0, 0, 0]; for (let i = 0; i < P.getCount(); i++) { P.getElement(i, v); P.setElement(i, [(v[0] - cxo) * s, (v[1] - mn[1]) * s, (v[2] - mn[2]) * s]); } }
[mn, mx] = bounds();
console.log(id, 'scale', s.toFixed(5), 'size(m)', mx.map((v, i) => (v - mn[i]).toFixed(3)).join(' '), 'width spec', '');

// ---- 頂点カラーだけで色分けされたモデル（GRヤリス）：色ごとの材質に分ける ----
// vcol: { "赤の値(小数2桁)": { name, color, rough, metal, alpha } }
if (CFG.vcol) {
  const mats = {}, matOf = k => mats[k] ||= (() => { const c = CFG.vcol[k] || { name: 'vc' + k, color: [+k, +k, +k] }; return doc.createMaterial(c.name).setBaseColorFactor([...c.color, c.alpha ?? 1]).setRoughnessFactor(c.rough ?? .5).setMetallicFactor(c.metal ?? 0).setAlphaMode(c.alpha ? 'BLEND' : 'OPAQUE').setDoubleSided(!c.alpha); })();
  for (const n of flat) for (const p of [...n.getMesh().listPrimitives()]) {
    const C = p.getAttribute('COLOR_0'), I = p.getIndices().getArray(), g = {}, v = [];
    for (let t = 0; t < I.length; t += 3) { C.getElement(I[t], v); (g[v[0].toFixed(2)] ||= []).push(I[t], I[t + 1], I[t + 2]); }
    p.setAttribute('COLOR_0', null);
    for (const [k, tri] of Object.entries(g)) n.getMesh().addPrimitive(p.clone().setMaterial(matOf(k)).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(tri))));
    n.getMesh().removePrimitive(p);
  }
}

// ---- 面の表裏がまざっているモデル：法線の向きに合わせて表をそろえる（fixWind）----
if (CFG.fixWind) { let c0 = 0; for (const p of prims()) {
  const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), I = Array.from(p.getIndices().getArray()), g = (A, i) => A.getElement(i, []).slice();
  for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [0, 1, 2].map(k => g(P, I[t + k])), u = b.map((x, k) => x - a[k]), v = c.map((x, k) => x - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], m = [0, 1, 2].map(k => g(N, I[t + k])); if (n.reduce((q, x, k) => q + x * (m[0][k] + m[1][k] + m[2][k]), 0) < 0) { const k = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = k; c0++; } }
  p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(I)));
} console.log('  fixWind', c0); }

// ---- いらない部分を取りのぞく（cut: [{ mat, min, max }] 材質と範囲 m）----
for (const { mat, min, max } of CFG.cut || []) for (const p of prims()) if (p.getMaterial()?.getName() === mat) {
  const P = p.getAttribute('POSITION'), I = p.getIndices().getArray(), keep = [], v = [], inn = i => { P.getElement(i, v); return v.every((x, a) => x >= min[a] && x <= max[a]); };
  for (let t = 0; t < I.length; t += 3) if (!(inn(I[t]) && inn(I[t + 1]) && inn(I[t + 2]))) keep.push(I[t], I[t + 1], I[t + 2]);
  console.log('  cut', mat, (I.length - keep.length) / 3); p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(keep)));
}

// ---- 前輪のハンドル切れをまっすぐに戻す（steer: { tire, mat } タイヤの材質名と、いっしょに回す材質の正規表現）----
if (CFG.steer) {
  const { tire, mat, az } = CFG.steer, reg = new RegExp(mat), v = [];
  for (const sg of [1, -1]) {
    const hit = q => Math.sign(q[0]) === sg && Math.abs(q[2] - az) < .5, pts = [];
    for (const p of prims()) if (p.getMaterial()?.getName() === tire) { const P = p.getAttribute('POSITION'); for (let i = 0; i < P.getCount(); i++) { P.getElement(i, v); if (hit(v)) pts.push(v.slice()); } }
    const mid = k => { const a = pts.map(q => q[k]); return (Math.min(...a) + Math.max(...a)) / 2; }, cx = mid(0), cz = mid(2);
    // 上から見て、タイヤの幅がいちばんせまくなる角度を探す
    let ang = 0, bw = 9; for (let a = -45; a <= 45; a += .25) { const c = Math.cos(a * Math.PI / 180), s0 = Math.sin(a * Math.PI / 180); let lo = 9, hi = -9; for (const q of pts) { const x = (q[0] - cx) * c + (q[2] - cz) * s0; lo = Math.min(lo, x); hi = Math.max(hi, x); } if (hi - lo < bw) { bw = hi - lo; ang = a; } }
    const c = Math.cos(ang * Math.PI / 180), s0 = Math.sin(ang * Math.PI / 180);
    for (const p of prims()) if (reg.test(p.getMaterial()?.getName() || '')) { const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'); for (let i = 0; i < P.getCount(); i++) { P.getElement(i, v); if (!hit(v)) continue; const x = v[0] - cx, z = v[2] - cz; P.setElement(i, [cx + x * c + z * s0, v[1], cz - x * s0 + z * c]); if (N) { N.getElement(i, v); N.setElement(i, [v[0] * c + v[2] * s0, v[1], -v[0] * s0 + v[2] * c]); } } }
    console.log('  steer', sg > 0 ? 'L' : 'R', ang, 'deg, width', bw.toFixed(3), 'center', cx.toFixed(3), cz.toFixed(3));
  }
}

// ---- ホイールの位置（タイヤの接地点から）----
const L = S.len / 1000, R0 = S.tire / 2000;
const axF = CFG.axF ?? (L - S.fo / 1000), axR = CFG.axR ?? (L - (S.fo + S.wb) / 1000);
const allV = []; for (const p of prims()) { const P = p.getAttribute('POSITION'), v = [0, 0, 0]; for (let i = 0; i < P.getCount(); i += 1) { P.getElement(i, v); if (v[1] < R0 * 2.3) allV.push([v[0], v[1], v[2]]); } }
const wheels = {};
for (const [fk, az] of [['F', axF], ['R', axR]]) for (const [sk, sg] of [['L', 1], ['R', -1]]) {
  const key = fk + sk; // FL: 前・左（+x を左とする）
  const near = allV.filter(v => Math.sign(v[0]) === sg && Math.abs(v[2] - az) < R0 * 1.3);
  const low = near.filter(v => v[1] < 0.03);
  let zc = az, xo = Math.max(...near.map(v => Math.abs(v[0])));
  if (low.length > 10) { zc = (Math.min(...low.map(v => v[2])) + Math.max(...low.map(v => v[2]))) / 2; xo = Math.max(...low.map(v => Math.abs(v[0]))); }
  // 半径：中心からの距離の分布で、タイヤ表面の外側にあるすき間を探す
  // 地面に接する円（中心 (zc, R)）上の点なら R＝(dz²＋y²)/(2y)。タイヤの表面の点はこの値が1つに集まる → 最頻値
  const bins = {};
  for (const v of near) { if (Math.abs(v[0]) < xo - 0.22 || v[1] < R0 * .5) continue; const dz = v[2] - zc, Ri = (dz * dz + v[1] * v[1]) / (2 * v[1]); if (Ri > R0 * (CFG.rMin ?? .88) && Ri < R0 * (CFG.rMax ?? 1.12)) { const k = Math.round(Ri / 0.004); bins[k] = (bins[k] || 0) + 1; } }
  const mxc = Math.max(0, ...Object.values(bins));
  const ks = Object.entries(bins).filter(([, c]) => c >= mxc * (CFG.rFrac ?? 0.3)).map(([k]) => +k);
  let Rr = ks.length ? Math.max(...ks) * 0.004 + 0.002 : R0;
  if (CFG.rScale) Rr = R0 * CFG.rScale;
  wheels[key] = { zc, yc: Rr, R: Rr, xo, xi: xo - (CFG.tw ?? 0.30), sg };
  console.log('  wheel', key, 'z', zc.toFixed(3), 'R', Rr.toFixed(3), '(spec', R0.toFixed(3) + ')', 'xo', xo.toFixed(3), 'contact pts', low.length);
}

// ---- マテリアル名をそろえる ----
const ren = (list, name) => (list || []).forEach(nm => root.listMaterials().filter(m => m.getName() === nm).forEach(m => m.setName(name)));
ren(CFG.paint, 'Paint'); ren(CFG.tone, 'Tone'); ren(CFG.glass, 'Glass');

// 不自然な色の部品を塗りかえる（recolor: { 材質名: [r, g, b] }）
for (const [nm, c] of Object.entries(CFG.recolor || {})) root.listMaterials().filter(m => m.getName() === nm).forEach(m => m.setBaseColorFactor([...c, 1]).setEmissiveFactor([0, 0, 0]));
// 完全に透明な材質（元ゲームの名残）は描いても見えないので消す
for (const n of flat) for (const p of [...n.getMesh().listPrimitives()]) { const m = p.getMaterial(); if (m && m.getAlphaMode() === 'BLEND' && m.getBaseColorFactor()[3] < .01 && !/^(Paint|Tone|Glass)$/.test(m.getName())) n.getMesh().removePrimitive(p); }
// 範囲を指定してライトカバー（Lens）にする（toLens: [{ mat, min, max }]）
for (const { mat, min, max } of CFG.toLens || []) {
  const lm = doc.createMaterial('Lens').setBaseColorFactor([.8, .85, .9, .2]).setRoughnessFactor(.02).setMetallicFactor(0).setAlphaMode('BLEND');
  for (const n of flat) for (const p of [...n.getMesh().listPrimitives()]) if (p.getMaterial()?.getName() === mat) {
    const P = p.getAttribute('POSITION'), I = p.getIndices().getArray(), A = [], B = [], v = [], inn = i => { P.getElement(i, v); return v.every((x, a) => x >= min[a] && x <= max[a]); };
    for (let t = 0; t < I.length; t += 3) (inn(I[t]) && inn(I[t + 1]) && inn(I[t + 2]) ? B : A).push(I[t], I[t + 1], I[t + 2]);
    if (!B.length) continue; const ix = a => doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(a));
    n.getMesh().addPrimitive(p.clone().setMaterial(lm).setIndices(ix(B))); if (A.length) p.setIndices(ix(A)); else n.getMesh().removePrimitive(p);
  }
}
// 窓と同じ材質のライトカバーは Lens に分ける（窓だけにスモークをかけるため）
const lens = {};
for (const n of flat) for (const p of [...n.getMesh().listPrimitives()]) {
  if (p.getMaterial()?.getName() !== 'Glass') continue;
  const P = p.getAttribute('POSITION'), I = p.getIndices().getArray(), win = [], len = [], a = [], b = [], c = [];
  for (let t = 0; t < I.length; t += 3) { P.getElement(I[t], a); P.getElement(I[t + 1], b); P.getElement(I[t + 2], c); const y = (a[1] + b[1] + c[1]) / 3, z = (a[2] + b[2] + c[2]) / 3; ((z > L * .8 && y < .95) || (z < L * .16 && y < .8) ? len : win).push(I[t], I[t + 1], I[t + 2]); }
  if (!len.length) continue;
  const m = p.getMaterial(), lm = lens[m.getBaseColorFactor().join()] ||= m.clone().setName('Lens');
  n.getMesh().addPrimitive(p.clone().setMaterial(lm).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(len))));
  if (win.length) p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(win))); else n.getMesh().removePrimitive(p);
}

// ---- ホイールの三角形を切り出す ----
const inWheel = (v, w) => Math.sign(v[0]) === w.sg && Math.abs(v[0]) >= w.xi && Math.abs(v[0]) <= w.xo + 0.03 && Math.hypot(v[2] - w.zc, v[1] - w.yc) <= w.R * (CFG.rPad ?? 1.04);
const wheelNodes = {};
for (const n of [...flat]) {
  const mesh = n.getMesh();
  for (const p of [...mesh.listPrimitives()]) {
    if (/^(Paint|Tone|Glass)$/.test(p.getMaterial()?.getName() || '') || (CFG.noWheel && new RegExp(CFG.noWheel).test(p.getMaterial()?.getName() || ''))) continue;
    const P = p.getAttribute('POSITION'); let I = p.getIndices(); const idx = I ? Array.from(I.getArray()) : [...Array(P.getCount()).keys()];
    const keep = [], parts = { FL: [], FR: [], RL: [], RR: [] }, a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
    for (let t = 0; t < idx.length; t += 3) {
      P.getElement(idx[t], a); P.getElement(idx[t + 1], b); P.getElement(idx[t + 2], c);
      let hit = null; if (CFG.wheelMat && new RegExp(CFG.wheelMat).test(p.getMaterial()?.getName() || '')) { const m = [0, 1, 2].map(i => (a[i] + b[i] + c[i]) / 3); hit = Object.keys(wheels).find(k => wheels[k].sg === Math.sign(m[0]) && Math.abs(wheels[k].zc - m[2]) < .6); }
      else for (const [k, w] of Object.entries(wheels)) if (inWheel(a, w) && inWheel(b, w) && inWheel(c, w)) { hit = k; break; }
      (hit ? parts[hit] : keep).push(idx[t], idx[t + 1], idx[t + 2]);
    }
    if (keep.length === idx.length) continue;
    for (const [k, tri] of Object.entries(parts)) {
      if (!tri.length) continue;
      const q = p.clone(); q.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(tri)));
      (wheelNodes[k] ||= doc.createNode('Wheel_' + k).setMesh(doc.createMesh('Wheel_' + k))).getMesh().addPrimitive(q);
    }
    if (keep.length) { if (!I) { I = doc.createAccessor().setType('SCALAR'); p.setIndices(I); } p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(keep))); }
    else mesh.removePrimitive(p);
  }
}
for (const n of Object.values(wheelNodes)) scene.addChild(n);
console.log('  wheel parts', Object.entries(wheelNodes).map(([k, n]) => k + ':' + n.getMesh().listPrimitives().reduce((t, p) => t + p.getIndices().getCount() / 3, 0)).join(' '));


// ---- 間引き ----
await doc.transform(weld());
const tri = p => (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3;
let before = 0; for (const p of root.listMeshes().flatMap(m => m.listPrimitives())) before += tri(p);
const target = CFG.target ?? 160000, base = Math.min(1, target / before);
// ボディ色の面は、形だけでなく面の向き（法線）も守って間引く。形だけで間引くと、ボディの映り込みがまだらになる
function simplify(p, ratio, keepNormal) {
  const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), n = P.getCount(), v = [];
  const pos = new Float32Array(n * 3), at = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) { P.getElement(i, v); pos.set(v.slice(0, 3), i * 3); if (N) { N.getElement(i, v); at.set(v.slice(0, 3), i * 5); } if (U) { U.getElement(i, v); at.set(v.slice(0, 2), i * 5 + 3); } }
  const I = new Uint32Array(p.getIndices().getArray()), tgt = Math.floor(I.length * ratio / 3) * 3;
  const nm = p.getMaterial()?.getName() || ''; // sloppy：見えにくい内装などを、形をくずして大きくへらす
  const [idx] = CFG.sloppy && new RegExp(CFG.sloppy).test(nm) ? MeshoptSimplifier.simplifySloppy(I, pos, 3, null, tgt, .03) : keepNormal ? MeshoptSimplifier.simplifyWithAttributes(I, pos, 3, at, 5, [.5, .5, .5, .2, .2], null, tgt, CFG.err ?? .004, CFG.lock ? ['LockBorder'] : [])
    : MeshoptSimplifier.simplify(I, pos, 3, tgt, CFG.err2 ?? .002, []);
  p.setIndices(doc.createAccessor().setType('SCALAR').setArray(idx)); compactPrimitive(p);
}
let after = 0;
for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
  const nm = p.getMaterial()?.getName() || '';
  let r = nm === 'Paint' ? Math.min(1, base * 1.6) : nm === 'Glass' ? Math.min(1, base * 1.3) : /^Wheel_/.test(mesh.getName()) ? base * .7 : base;
  if (!RAW && r < 0.98 && tri(p) > 200) simplify(p, r, /^(Paint|Tone)$/.test(nm) || (!!CFG.keep && new RegExp(CFG.keep).test(nm)));
  after += tri(p);
}
console.log('  triangles', Math.round(before), '->', Math.round(after));
await doc.transform(dedup(), prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [CFG.tex ?? 1024, CFG.tex ?? 1024], quality: 80 }), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, doc);
console.log('  wrote', out, (fs.statSync(out).size / 1e6).toFixed(2), 'MB');
