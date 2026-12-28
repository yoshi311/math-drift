// デザインとゼッケン：塗装の材質に、横からと上からの絵を重ねる（車体の曲面にそのまま沿う）
import * as THREE from '../vendor/three/three.module.min.js';

const Y0 = .12, YH = 1.2, W = 2048, H = 600, TW = 1024, TH = 420; // 横の絵：高さ 0.12〜1.32m
const isLight = hex => { const n = parseInt(String(hex).slice(1), 16); return (.299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255)) > 140; };
export const inkOn = hex => isLight(hex) ? '#111111' : '#ffffff';

// info = { len, width, belt, sill, door:[前,後]（x・m）, hood:[後ろの端, 前の端]（x・m）, F, R：タイヤの中心 }
export function liveryTextures(cfg, info) {
  const design = cfg.livery && cfg.livery !== 'none' ? cfg.livery : null; if (!design && !cfg.num) return null;
  const A = cfg.lc1 || inkOn(cfg.color), B = cfg.lc2 || '#00d5ee', { len, belt, sill, door, hood, F, R } = info;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H * 2; const top = document.createElement('canvas'); top.width = TW; top.height = TH;
  const X = x => x / len * W, Y = y => H - (y - Y0) / YH * H, dx = (door[0] + door[1]) / 2, dy = (belt + sill) / 2 + .02, m = W / len; // m：1mのピクセル数（たては H/YH）
  const vy = H / YH;
  for (const s of [1, -1]) {
    const g = cv.getContext('2d'); g.save(); g.beginPath(); g.rect(0, s > 0 ? 0 : H, W, H); g.clip(); g.translate(0, s > 0 ? 0 : H);
    const poly = (c, ...p) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))); g.closePath(); g.fill(); };
    // 文字は左右どちらから見ても読めるように、反対側では裏返す
    const text = (t, x, y, h, c, { font = 'italic 900', stroke = null, align = 'center' } = {}) => { g.save(); g.translate(X(x), Y(y)); g.scale(s * m / vy, 1); g.font = `${font} ${h * vy}px Orbitron, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; if (stroke) { g.lineWidth = h * vy * .16; g.lineJoin = 'round'; g.strokeStyle = stroke; g.strokeText(t, 0, 0); } g.fillStyle = c; g.fillText(t, 0, 0); g.restore(); };
    const mid = (belt + sill) / 2;
    if (design === 'line') { poly(A, [0, mid + .03], [len, mid - .06], [len, mid - .1], [0, mid - .04]); poly(B, [0, mid - .065], [len, mid - .12], [len, mid - .137], [0, mid - .09]); }
    if (design === 'slash') { poly(A, [0, 1.4], [len * .36, 1.4], [len * .2, 0], [0, 0]); poly(B, [len * .375, 1.4], [len * .41, 1.4], [len * .25, 0], [len * .215, 0]); poly(A, [len * .425, 1.4], [len * .435, 1.4], [len * .275, 0], [len * .265, 0]); }
    if (design === 'check') { const c = .085; for (let i = 0; i < 26; i++) for (let j = 0; j < 14; j++) { const f = 1 - i / 26; if ((i + j) % 2 && Math.abs(Math.sin(i * 12.9 + j * 78.2) * 43758.5 % 1) < f * 1.5 - .1) poly(i % 5 === 3 ? B : A, [i * c, sill + j * c], [i * c + c, sill + j * c], [i * c + c, sill + j * c + c], [i * c, sill + j * c + c]); } }
    if (design === 'geo') { const T = [[.02, .9, .3, .2, .55, .35], [.12, .25, .42, .78, .5, .28], [.3, .62, .62, .3, .44, .16], [.46, .72, .76, .5, .6, .24], [.66, .4, .95, .32, .8, .16]]; T.forEach((t, i) => poly(i % 2 ? B : A, [t[0] * len, t[1] * 1.05], [t[2] * len, t[3] * 1.05], [t[4] * len, t[5] * 1.05])); poly(A, [0, .6], [len, .36], [len, .345], [0, .57]); }
    if (design === 'fire') {
      const gr = g.createLinearGradient(X(len), 0, X(len * .2), 0); gr.addColorStop(0, A); gr.addColorStop(1, B); g.fillStyle = gr; g.beginPath(); g.moveTo(X(len), Y(1.1)); g.lineTo(X(F.x), Y(1.1));
      const tips = [[.36, .86], [.5, .8], [.24, .7], [.46, .62], [.16, .52], [.42, .44], [.28, .34], [.5, .28]]; let px = F.x - .1, py = .95;
      tips.forEach(([t, y], i) => { const tx = len * t, bx = F.x - .28 - (i % 2) * .12, by = y - .05; g.bezierCurveTo(X(px - .3), Y(py), X(tx + .45), Y(y + .045), X(tx), Y(y)); g.bezierCurveTo(X(tx + .5), Y(y - .015), X(bx - .3), Y(by + .03), X(bx), Y(by)); px = bx; py = by; });
      g.lineTo(X(F.x), Y(.1)); g.lineTo(X(len), Y(.1)); g.closePath(); g.fill();
    }
    if (design === 'stripe') { poly(A, [R.x + R.r + .02, sill + .16], [F.x - F.r - .02, sill + .16], [F.x - F.r - .02, sill + .085], [R.x + R.r + .02, sill + .085]); poly(B, [R.x + R.r + .02, sill + .068], [F.x - F.r - .02, sill + .068], [F.x - F.r - .02, sill + .045], [R.x + R.r + .02, sill + .045]); }
    if (design === 'ghost') { poly(A, [0, mid + .02], [len, mid - .02], [len, mid - .025], [0, mid + .005]); text('GHOST LINE', cfg.num ? R.x + .1 : dx, cfg.num ? belt - .17 : mid + .01, cfg.num ? .09 : .19, A, { stroke: B }); }
    if (design === 'shop') { const y = cfg.num ? sill + .17 : mid + .05, h = cfg.num ? .09 : .17; const x = dx + (cfg.num ? info.logoX : 0); text('TAKAMIYA', x, y, h, A, { font: '900' }); text('FACTORY', x, y - h * .82, h * .42, B, { font: '900' }); }
    if (cfg.num && cfg.numPos !== 'hood') badge(g, X(dx), Y(dy + (design === 'shop' ? .06 : 0)), s * m, vy, cfg, design === 'shop' ? .165 : .23);
    g.restore();
  }
  { // 上（ボンネット・屋根・トランク）。絵の右が車の前、上が z<0
    const g = top.getContext('2d'), TX = x => x / len * TW, Z = z => TH / 2 + z / info.width * TH, bar = (c, a, b) => { g.fillStyle = c; g.fillRect(0, Z(a), TW, Z(b) - Z(a)); };
    if (design === 'stripe') for (const s of [-1, 1]) { const q = (c, a, b) => bar(c, Math.min(s * a, s * b), Math.max(s * a, s * b)); q(A, .05, .23); q(B, .245, .268); }
    if (design === 'slash') { g.fillStyle = A; g.fillRect(0, 0, TX(len * .37), TH); g.fillStyle = B; g.fillRect(TX(len * .385), 0, TX(len * .035), TH); }
    if (design === 'fire') { const gr = g.createLinearGradient(TX(len), 0, TX(hood[0]), 0); gr.addColorStop(0, A); gr.addColorStop(1, B); g.fillStyle = gr; g.beginPath(); g.moveTo(TW, 0); const n = 9; for (let i = 0; i <= n; i++) { const z = i / n * TH, L = hood[0] + (hood[1] - hood[0]) * (i % 2 ? .12 : .5); g.lineTo(TX(hood[1] - .15), z - TH / n / 2); g.quadraticCurveTo(TX(L + .3), z, TX(L), z); g.quadraticCurveTo(TX(L + .3), z + 4, TX(hood[1] - .15), z + TH / n / 2); } g.lineTo(TW, TH); g.closePath(); g.fill(); }
    if (design === 'geo') [[hood[1], -.6, hood[0] + .1, -.1, hood[1] - .1, .2], [hood[1] - .1, .7, hood[0], .35, hood[1] - .3, .05]].forEach((t, i) => { g.fillStyle = i ? B : A; g.beginPath(); g.moveTo(TX(t[0]), Z(t[1])); g.lineTo(TX(t[2]), Z(t[3])); g.lineTo(TX(t[4]), Z(t[5])); g.fill(); });
    if (cfg.num && cfg.numPos !== 'door') { const hx = (hood[0] + hood[1]) / 2 + .05; g.save(); g.translate(TX(hx), Z(0)); g.rotate(-Math.PI / 2); badge(g, 0, 0, TH / info.width, TW / len, cfg, .21); g.restore(); }
  }
  const tex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.premultiplyAlpha = true; return t; };
  return { side: tex(cv), top: tex(top) };
}
// ゼッケン（r：半径 m、sx・sy：1mのピクセル数）
function badge(g, x, y, sx, sy, cfg, r) {
  const c = cfg.numC || '#ffffff', t = String(cfg.number ?? 86), shape = cfg.numS || 'circle';
  g.save(); g.translate(x, y); g.scale(sx * r / 100, sy * r / 100);
  if (shape !== 'text') { g.fillStyle = c; g.beginPath(); if (shape === 'circle') g.arc(0, 0, 97, 0, 7); else g.rect(-108, -84, 216, 168); g.fill(); g.lineWidth = 7; g.strokeStyle = inkOn(c); g.stroke(); }
  g.fillStyle = shape === 'text' ? c : inkOn(c); g.font = `900 ${shape === 'text' ? 170 : t.length > 1 ? 100 : 124}px Orbitron, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (shape === 'text') { g.lineWidth = 16; g.lineJoin = 'round'; g.strokeStyle = inkOn(c); g.strokeText(t, 0, 8); } g.fillText(t, 0, 8); g.restore();
}

// 車の中での位置（x,y,z）と、上を向いている度合いを、頂点に持たせる（1回だけ）
export function bakeCarPos(mesh) {
  const geo = mesh.geometry; if (geo.attributes.carPos) return;
  const P = geo.attributes.position, N = geo.attributes.normal, a = new Float32Array(P.count * 4), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld); a[i * 4] = v.x; a[i * 4 + 1] = v.y; a[i * 4 + 2] = v.z; if (N) { v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); a[i * 4 + 3] = v.y; } }
  geo.setAttribute('carPos', new THREE.BufferAttribute(a, 4));
}
export function applyLivery(mat, tex, info) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { lvSide: { value: tex.side }, lvTop: { value: tex.top }, lvBox: { value: new THREE.Vector4(info.len, info.width, Y0, YH) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 carPos; varying vec4 vCar;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = carPos;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D lvSide, lvTop; uniform vec4 lvBox; varying vec4 vCar;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float v = clamp((vCar.y - lvBox.z) / lvBox.w, .002, .998), u = vCar.x / lvBox.x;
        vec4 a = texture2D(lvSide, vec2(u, v * .5 + (vCar.z > 0. ? .5 : 0.)));
        vec4 b = texture2D(lvTop, vec2(u, .5 - vCar.z / lvBox.y));
        vec4 d = mix(a, b, smoothstep(.62, .72, vCar.w)); diffuseColor.rgb = mix(diffuseColor.rgb, d.rgb / max(d.a, .001) * .72, d.a * step(abs(u - .5), .5)); }`);
  };
  mat.customProgramCacheKey = () => 'livery';
}
