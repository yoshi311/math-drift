// 車の3D描画（three.js）：実車寸法の形状データからボディを生成し、映り込みのある塗装で描く
// ・renderCarImage(): 共有の描画エンジンで静止画（dataURL）を作る（キャッシュつき）
// ・mountViewer(): ガレージ用の、指で回せる表示
import * as THREE from '../vendor/three/three.module.min.js';
import { RoomEnvironment } from '../vendor/three/RoomEnvironment.js';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { GLTFLoader } from '../vendor/three/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/three/meshopt_decoder.module.js';
import { SHAPES } from '../../data/car-shapes.js';
import { carById } from '../../data/cars.js';
import { COLORS } from '../../data/parts.js';
import { measure, frontLip, sideSkirt, fenders, rearWing, cutStockWing, WIDE } from './aero3d.js';
import { FIXED_TAIL, FULL_KIT } from './aero-info.js';
import { liveryTextures, bakeCarPos, applyLivery } from './livery.js';
import { AE86, buildAE86Body, addAE86Parts, hwAt as ae86hw, topAt as ae86top } from './cars3d/ae86.js';

// ===== プロ製の3Dモデル（glTF）：あれば最優先で使う =====
// AE86：「Toyota AE86 Sprinter Trueno Zenki」Martin Trafas 作（CC BY 4.0）を軽量化（models/CREDITS.md）
// 元データは cm 単位・前が+z。読み込み後に m 単位・前が+x・後端 x=0 に合わせる
// paint/tone/glass：ボディ色・ツートン下側・ガラスのマテリアル名、wheel：ホイールのノード名（FL/FR/RL/RR）
const MODELS = {
  ae86: { url: '../../models/ae86.glb', scale: .01, zMin: -212.42, yMin: .57, popup: [70, 181, 1.17],
    paint: ['Primary'], tone: ['Secondary'], glass: ['Windows'], wheel: /^(FL|FR|RL|RR)_(Wheel|Caliper)/ },
  // S13：「1992 Nissan Silvia S13」bagged_ls 作（CC BY 4.0）
  s13: { url: '../../models/s13.glb', scale: 1, zMin: -2.2943, yMin: -.0024,
    paint: ['CarPaint'], tone: ['CarPaint2'], glass: ['Windows'], wheel: /^(FL|FR|RL|RR)_\d+$/ },
  // EK9：「Honda Civic Type R (EK9)」GT Cars: Hyperspeed 作（CC BY 4.0）。元が約6%小さいので実寸（全長4180）へ拡大
  ek9: { url: '../../models/ek9.glb', scale: 1.0626, zMin: -1.8783, yMin: .0015,
    paint: ['Body_MAT'], tone: [], glass: ['Glass_MAT', 'Glass_02_MAT'], wheel: /^Wheel_(FL|FR|RL|RR)_\d+$/ },
};
// そのほかの車：Sketchfab の CC BY 4.0 モデルを、開発用ツール（tools/model-prep2.mjs）で共通形式にしたもの
// 共通形式：単位 m・前が +z・後端 z=0・地面 y=0。ボディ色＝Paint、ガラス＝Glass、ホイール＝Wheel_FL/FR/RL/RR（作者は models/CREDITS.md）
for (const id of ['ae86l', 'r32', 'gc8', 's15', 'a80', 'nsx', 'na6', 'gr86', 'gryaris', 'kpgc10', 's30', 'fd3s', 'ct9a', 'rz34', 'r34', 't2000gt', 'fk8', 'r35', 'lfa', 'fc3s', 'kpgc110', 's14', 'st205', 'evo9w', 's30rb', 'z33rb', 'delta'])
  MODELS[id] = { url: `../../models/${id}.glb`, scale: 1, zMin: 0, yMin: 0, paint: ['Paint'], tone: ['Tone'], glass: ['Glass'], wheel: /^Wheel_(FL|FR|RL|RR)$/ };
MODELS.gryaris.twoSide = true;                 // 元データの面の表裏がまざっている
MODELS.ae86l.lower = '02_Secondary';           // 黒い下半分にもゼッケンやデザインをのせる
MODELS.ae86l.popup = [.69, 3.9, 1.17];         // リトラを閉じるヒンジ（m）
const FIELD = new Map(); // 車体の表面を測った結果（aero3d.js）
const MODEL_SCENE = new Map(), MODEL_LOAD = new Map();
// 読み込んだモデルは、メモリを食うので最近使った数台だけ残す（iPad 対策）
let KEEP = 3;
export function setModelKeep(n) { KEEP = n; } // レースでは一度に5台ぶん使う
function touchModel(id) {
  if (!MODEL_SCENE.has(id)) return;
  const sc = MODEL_SCENE.get(id); MODEL_SCENE.delete(id); MODEL_SCENE.set(id, sc);
  while (MODEL_SCENE.size > KEEP) {
    const [old, osc] = MODEL_SCENE.entries().next().value;
    MODEL_SCENE.delete(old); MODEL_LOAD.delete(old);
    osc.traverse(o => { if (o.geometry) o.geometry.dispose(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => { for (const k in x) if (x[k]?.isTexture) x[k].dispose(); x.dispose(); }); });
  }
}
export function hasModel(id) { return !!MODELS[id]; }
export function loadModel(id) {
  if (!MODELS[id]) return Promise.resolve(null);
  if (!MODEL_LOAD.has(id)) MODEL_LOAD.set(id, new Promise(res => {
    const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder);
    l.load(new URL(MODELS[id].url, import.meta.url).href, g => { g.scene.traverse(o => { o.userData.shared = true; if (o.isMesh) { o.castShadow = true; } }); MODEL_SCENE.set(id, g.scene); touchModel(id); res(g.scene); }, undefined, e => { console.warn('model load failed', id, e); MODEL_LOAD.delete(id); res(null); });
  }));
  return MODEL_LOAD.get(id).then(sc => { touchModel(id); return sc; });
}
// glbからボディを組む（塗装・ツートン・ガラスの濃さを差しかえ、ホイールは車高と別に動かす）
function buildFromModel(id, cfg, mats, root, bodyG) {
  const M = MODELS[id], src = MODEL_SCENE.get(id);
  const m = src.clone(true);
  m.rotation.y = Math.PI / 2; m.scale.setScalar(M.scale);
  m.position.set(-M.zMin * M.scale, -M.yMin * M.scale, 0);
  const tintOp = [.55, .78, .93][cfg.tint || 0];
  const front = mt => { const c = mt.clone(); c.side = THREE.FrontSide; return c; };
  const paintF = M.twoSide ? mats.paint.clone() : front(mats.paint), toneF = cfg.tone ? front(mats.tone) : paintF;
  paintF.userData.own = toneF.userData.own = true;
  m.traverse(o => {
    if (!o.isMesh) return;
    const n = o.material?.name || '';
    if (M.paint.includes(n)) { o.material = paintF; o.userData.paint = true; }
    else if (M.tone.includes(n)) { o.material = toneF; o.userData.tone = true; }
    else if (M.glass.includes(n)) { o.userData.glass = true; const g = o.material.clone(); g.transparent = true; g.opacity = tintOp; g.color = new THREE.Color('#0c1218'); g.roughness = .03; g.metalness = 0; g.envMapIntensity = 1.6; g.side = THREE.FrontSide; g.userData.own = true; o.material = g; }
    else if (n === 'Lens') { const g = o.material.clone(); g.transparent = true; g.opacity = Math.min(g.opacity, .28); g.roughness = .02; g.metalness = 0; g.envMapIntensity = 2; g.userData.own = true; o.material = g; } // ライトのカバーは透明のまま
  });
  const hy = bodyG.position.y; bodyG.position.y = 0;
  bodyG.add(m); root.add(bodyG); root.updateMatrixWorld(true);
  // リトラクタブルヘッドライトを閉じる（元データは開いた状態。ヒンジ位置で回転）
  if (M.popup && !cfg.popupUp) {
    const [Y0, Z0, ang] = M.popup;
    const pivot = new THREE.Group(); pivot.position.set(0, Y0, Z0); m.add(pivot); m.updateMatrixWorld(true);
    const lamps = []; m.traverse(o => { if (/^Headlights/.test(o.name) && !/^Headlights/.test(o.parent?.name || '')) lamps.push(o); });
    lamps.forEach(o => pivot.attach(o)); pivot.rotation.x = ang; m.updateMatrixWorld(true);
  }
  // ホイール（FL/FR/RL/RR）はボディから外して地面基準に置く
  const wheels = [];
  m.traverse(o => { if (M.wheel.test(o.name) && !M.wheel.test(o.parent?.name || '')) wheels.push(o); });
  const boxes = {};
  for (const w of wheels) { const k = (w.name.match(/FL|FR|RL|RR/) || ['XX'])[0]; (boxes[k] ||= new THREE.Box3()).union(new THREE.Box3().setFromObject(w, true)); }
  const centers = {};
  for (const [k, b] of Object.entries(boxes)) { const c = b.getCenter(new THREE.Vector3()); c.r = (b.max.y - b.min.y) / 2; centers[k] = c; }
  // ホイールごとに中心の軸（pivot）を作って付ける → レースで回せる
  for (const [k, c] of Object.entries(centers)) { const pv = new THREE.Group(); pv.rotation.order = 'YXZ'; pv.position.copy(c); root.add(pv); c.pivot = pv; }
  root.updateMatrixWorld(true);
  dressLamps(m, SHAPES[id].len / 1000);
  // タイヤが明るい灰色のままのモデル（2000GTなど）は、外周の部品をゴムの質感にする
  const tv = new THREE.Vector3();
  for (const w of wheels) w.traverse(o => {
    const mt = o.material, c = centers[(w.name.match(/FL|FR|RL|RR/) || ['XX'])[0]];
    if (!o.isMesh || !c || Array.isArray(mt) || (mt.metalness ?? 0) > .4 || !mt.color) return;
    const P = o.geometry.attributes.position, step = Math.max(1, Math.floor(P.count / 300)); let sum = 0, k = 0;
    for (let v = 0; v < P.count; v += step) { tv.fromBufferAttribute(P, v).applyMatrix4(o.matrixWorld); sum += Math.hypot(tv.x - c.x, tv.y - c.y); k++; }
    if (!k || sum / k < c.r * .8) return;
    const hsl = {}; mt.color.getHSL(hsl);
    if (!mt.map && hsl.l > .02 && hsl.s < .25) o.material = mats.tire;
    else { const g = mt.clone(); g.roughness = Math.max(.8, g.roughness); g.metalness = 0; g.envMapIntensity = .5; g.userData.own = true; o.material = g; }
  });
  for (const w of wheels) {
    centers[(w.name.match(/FL|FR|RL|RR/) || ['XX'])[0]].pivot.attach(w);
    if (cfg.wheel && cfg.wheel !== 'stock') w.visible = false;
  }
  // 車体の表面を測る（車ごとに1回）。エアロとデザインは、この形に合わせる
  root.updateMatrixWorld(true);
  const newWing = cfg.wing && !FIXED_TAIL[id]?.includes(cfg.wing);
  if (newWing) cutStockWing(id, m); // 社外ウイングを選んだら、純正ウイングは外す
  if (!FIELD.has(id + !!newWing)) FIELD.set(id + !!newWing, measure(m, SHAPES[id].len / 1000, centers));
  const S = SHAPES[id], len = S.len / 1000, F = FIELD.get(id + !!newWing), info = { len, width: WIDTH[id] / 1000, belt: S.belt / 1000, sill: F.sill, door: S.doors ? S.doors.map(v => v / 1000) : [len / 2 + .4, len / 2 - .6], hood: [(S.hood?.[0] || S.len * .66) / 1000, len - .25], F: F.F, R: F.R, logoX: M.lower ? .3 : 0 };
  const lv = liveryTextures(cfg, info);
  if (lv) {
    const seen = new Map(); let lowF = null;
    if (M.lower) m.traverse(o => { if (o.isMesh && o.material.name === M.lower) { lowF ||= front(o.material); lowF.metalness = 0; lowF.userData.own = true; o.material = lowF; o.userData.paint = true; } });
    m.traverse(o => { if (!o.isMesh || !(o.userData.paint || o.userData.tone)) return; const g = o.geometry; if (seen.has(g)) { o.geometry = g.clone(); o.geometry.deleteAttribute('carPos'); o.userData.shared = false; } seen.set(g, 1); bakeCarPos(o); });
    for (const mt of new Set([paintF, toneF, lowF])) if (mt) applyLivery(mt, lv, info);
    applyLivery(mats.paint, lv, info); root.userData.livery = lv;
  }
  bodyG.position.y = hy;
  return centers;
}

// 後ろの赤いランプを、うっすら点灯させる（材質の色と位置で見分ける）
function dressLamps(m, len) {
  const bx = new THREE.Box3();
  m.traverse(o => {
    const mt = o.material; if (!o.isMesh || Array.isArray(mt) || !mt.color || mt.map || o.userData.paint || o.userData.glass) return;
    const { r, g, b } = mt.color; if (r < .12 || g > r * .3 || b > r * .3) return;
    bx.setFromObject(o); if (bx.max.x > len * .16 || bx.max.y > 1.15 || bx.min.y < .35) return;
    const c = mt.clone(); c.emissive = new THREE.Color('#ff1420'); c.emissiveIntensity = .55; c.roughness = .15; c.userData.own = true; o.material = c;
  });
}

// 実車資料から作り込んだ専用モデル（車種ID → 生成関数）
const DETAIL = {
  ae86: (cfg, mats) => ({ mesh: buildAE86Body(cfg, mats), hwAt: ae86hw, topAt: ae86top, hw0: AE86.hw0, parts: g => addAE86Parts(g, cfg, mats, { plate: plateTex, emblem: () => canvasTex(256, 48, gg => { gg.fillStyle = '#e8ecf0'; gg.font = '900 40px sans-serif'; gg.textAlign = 'center'; gg.textBaseline = 'middle'; gg.fillText('TRUENO', 128, 26); }) }) }),
};

const MM = 0.001;
// 全幅（mm・公表値）
const WIDTH = { ae86: 1625, ae86l: 1625, s13: 1690, ek9: 1695, r32: 1755, gc8: 1690, s15: 1695, a80: 1810, nsx: 1810, na6: 1675, gr86: 1775, gryaris: 1805, kpgc10: 1665, s30: 1630, fd3s: 1760, ct9a: 1770, rz34: 1845, r34: 1785, t2000gt: 1600, fk8: 1875, r35: 1895, lfa: 1895, fc3s: 1690, kpgc110: 1695, s14: 1850, st205: 1750, evo9w: 1850, s30rb: 1760, z33rb: 1930, delta: 1770 };

// ===== 輪郭の処理 =====
function densify(pts) {
  // 角丸ポリゴンを細かい点列に（2次ベジェで角を丸める）
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const [x, y, r] = pts[i], p = pts[(i - 1 + n) % n], q = pts[(i + 1) % n];
    const d1 = Math.hypot(x - p[0], y - p[1]) || 1, d2 = Math.hypot(q[0] - x, q[1] - y) || 1;
    const rr = Math.min(r || 0, d1 / 2, d2 / 2);
    const a = [x + (p[0] - x) * rr / d1, y + (p[1] - y) * rr / d1], b = [x + (q[0] - x) * rr / d2, y + (q[1] - y) * rr / d2];
    const steps = rr > 0 ? 8 : 1;
    for (let k = 0; k <= steps; k++) {
      const t = steps === 1 ? 0 : k / steps, u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * x + t * t * b[0], u * u * a[1] + 2 * u * t * y + t * t * b[1]]);
    }
  }
  return out;
}
function vspan(poly, x) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) {
      const y = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
  }
  return [lo, hi];
}
function inPoly(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ===== 素材 =====
// 塗装の仕上げ：色の一覧（data/parts.js の COLORS）から。一覧にない色（純正色・自由に調色）は色から推測
export function finishOf(hex) {
  const k = String(hex || '').toLowerCase(), hit = COLORS.find(c => c.hex && c.hex.toLowerCase() === k);
  if (hit) return hit.finish;
  const hsl = {}; new THREE.Color(hex).getHSL(hsl);
  return hsl.s < .3 && hsl.l > .05 && hsl.l < .8 ? 'metallic' : 'solid';
}
function paintMat(hex) {
  const c = new THREE.Color(hex), f = finishOf(hex);
  const base = { color: c, side: THREE.DoubleSide, clearcoat: 1, clearcoatRoughness: .03 };
  // ソリッド：下地はつやをおさえ、クリア層だけがつやを出す。メタリック：角度で明るさが変わる。パール：見る角度で色が少しずれる。マット：クリア層なし
  if (f === 'metallic') return new THREE.MeshPhysicalMaterial({ ...base, metalness: .6, roughness: .36, envMapIntensity: 1.5 });
  if (f === 'pearl') return new THREE.MeshPhysicalMaterial({ ...base, metalness: .3, roughness: .34, envMapIntensity: 1.35, iridescence: .18, iridescenceIOR: 1.6, iridescenceThicknessRange: [260, 560] });
  if (f === 'matte') return new THREE.MeshPhysicalMaterial({ color: c, side: THREE.DoubleSide, metalness: .15, roughness: .58, envMapIntensity: 1.1 });
  const h = {}; c.getHSL(h); if (h.l > .75) c.multiplyScalar(.62); else if (h.s > .5) c.multiplyScalar(.72); // 明るい照明で白が飛んだり、赤や黄が白っぽくなったりするのを防ぐ
  return new THREE.MeshPhysicalMaterial({ ...base, metalness: 0, roughness: .5, envMapIntensity: 1.15 });
}
function canvasTex(w, h, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
let CARBON = null;
const carbonTex = () => CARBON || (CARBON = (() => { const t = canvasTex(64, 64, (g) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#2b2d31' : '#16171a'; g.fillRect(x * 8, y * 8, 8, 8); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(12, 4); return t; })());
let PLATE = null;
const plateTex = () => PLATE || (PLATE = canvasTex(256, 128, (g) => { g.fillStyle = '#f4f4ee'; g.fillRect(0, 0, 256, 128); g.strokeStyle = '#2f6b3a'; g.lineWidth = 6; g.strokeRect(5, 5, 246, 118); g.fillStyle = '#2f6b3a'; g.font = '700 26px sans-serif'; g.textAlign = 'center'; g.fillText('群馬 330', 128, 40); g.font = '900 58px sans-serif'; g.fillText('86-86', 140, 106); }));

// ===== ボディのメッシュ生成 =====
function buildBody(S, cfg, mats) {
  const len = S.len, hw0 = (WIDTH[cfgId(S)] || 1750) / 2;
  const poly = densify(S.body);
  const xs = poly.map(p => p[0]);
  const xmin = Math.min(...xs) + 1, xmax = Math.max(...xs) - 1;
  const NS = 120, stations = [];
  for (let i = 0; i <= NS; i++) { const t = i / NS; stations.push(xmin + (xmax - xmin) * (0.5 - 0.5 * Math.cos(Math.PI * t))); }
  const wy = S.tire / 2, archR = S.tire / 2 + 45;
  const wheelsX = [len - S.fo, len - S.fo - S.wb];
  const glass = S.glass ? densify(S.glass) : null;
  // ルーフの前後端・デッキ位置
  const tops = stations.map(x => vspan(poly, x)[1]);
  const ymax = Math.max(...tops);
  let roofF = len * .55, roofR = len * .35;
  for (let i = NS; i >= 0; i--) if (tops[i] > ymax - 60) { roofF = stations[i]; break; }
  for (let i = 0; i <= NS; i++) if (tops[i] > ymax - 60) { roofR = stations[i]; break; }
  const cowl = S.hood ? S.hood[0] : roofF + 600;
  let deck = roofR - 500;
  for (let i = 0; i <= NS; i++) if (stations[i] < roofR && tops[i] > S.belt + 60) { deck = stations[i]; break; }
  const split = (S.belt + S.rocker) / 2 - 30;

  const verts = [], secs = [];
  stations.forEach((x, si) => {
    let [yb, yt] = vspan(poly, x);
    if (!isFinite(yb)) { yb = 300; yt = 320; }
    for (const wx of wheelsX) { const dx = x - wx; if (Math.abs(dx) < archR) yb = Math.max(yb, wy + Math.sqrt(archR * archR - dx * dx)); }
    if (yt < yb + 20) yt = yb + 20;
    const dEnd = Math.min(x - xmin, xmax - x), front = x > len / 2;
    const Rc = front ? 420 : 320, u = Math.min(1, dEnd / Rc);
    const taper = (front ? .52 : .62) + (1 - (front ? .52 : .62)) * Math.sqrt(1 - Math.pow(1 - u, 2));
    const hw = hw0 * taper;
    const h = yt - yb, belt = Math.min(S.belt, yt - 30);
    const g = S.open ? 0 : clamp((yt - S.belt - 40) / 180, 0, 1);
    const P = [
      [0, yb], [hw * .9, yb], [hw * .985, yb + Math.min(120, h * .15)], [hw, yb + (belt - yb) * .55],
      [hw * .985, lerp(yt - Math.min(90, h * .25), S.belt, g)],
      [lerp(hw * .955, hw * .93, g), lerp(yt - Math.min(45, h * .12), S.belt + (yt - S.belt) * .14, g)],
      [lerp(hw * .86, hw * .74, g), lerp(yt - 12, yt - 55, g)],
      [lerp(hw * .64, hw * .55, g), lerp(yt - 2, yt - 8, g)],
      [0, lerp(yt + 3, yt, g)],
    ];
    secs.push({ x, P, g });
  });
  // 前後の端は断面を1点にすぼめて閉じる
  const pinch = (sc, dx) => { const cy = sc.P.reduce((t, p) => t + p[1], 0) / sc.P.length; return { x: sc.x + dx, P: sc.P.map(() => [0, cy]), g: sc.g }; };
  secs.unshift(pinch(secs[0], -4)); secs.push(pinch(secs[secs.length - 1], 4));
  // 頂点：各断面で 右半分（0..8）→ 左半分（7..1）の順に一周（17点）
  const ring = P => [...P.map(([z, y]) => [z, y]), ...P.slice(1, 8).reverse().map(([z, y]) => [-z, y])];
  const R = 16;
  secs.forEach(s => { s.ring = ring(s.P); s.ring.forEach(([z, y]) => verts.push(s.x * MM, y * MM, z * MM)); });
  const groups = { paint: [], tone: [], glass: [], under: [] };
  const seg = k => (k <= 8 ? k : 16 - k); // 左右で同じ区間番号
  for (let i = 0; i < secs.length - 1; i++) {
    for (let k = 0; k < R; k++) {
      const a = i * R + k, b = i * R + (k + 1) % R, c = (i + 1) * R + k, d = (i + 1) * R + (k + 1) % R;
      const s = secs[i], sn = secs[i + 1];
      const xm = (s.x + sn.x) / 2, gm = (s.g + sn.g) / 2;
      const sk = Math.min(seg(k), seg((k + 1) % R));
      const ym = (s.ring[k][1] + s.ring[(k + 1) % R][1]) / 2;
      let grp = 'paint';
      const endQuad = i === 0 || i === secs.length - 2;
      if (endQuad) grp = cfg.tone && ym < split ? 'tone' : 'paint';
      else if (k === 0 || k === R - 1) grp = 'under';
      else if (gm > .5 && glass && sk === 5 && inPoly(glass, xm, ym) && !(S.bp && Math.abs(xm - (S.bp - 60)) < 55) && !(S.qp && Math.abs(xm - (S.qp - 40)) < 40)) grp = 'glass';
      else if (gm > .5 && (sk === 6 || sk === 7) && ((xm > roofF && xm < cowl) || (xm < roofR && xm > deck))) grp = 'glass';
      else if (cfg.tone && ym < split) grp = 'tone';
      groups[grp].push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  const order = ['paint', 'tone', 'glass', 'under'], idx = [];
  order.forEach((k, mi) => { const st = idx.length; idx.push(...groups[k]); geo.addGroup(st, groups[k].length, mi); });
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, [mats.paint, mats.tone || mats.paint, mats.glass, mats.under]);
  mesh.castShadow = true;
  // 断面から半幅を引く関数（パーツ配置用）
  const hwAt = x => { let best = secs[0]; for (const s of secs) if (Math.abs(s.x - x) < Math.abs(best.x - x)) best = s; return best.P[3][0]; };
  const topAt = x => vspan(poly, x)[1];
  return { mesh, hwAt, hw0, roofF, roofR, cowl, topAt };
}
const cfgId = S => S.__id;

// ===== ホイール =====
function buildWheel(S, cfg, side, mats) {
  const g = new THREE.Group();
  const R = S.tire / 2 * MM, rr = Math.min(R - .045, (cfg.inch * 25.4 / 2 + 18) * MM), tw = .215;
  // タイヤ（回転体の断面）
  const prof = [];
  const steps = 10;
  prof.push(new THREE.Vector2(rr - .005, -tw / 2));
  for (let i = 0; i <= steps; i++) { const a = -Math.PI / 2 + Math.PI * i / steps; prof.push(new THREE.Vector2(R - .03 + Math.cos(a) * .03, Math.sin(a) * (tw / 2))); }
  prof.push(new THREE.Vector2(rr - .005, tw / 2));
  const tire = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), mats.tire);
  tire.rotation.x = Math.PI / 2; tire.castShadow = true; g.add(tire);
  // ブレーキ
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rr * .78, rr * .78, .028, 32), mats.rotor); disc.rotation.x = Math.PI / 2; disc.position.z = side * .01; g.add(disc);
  const cal = new THREE.Mesh(new THREE.BoxGeometry(rr * .5, rr * .32, .05), mats.caliper); cal.position.set(-rr * .38, rr * .45, side * .04); cal.rotation.z = -.6; g.add(cal);
  // リム
  const rimG = new THREE.Group(); rimG.position.z = side * (tw / 2 - .03);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rr - .008, .012, 10, 48), mats.rim); rimG.add(lip);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rr - .01, rr - .01, .14, 40, 1, true), mats.rimDark); barrel.rotation.x = Math.PI / 2; barrel.position.z = -side * .07; rimG.add(barrel);
  const face = (r, mat, depth = .02) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, depth, 40), mat); m.rotation.x = Math.PI / 2; return m; };
  const d = cfg.wheel === 'stock' ? 'steel' : cfg.wheel;
  if (d === 'steel') {
    rimG.add(face(rr * .95, mats.steel));
    for (let i = 0; i < 6; i++) { const h = face(rr * .1, mats.rimDark, .03); const a = i * Math.PI / 3; h.position.set(Math.cos(a) * rr * .6, Math.sin(a) * rr * .6, side * .005); rimG.add(h); }
    const cap = face(rr * .3, mats.chrome, .04); cap.position.z = side * .01; rimG.add(cap);
  } else if (d === 'disc') {
    rimG.add(face(rr * .96, mats.rim, .03));
    const cap = face(rr * .2, mats.rimDark, .04); cap.position.z = side * .01; rimG.add(cap);
  } else {
    const inner = face(rr * .96, mats.rimDark, .01); inner.position.z = -side * .03; rimG.add(inner);
    const n = d === '5spoke' ? 5 : d === '6spoke' ? 6 : d === 'deep' ? 8 : 16;
    const wdt = d === 'mesh' ? .012 : d === 'deep' ? .03 : d === '5spoke' ? .06 : .04;
    const startR = d === 'deep' ? rr * .2 : rr * .22, endR = d === 'deep' ? rr * .68 : rr * .95;
    for (let i = 0; i < n; i++) {
      const a = i * 2 * Math.PI / n;
      const make = (ang) => { const sp = new THREE.Mesh(new THREE.BoxGeometry(endR - startR, wdt, .03), mats.rim); sp.position.set(Math.cos(ang) * (startR + endR) / 2, Math.sin(ang) * (startR + endR) / 2, side * .005); sp.rotation.z = ang; return sp; };
      if (d === 'mesh') { const s1 = make(a + .25); s1.rotation.z += .45; rimG.add(s1); const s2 = make(a - .25); s2.rotation.z -= .45; rimG.add(s2); }
      else rimG.add(make(a));
    }
    if (d === 'deep') { const dish = new THREE.Mesh(new THREE.TorusGeometry(rr * .82, rr * .13, 8, 40), mats.rim); dish.position.z = side * .005; rimG.add(dish); }
    const hub = face(rr * .26, mats.rim, .05); hub.position.z = side * .01; rimG.add(hub);
  }
  g.add(rimG);
  return g;
}

// ===== パーツ =====
function box(w, h, d, mat, x, y, z, rz = 0) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = true; return m; }
function bboxOf(pts) { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; }

function wing(type, S, B, mats, body) {
  const g = new THREE.Group();
  const [wx, wyy] = S.wingAt || [200, 900];
  const span = B.hw0 * 2 * MM * .92;
  const spec = { 1: { h: 25, c: 230, t: 30, up: 0 }, 2: { h: 110, c: 260, t: 35, up: 1 }, 3: { h: 300, c: 330, t: 30, up: 1, plate: 1 },
    sti: { h: 150, c: 230, t: 35, up: 1 }, evo: { h: 170, c: 280, t: 30, up: 1, dark: 1 }, r34: { h: 90, c: 260, t: 30, up: 1 }, r32: { h: 30, c: 200, t: 25, up: 0 },
    hoop: { h: 160, c: 220, t: 35, up: 1, hoop: 1 }, fk8: { h: 150, c: 300, t: 30, up: 1, dark: 1 }, roof: { h: 20, c: 260, t: 25, up: 0 } }[type];
  if (!spec) return g;
  const mat = spec.dark || type === 3 ? mats.trim : body;
  const y = (wyy + spec.h) * MM, x = wx * MM;
  g.add(box(spec.c * MM, spec.t * MM, span, mat, x, y, 0, .08));
  if (spec.up) for (const z of [-1, 1]) g.add(box(.05, spec.h * MM, .03, spec.hoop ? body : mats.trim, x + (spec.hoop ? -.04 : .02), (wyy + spec.h / 2) * MM, z * span * (spec.hoop ? .48 : .32)));
  if (spec.plate) for (const z of [-1, 1]) g.add(box(.36, .16, .008, mats.trim, x, y, z * span / 2));
  return g;
}

// ===== 車1台を組み立てる =====
export function buildCar(carId, cfg) {
  if (FULL_KIT.has(carId)) cfg = { ...cfg, lip: 0, skirt: 0, fender: 0 }; // 最初から付いているエアロと重なるので、形は変えない
  const car = carById(carId);
  const S = { ...(SHAPES[car.id] || SHAPES.ae86), __id: car.id };
  const col = cfg.color || car.color;
  const tintCol = ['#152029', '#0b1015', '#050608'][cfg.tint || 0];
  const mats = {
    paint: paintMat(col), tone: cfg.tone ? paintMat(cfg.color2 || '#111111') : null,
    glass: new THREE.MeshPhysicalMaterial({ color: tintCol, metalness: .2, roughness: .03, clearcoat: 1, envMapIntensity: 1.1, side: THREE.DoubleSide }),
    under: new THREE.MeshStandardMaterial({ color: '#0a0a0b', roughness: .9, side: THREE.DoubleSide }),
    tire: new THREE.MeshStandardMaterial({ color: '#17181a', roughness: .86, envMapIntensity: .6 }),
    rim: new THREE.MeshStandardMaterial({ color: cfg.wcolor || '#c9ced6', metalness: .92, roughness: .22 }),
    rimDark: new THREE.MeshStandardMaterial({ color: '#1b1c1f', metalness: .6, roughness: .5 }),
    steel: new THREE.MeshStandardMaterial({ color: '#3c4047', metalness: .5, roughness: .45 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#eef1f5', metalness: 1, roughness: .08 }),
    rotor: new THREE.MeshStandardMaterial({ color: '#8b9097', metalness: .85, roughness: .35 }),
    caliper: new THREE.MeshStandardMaterial({ color: '#c4161c', metalness: .3, roughness: .4 }),
    trim: new THREE.MeshStandardMaterial({ color: '#121315', metalness: .3, roughness: .45 }),
    grille: new THREE.MeshStandardMaterial({ color: '#08090a', metalness: .2, roughness: .7 }),
    head: new THREE.MeshStandardMaterial({ color: '#dfe9f5', emissive: '#e8f2ff', emissiveIntensity: .55, metalness: .4, roughness: .1 }),
    tail: new THREE.MeshStandardMaterial({ color: '#7a0710', emissive: '#ff1a2a', emissiveIntensity: .45, roughness: .2 }),
    amber: new THREE.MeshStandardMaterial({ color: '#ff9a1a', emissive: '#ff8a00', emissiveIntensity: .3, roughness: .3 }),
    clear: new THREE.MeshPhysicalMaterial({ color: '#e9eef3', metalness: .3, roughness: .08, clearcoat: 1 }),
    bumper: new THREE.MeshStandardMaterial({ color: '#16171a', metalness: .05, roughness: .62, side: THREE.DoubleSide }),
    alu: new THREE.MeshStandardMaterial({ color: '#aeb4bc', metalness: .9, roughness: .32 }),
    gap: new THREE.MeshBasicMaterial({ color: '#050506' }),
    mirror: new THREE.MeshStandardMaterial({ color: '#c8d0da', metalness: 1, roughness: .05 }),
  };
  const root = new THREE.Group();
  const bodyG = new THREE.Group();
  bodyG.position.y = (cfg.height || 0) * 15 * MM; // 車高：マイナス＝下げる
  const useModel = MODEL_SCENE.has(car.id);
  const D = DETAIL[car.id];
  const B = D ? D(cfg, mats) : buildBody(S, cfg, mats);
  let wheelCenters = null;
  if (useModel) wheelCenters = buildFromModel(car.id, cfg, mats, root, bodyG);
  else { bodyG.add(B.mesh); if (D) B.parts(bodyG); }
  const len = S.len;
  // ライト
  const lightBox = (pts, mat, rear) => {
    const b = bboxOf(pts); const xe = rear ? b.x0 + 15 : b.x1 - 15; const top = B.topAt(xe) - 18;
    const y1 = Math.min(b.y1, top), y0 = Math.min(b.y0, y1 - 40), hw = B.hwAt(xe);
    const lx = Math.min(140, b.x1 - b.x0 + 30), cx = rear ? b.x0 + lx / 2 - 10 : b.x1 - lx / 2 + 10;
    for (const s of [-1, 1]) bodyG.add(box(lx * MM, (y1 - y0) * MM, hw * .42 * MM, mat, cx * MM, (y0 + y1) / 2 * MM, s * hw * .6 * MM));
  };
  const own = D || useModel; // 専用モデル・glbは自前のライト・グリル・ミラーを持つ
  if (!own && S.head) lightBox(S.head, S.popup ? mats.amber : mats.head, false);
  if (!own && S.tail) lightBox(S.tail, mats.tail, true);
  // グリル（前面下部の開口）とナンバープレート
  if (!own) {
    const fx = len - 8, gy = S.rocker + 200, gh = Math.min(220, (B.topAt(len - 60) - S.rocker) * .42);
    const hw = B.hwAt(len - 60);
    bodyG.add(box(.06, gh * MM, hw * 1.05 * MM, mats.grille, (fx - 40) * MM, gy * MM, 0));
    const plate = new THREE.MeshStandardMaterial({ map: plateTex(), roughness: .5 });
    bodyG.add(box(.012, .165, .33, plate, (fx - 2) * MM, (gy + gh * .1) * MM, 0));
    const rhw = B.hwAt(60);
    bodyG.add(box(.012, .165, .33, plate, 4 * MM, (S.rocker + 360) * MM, 0));
    bodyG.add(box(.05, .09, rhw * 1.3 * MM, mats.grille, 18 * MM, (S.rocker + 110) * MM, 0));
  }
  // ミラー
  if (!own && S.mirror) { const [mx, my] = S.mirror; const hw = B.hwAt(mx); for (const s of [-1, 1]) { bodyG.add(box(.15, .095, .05, mats.paint, mx * MM, (S.belt + 75) * MM, s * (hw * .93 + 70) * MM)); bodyG.add(box(.05, .035, .09, mats.trim, (mx + 20) * MM, (S.belt + 30) * MM, s * (hw * .93 + 25) * MM)); } }
  // メッキバンパー
  if (!own && S.chrome) { bodyG.add(box(.05, .07, B.hwAt(len - 40) * 1.7 * MM, mats.chrome, (len - 4) * MM, (S.rocker + 220) * MM, 0)); bodyG.add(box(.05, .07, B.hwAt(40) * 1.7 * MM, mats.chrome, 2 * MM, (S.rocker + 260) * MM, 0)); }
  // オープンカーのフロントガラスとシート
  if (!own && S.open && S.shield) {
    const [a, b] = [S.shield[0], S.shield[1]]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const hw = B.hwAt(a[0]) * .9;
    bodyG.add(box(L * MM, .012, hw * 2 * MM, mats.glass, (a[0] + b[0]) / 2 * MM, (a[1] + b[1]) / 2 * MM, 0, ang));
    bodyG.add(box(L * MM, .03, .03, mats.trim, (a[0] + b[0]) / 2 * MM, (a[1] + b[1]) / 2 * MM, hw * MM, ang)); bodyG.add(box(L * MM, .03, .03, mats.trim, (a[0] + b[0]) / 2 * MM, (a[1] + b[1]) / 2 * MM, -hw * MM, ang));
    for (const sz of [-1, 1]) (S.seats || []).slice(0, 1).forEach(sx => { bodyG.add(box(.12, .52, .46, mats.trim, (sx - 60) * MM, (S.belt + 120) * MM, sz * .3)); bodyG.add(box(.5, .08, .46, mats.trim, (sx + 150) * MM, (S.belt - 20) * MM, sz * .3)); });
  }
  // スクープ
  if (!own && S.scoop) { const b = bboxOf(S.scoop); bodyG.add(box((b.x1 - b.x0) * MM, (b.y1 - b.y0) * MM, .42, cfg.bonnet ? new THREE.MeshStandardMaterial({ map: carbonTex(), roughness: .35, metalness: .3 }) : mats.paint, (b.x0 + b.x1) / 2 * MM, (b.y0 + b.y1) / 2 * MM, 0)); }
  // カーボンボンネット
  if (cfg.bonnet && S.hood) {
    const carbon = new THREE.MeshStandardMaterial({ map: carbonTex(), roughness: .3, metalness: .35, side: THREE.DoubleSide });
    if (useModel) {
      // glb：ボンネットの面そのものをカーボンに塗り替える（浮かない）
      root.updateMatrixWorld(true);
      const meshes = []; bodyG.traverse(o => { if (o.isMesh && o.visible) meshes.push(o); });
      const rc = new THREE.Raycaster();
      const down = x => { rc.set(new THREE.Vector3(x * MM, 3, 0), new THREE.Vector3(0, -1, 0)); const h = rc.intersectObjects(meshes, false)[0]; return h ? (h.point.y - bodyG.position.y) / MM : null; };
      // ボンネットの後端＝フロントガラスの下端（ガラスの一番前）
      // （ヘッドライトのレンズもガラス材質のことがあるので、高さ0.85m以上の頂点だけで判定）
      let gmax = -Infinity; const tv = new THREE.Vector3();
      bodyG.traverse(o => { if (!o.isMesh || !o.userData.glass) return; const P = o.geometry.attributes.position; for (let v = 0; v < P.count; v++) { tv.fromBufferAttribute(P, v).applyMatrix4(o.matrixWorld); if (tv.y - bodyG.position.y > .85 && tv.x > gmax) gmax = tv.x; } });
      const x1 = (isFinite(gmax) ? gmax / MM : len * .62) + 110, x2 = len;
      const hx = [], hy = []; for (let i = 0; i <= 10; i++) { const x = x1 + (x2 - x1) * i / 10, y = down(x); if (y != null) { hx.push(x); hy.push(y); } }
      const hood = x => { let k = 0; while (k < hx.length - 2 && hx[k + 1] < x) k++; const t = (x - hx[k]) / ((hx[k + 1] - hx[k]) || 1); return hy[k] + (hy[k + 1] - hy[k]) * Math.max(0, Math.min(1, t)); };
      const zmax = B.hw0 * .8, inv = new THREE.Matrix4(), va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), n = new THREE.Vector3();
      bodyG.traverse(o => {
        if (!o.isMesh || !o.userData.paint || hx.length < 3) return;
        const geo = o.geometry.clone(); const P = geo.attributes.position, I = geo.index ? geo.index.array : [...Array(P.count).keys()];
        const W = o.matrixWorld, keep = [], carb = [];
        const uv = new Float32Array(P.count * 2);
        for (let v = 0; v < P.count; v++) { va.fromBufferAttribute(P, v).applyMatrix4(W); uv[v * 2] = va.x * 2.2; uv[v * 2 + 1] = va.z * 2.2; }
        for (let t = 0; t < I.length; t += 3) {
          va.fromBufferAttribute(P, I[t]).applyMatrix4(W); vb.fromBufferAttribute(P, I[t + 1]).applyMatrix4(W); vc.fromBufferAttribute(P, I[t + 2]).applyMatrix4(W);
          const cx = (va.x + vb.x + vc.x) / 3 / MM, cy = ((va.y + vb.y + vc.y) / 3 - bodyG.position.y) / MM, cz = (va.z + vb.z + vc.z) / 3 / MM;
          n.subVectors(vb, va).cross(vc.clone().sub(va)).normalize();
          const on = cx > x1 && cx < x2 && Math.abs(cz) < zmax && Math.abs(n.y) > .7 && cy > hood(cx) - 45;
          (on ? carb : keep).push(I[t], I[t + 1], I[t + 2]);
        }
        if (!carb.length) return;
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        geo.setIndex([...keep, ...carb]); geo.clearGroups(); geo.addGroup(0, keep.length, 0); geo.addGroup(keep.length, carb.length, 1);
        o.geometry = geo; o.material = [o.material, carbon]; o.userData.shared = false;
      });
        } else {
      const [x1, y1, x2, y2] = S.hood; const ang = Math.atan2(y2 - y1, x2 - x1), L = Math.hypot(x2 - x1, y2 - y1);
      const hw = B.hwAt((x1 + x2) / 2);
      bodyG.add(box(L * MM * .96, .012, hw * 1.55 * MM, carbon, (x1 + x2) / 2 * MM, ((y1 + y2) / 2 + 4) * MM, 0, ang));
    }
  }
  // エアロ：glbの車は、測った表面に沿わせる
  const newWing = cfg.wing && !FIXED_TAIL[car.id]?.includes(cfg.wing), FD = useModel && FIELD.get(car.id + !!newWing);
  if (FD) {
    mats.carbon = new THREE.MeshPhysicalMaterial({ color: '#1b1c20', roughness: .3, metalness: .3, clearcoat: 1, clearcoatRoughness: .08 });
    if (cfg.lip) bodyG.add(frontLip(FD, cfg.lip, mats));
    if (cfg.skirt) bodyG.add(sideSkirt(FD, cfg.skirt, mats, WIDE[cfg.fender || 0]));
    if (cfg.fender) bodyG.add(fenders(FD, cfg.fender, mats));
    if (newWing) { let c = 0; if (FIXED_TAIL[car.id]?.length === 1) for (let x = .04; x < .5; x += .04) for (let z = 0; z < .7; z += .1) { const y = FD.top(x, z); if (y < 1.15) c = Math.max(c, y); } bodyG.add(rearWing(FD, cfg.wing, mats, (S.wingAt || [200, 900]).map(v => v * MM), c)); }
    if (root.userData.livery) bodyG.traverse(o => { if (o.isMesh && o.material === mats.paint) { o.updateMatrix(); o.matrixWorld.identity(); bakeCarPos(o); } }); // フェンダーなどにもデザインをのせる
  } else {
    if (cfg.lip) bodyG.add(box(.34, (18 + cfg.lip * 12) * MM, B.hw0 * 1.85 * MM, mats.trim, (len - 170 + cfg.lip * 12) * MM, (S.rocker - 5) * MM, 0));
    const wt = cfg.wing || (own ? 0 : S.stock);
    if (wt) bodyG.add(wing(wt, S, B, mats, mats.paint));
  }
  root.add(bodyG);
  // ホイール
  if (wheelCenters && cfg.fender) for (const c of Object.values(wheelCenters)) c.pivot.position.z += Math.sign(c.z) * WIDE[cfg.fender]; // ワイドボディ：ホイールも外へ
  const pivots = wheelCenters ? Object.values(wheelCenters).map(c => c.pivot) : [];
  const wz = x => (B.hwAt(x) * .985 - 95) * MM;
  if (wheelCenters) {
    // glbのホイール位置に、選んだ社外ホイールを置く（純正のときはglbのホイールをそのまま使う）
    if (cfg.wheel && cfg.wheel !== 'stock') for (const c of Object.values(wheelCenters)) { const s = c.z > 0 ? 1 : -1; const w = buildWheel({ ...S, tire: c.r * 2 / MM }, cfg, s, mats); w.position.set(0, 0, -s * .02); c.pivot.add(w); }
  } else for (const wxm of [len - S.fo, len - S.fo - S.wb]) for (const s of [-1, 1]) { const w = buildWheel(S, cfg, s, mats); const pv = new THREE.Group(); pv.rotation.order = 'YXZ'; pv.position.set(wxm * MM, S.tire / 2 * MM, s * wz(wxm)); pv.add(w); root.add(pv); pivots.push(pv); }
  // ネオン
  if (cfg.neon) {
    const t = canvasTex(256, 128, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); r.addColorStop(0, cfg.neon); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(len * MM * 1.15, B.hw0 * 2 * MM * 1.6), new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    p.name = 'neon'; p.renderOrder = 3; p.rotation.x = -Math.PI / 2; p.position.set(len / 2 * MM, .006, 0); root.add(p);
  }
  // 接地影：車体の下はやわらかく、タイヤの真下は濃く
  const sw = len * MM * 1.16, sd = B.hw0 * 2 * MM * 1.4;
  const shade = canvasTex(256, 128, (g, w, h) => {
    const spot = (x, z, rx, rz, a) => { g.save(); g.translate((x - (len * MM - sw) / 2) / sw * w, (z / sd + .5) * h); g.scale(rx / sw * w, rz / sd * h); const r = g.createRadialGradient(0, 0, 0, 0, 0, 1); r.addColorStop(0, `rgba(0,0,0,${a})`); r.addColorStop(.6, `rgba(0,0,0,${a * .6})`); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); };
    for (const k of [.24, .4, .6, .76]) spot(len * MM * k, 0, len * MM * .3, sd * .46, .5);
    for (const p of pivots) spot(p.position.x, p.position.z * .96, .3, .19, .95);
  });
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(sw, sd), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }));
  blob.name = 'blob'; blob.rotation.x = -Math.PI / 2; blob.position.set(len / 2 * MM, .004, 0); blob.renderOrder = 2; root.add(blob);
  root.userData = { livery: root.userData.livery, len: len * MM, width: B.hw0 * 2 * MM, wheels: pivots, tireR: S.tire / 2 * MM };
  return root;
}

// ===== スタジオ風の映り込み環境 =====
// 暗い部屋に、ふちのやわらかい大きな照明を置く。車の長さ方向の帯照明が、ボディの線を光らせる
function studioScene() {
  const sc = new THREE.Scene();
  const geo = new THREE.SphereGeometry(40, 48, 24);
  const cols = [], pos = geo.attributes.position;
  const top = new THREE.Color('#11141b'), hor = new THREE.Color('#4a5362'), bot = new THREE.Color('#0b0c0f'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 40;
    if (y > 0) c.copy(hor).lerp(top, Math.min(1, Math.pow(y, .5))); else c.copy(hor).lerp(bot, Math.min(1, Math.pow(-y, .3)));
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  sc.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  // ふちがぼけた照明（中心が明るく、外へ暗くなる）
  const light = (w, h, x, y, z, k, tint = '#ffffff') => {
    const g = new THREE.PlaneGeometry(w, h, 16, 8), cc = [], P = g.attributes.position, t = new THREE.Color(tint);
    for (let i = 0; i < P.count; i++) { const e = v => Math.min(1, (1 - Math.abs(v)) * 3), a = k * e(P.getX(i) / w * 2) * e(P.getY(i) / h * 2); cc.push(t.r * a, t.g * a, t.b * a); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.set(x, y, z); m.lookAt(0, .5, 0); sc.add(m);
  };
  light(20, 5, 0, 15, 3, 5);                  // 天井
  light(30, 2.6, 0, 6.5, 14, 4.2);            // 手前の帯
  light(30, 2.6, 0, 6.5, -14, 4.2);           // 奥の帯
  light(9, 5, 16, 5, 6, 3, '#eaf2ff');        // 斜め前
  light(9, 4, -16, 5, 5, 2.4, '#fff0e0');     // 斜め後ろ（少し暖かい）
  return sc;
}

// 床：車を映す、つやのある床。下から見上げた画面をいちど描き、ぼかして重ねる（大きい表示だけ）
function makeFloor(size) {
  const rt = new THREE.WebGLRenderTarget(size, Math.round(size / 2.2), { type: THREE.HalfFloatType, samples: 2 });
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { tex: { value: rt.texture }, vp: { value: new THREE.Matrix4() }, center: { value: new THREE.Vector2() } },
    vertexShader: 'uniform mat4 vp; varying vec4 vP; varying vec2 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xz; vP = vp * w; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform sampler2D tex; uniform vec2 center; varying vec4 vP; varying vec2 vW;
      void main(){
        vec2 uv = vP.xy / vP.w * .5 + .5; vec4 c = vec4(0.); float n = 0.;
        for (int x = -2; x <= 2; x++) for (int y = -3; y <= 3; y++) { float k = exp(-float(x * x) * .3 - float(y * y) * .18); c += texture2D(tex, uv + vec2(float(x) * .0016, float(y) * .0036)) * k; n += k; }
        c /= n;
        vec2 d = (vW - center) / vec2(4.2, 2.9); float fade = smoothstep(1., .25, length(d));
        float r = clamp(c.a, 0., 1.);
        vec3 col = mix(vec3(.012, .015, .022), c.rgb / max(r, .001), r * .3);
        gl_FragColor = vec4(col, fade * .8);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(12, 9), mat); mesh.rotation.x = -Math.PI / 2; mesh.position.y = .001; mesh.renderOrder = 1;
  const cam = new THREE.PerspectiveCamera(), dir = new THREE.Vector3(), at = new THREE.Vector3();
  return {
    mesh, dispose() { rt.dispose(); mat.dispose(); mesh.geometry.dispose(); },
    // 床の面で反転したカメラから、車だけを描く
    render(renderer, scene, camera, hide = []) {
      camera.updateMatrixWorld(); camera.getWorldDirection(dir); at.copy(camera.position).add(dir);
      cam.fov = camera.fov; cam.aspect = camera.aspect; cam.near = camera.near; cam.far = camera.far; cam.updateProjectionMatrix();
      cam.position.set(camera.position.x, -camera.position.y, camera.position.z); cam.up.set(0, 1, 0); cam.lookAt(at.x, -at.y, at.z); cam.updateMatrixWorld();
      mat.uniforms.vp.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      mesh.visible = false; hide.forEach(o => { o.visible = false; });
      const was = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = was; mesh.visible = true; hide.forEach(o => { o.visible = true; });
    },
  };
}
const flats = scene => { const h = []; scene.traverse(o => { if (o.isMesh && (o.material?.isShadowMaterial || o.name === 'blob' || o.name === 'neon')) h.push(o); }); return h; };

// ===== 描画エンジン（共有） =====
let ENG = null;
export function webglOK() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}
function setupScene(renderer) {
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(studioScene(), .015).texture;
  const sun = new THREE.DirectionalLight('#ffffff', 1.25);
  sun.position.set(3, 8, 5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: .5, far: 20 }); sun.shadow.radius = 6; sun.shadow.bias = -.0005;
  scene.add(sun, new THREE.HemisphereLight('#c8d8ff', '#20242c', .45));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: .38 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = .002; ground.renderOrder = 2; ground.receiveShadow = true; scene.add(ground);
  return { scene, sun };
}
function engine() {
  if (ENG) return ENG;
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .98;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const { scene, sun } = setupScene(renderer);
  const camera = new THREE.PerspectiveCamera(24, 2.2, .1, 100);
  ENG = { renderer, scene, sun, camera };
  return ENG;
}
// 構図：'34' は斜め前（少し見上げ）、'side' は真横（前が右）
function frame(camera, root, view) {
  const L = root.userData.len, cx = L / 2;
  camera.aspect = 2.2;
  if (view === 'tele-side' || view === 'tele-front' || view === 'tele-rear') {
    // 開発用：写真と重ねるための、ほぼ平行投影の望遠（横幅4.6m＝880px）
    camera.fov = 1.5; camera.far = 200;
    const D = 80, p = { 'tele-side': [cx, .65, D], 'tele-front': [cx + D, .65, 0], 'tele-rear': [cx - D, .65, 0] }[view];
    camera.position.set(...p); camera.lookAt(cx, .65, 0);
  } else if (view === 'side') {
    camera.far = 100; camera.fov = 18; camera.position.set(cx, .62, 7.4); camera.lookAt(cx, .62, 0);
  } else {
    camera.far = 100; camera.fov = 22;
    const az = 0.9, el = 0.09, D = 6.3;
    const r = view === '34r' ? -1 : 1; // '34r'：斜め後ろ、'top'：斜め上
    if (view === 'top') { camera.position.set(cx + 3.6, 3.6, 4.2); camera.lookAt(cx, .5, 0); camera.updateProjectionMatrix(); return; }
    camera.position.set(cx + r * Math.sin(az) * D, .55 + Math.sin(el) * D, Math.cos(az) * D);
    camera.lookAt(cx + r * .2, .6, 0);
  }
  camera.updateProjectionMatrix();
}
export function dispose(obj) {
  if (obj.userData.livery) { obj.userData.livery.side.dispose(); obj.userData.livery.top.dispose(); }
  obj.traverse(o => { if (o.userData.shared) { const m = o.material; if (m && m.userData?.own) m.dispose(); return; } if (o.geometry) o.geometry.dispose(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => { if (x.map && x.map !== CARBON && x.map !== PLATE) x.map.dispose(); x.dispose(); }); });
}

const MEM = new Map();
export function cachedImage(key) { return MEM.get(key) || null; }
export async function renderCarImage(key, carId, cfg, view = '34', w = 880, h = 400, opts = {}) {
  if (MEM.has(key)) return MEM.get(key);
  const fromDb = await idbGet(key);
  if (fromDb) { MEM.set(key, fromDb); return fromDb; }
  await loadModel(carId);
  const E = engine();
  E.renderer.setSize(w, h, false);
  const root = buildCar(carId, cfg);
  E.scene.add(root);
  E.sun.target = root; E.sun.position.set(root.userData.len / 2 + 2.5, 8, 5);
  frame(E.camera, root, view);
  if (view.startsWith('tele')) root.traverse(o => { if (o.name === 'blob') o.visible = false; });
  const big = w >= 800 && !view.startsWith('tele') && opts.floor !== false;
  if (big) { E.floor ||= makeFloor(1024); E.floor.mesh.material.uniforms.center.value.set(root.userData.len / 2, 0); E.floor.mesh.position.x = root.userData.len / 2; E.scene.add(E.floor.mesh); E.floor.render(E.renderer, E.scene, E.camera, flats(E.scene)); }
  E.renderer.render(E.scene, E.camera);
  if (big) E.scene.remove(E.floor.mesh);
  const url = E.renderer.domElement.toDataURL('image/png');
  E.scene.remove(root); dispose(root);
  MEM.set(key, url); idbSet(key, url);
  return url;
}

// ===== ガレージ用：指で回せる表示 =====
export function mountViewer(container, carId, cfg) {
  const canvas = document.createElement('canvas');
  canvas.className = 'car3d-view';
  container.innerHTML = ''; container.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .98;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const { scene, sun } = setupScene(renderer);
  const camera = new THREE.PerspectiveCamera(24, 2.2, .1, 100);
  let root = buildCar(carId, cfg); scene.add(root); sun.target = root;
  const floor = makeFloor(1024); floor.mesh.material.uniforms.center.value.set(root.userData.len / 2, 0); floor.mesh.position.x = root.userData.len / 2; scene.add(floor.mesh);
  frame(camera, root, '34');
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(root.userData.len / 2 + .15, .6, 0);
  controls.enablePan = false; controls.enableDamping = true; controls.minDistance = 6; controls.maxDistance = 14;
  controls.minPolarAngle = .6; controls.maxPolarAngle = 1.48;
  controls.autoRotate = true; controls.autoRotateSpeed = .8;
  canvas.addEventListener('pointerdown', () => { controls.autoRotate = false; });
  let raf = 0, alive = true, goal = null;
  canvas.addEventListener('pointerdown', () => { goal = null; });
  // 見せたい向きへ、なめらかに回す（front・rear・side・top）
  const LOOK = { front: [.9, 1.42], rear: [-.95, 1.36], side: [.12, 1.45], top: [.75, 1.02] }, sph = new THREE.Spherical(), off = new THREE.Vector3();
  const turn = () => {
    if (!goal) return; off.copy(camera.position).sub(controls.target); sph.setFromVector3(off);
    const d = Math.atan2(Math.sin(goal[0] - sph.theta), Math.cos(goal[0] - sph.theta)); sph.theta += d * .12; sph.phi += (goal[1] - sph.phi) * .12; if (Math.abs(d) < .01) goal = null;
    camera.position.copy(controls.target).add(off.setFromSpherical(sph));
  };
  const resize = () => { const w = container.clientWidth || 600, h = Math.round(w / 2.2); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  resize();
  const ro = new ResizeObserver(resize); ro.observe(container);
  const loop = () => { if (!alive) return; turn(); controls.update(); floor.render(renderer, scene, camera, flats(scene)); renderer.render(scene, camera); raf = requestAnimationFrame(loop); };
  loop();
  let lastCfg = cfg;
  const api = {
    look(k) { if (LOOK[k]) { goal = LOOK[k]; controls.autoRotate = false; } },
    update(c) { lastCfg = c; scene.remove(root); dispose(root); root = buildCar(carId, c); scene.add(root); sun.target = root; },
    dispose() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); floor.dispose(); scene.remove(root); dispose(root); renderer.dispose(); renderer.forceContextLoss?.(); },
  };
  if (hasModel(carId) && !MODEL_SCENE.has(carId)) loadModel(carId).then(sc => { if (alive && sc) api.update(lastCfg); });
  return api;
}

// ===== IndexedDB キャッシュ =====
const DB = 'mathdrift-car3d', STORE = 'img';
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    } catch { res(null); }
  });
  return dbp;
}
async function idbGet(k) { const d = await db(); if (!d) return null; return new Promise(res => { try { const q = d.transaction(STORE).objectStore(STORE).get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch { res(null); } }); }
async function idbSet(k, v) { const d = await db(); if (!d) return; try { d.transaction(STORE, 'readwrite').objectStore(STORE).put(v, k); } catch {} }
