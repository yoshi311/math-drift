// ガレージ（カスタム）とカーディーラー
import { state, save } from '../state.js';
import { esc, confirmBox, toast, sfx, fmtNum } from '../util.js';
import { topbar } from '../ui.js';
import { carSVG, getConfig, mountCarViewer } from '../components/car-render.js';
import { FIXED_TAIL, FULL_KIT } from '../components/aero-info.js';
import { CARS, carById } from '../../data/cars.js';
import { COLORS, PARTS, PART_LABELS, INK, carStats, battlePerks, partById } from '../../data/parts.js';
import { perf, lapEstimate } from '../race/physics.js';
import { fmtTime } from '../race/hud.js';
import { spendGP, checkAchievements } from '../gamify.js';
import { chapters } from '../../data/curriculum/index.js';

const GROUPS = [
  { id: 'look', name: '🎨 見た目', tabs: ['color', 'tone', 'livery', 'num', 'wheel', 'wcolor', 'tint', 'neon'] },
  { id: 'perf', name: '🔧 性能', tabs: ['engine', 'tire', 'susp', 'inch', 'lip', 'skirt', 'wing', 'fender', 'bonnet'] },
  { id: 'setup', name: '🏁 レース設定', tabs: ['setup'] },
];
const HELP = {
  engine: 'パワーが上がって、まっすぐな道が速くなる。見た目は変わらない。', tire: 'コーナーですべりにくくなる。見た目は変わらない。', susp: '車高を下げると、コーナーで安定する。', inch: 'ホイールの大きさ。大きいと、少しすべりにくくなる。',
  lip: '車の前を、空気の力で地面におさえる。', skirt: '車の横の、空気の流れをよくする。', wing: '車の後ろを、空気の力で地面におさえる。', fender: 'タイヤを外に広げて、ふんばる力を上げる。', bonnet: '軽いカーボンで、前が軽くなる。',
};
// タブを開いたとき、車のどこを見せるか
const LOOK = { livery: 'side', num: 'side', wheel: 'side', wcolor: 'side', inch: 'side', susp: 'side', lip: 'front', skirt: 'side', wing: 'rear', fender: 'front', bonnet: 'top', tint: 'side' };
let tab = 'color';
const groupOf = t => GROUPS.find(g => g.tabs.includes(t));

function owned(id) {
  const p = partById(id);
  return state.garage.ownedParts.includes(id) || (p && (p.free || p.price === 0));
}
// 1周の予想タイム（上手に走ったとき）
const guess = (car, cfg) => lapEstimate(perf({ ...car, ...carStats(car, cfg) }), .97);
const diffHTML = d => Math.abs(d) < .005 ? '<span class="muted">±0.00秒</span>' : `<span class="${d < 0 ? 'up' : 'down'}">${d < 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(2)}秒 ${d < 0 ? '速い' : 'おそい'}</span>`;

export function garageScreen(app) {
  let viewer = null, seq = 0, shown = '', trial = {}; // trial：試着中のパーツ { 種類: { pid, set } }
  const id = () => state.garage.current, car = () => carById(id());
  const base = () => getConfig(state, id());
  const now = () => Object.assign(base(), ...Object.values(trial).map(t => t.set));

  // 画面全体（車を変えたとき）
  function render() {
    if (viewer) { viewer.dispose(); viewer = null; }
    trial = {}; shown = ''; const c = car(), strip = app.querySelector('.car-strip')?.scrollLeft || 0;
    app.innerHTML = `${topbar('🚗 ガレージ', { right: '<a class="btn btn-sm btn-yellow" href="#/dealer">カーディーラー</a>' })}
    <div class="page garage">
      <section class="garage-view panel neon">
        <div class="gv-car">${carSVG(c.id, base(), { flat: true })}</div>
        <div class="gv-info">
          <div><span class="chip c">${c.maker}</span> <span class="chip">${c.tag}</span> <span class="chip">${c.drive}</span></div>
          <h2>${esc(c.name)}</h2>
          <div class="muted small">${c.year}年　${c.ps}ps　${c.kg}kg　— ${esc(c.desc)}</div>
          <div class="gv-stat"></div>
        </div>
        <div class="gv-trial hidden"></div>
      </section>
      <section class="car-strip">${state.garage.ownedCars.map(k => `<button class="cs-item ${k === c.id ? 'on' : ''}" data-car="${k}">${carSVG(k, getConfig(state, k), { small: true })}<small>${esc(carById(k).name.replace(/ (ロケットバニー|ワイドボディ|HF インテグラーレ)$/, '').split(' ').slice(-1)[0])}</small></button>`).join('')}
        <a class="cs-item cs-add" href="#/dealer"><span>＋</span><small>車を増やす</small></a></section>
      <section class="panel gv-parts">
        <div class="gv-groups"></div><div class="tabs"></div><div class="part-area"></div>
      </section>
    </div>`;
    app.querySelector('.car-strip').scrollLeft = strip;
    paint();
    const my = ++seq, el = app.querySelector('.gv-car'), cfg = now();
    mountCarViewer(el, c.id, cfg).then(v => { if (!v) return; if (my !== seq || !el.isConnected) { v.dispose(); return; } viewer = v; el.classList.add('is3d'); show(); if (LOOK[tab]) v.look(LOOK[tab]); });
  }
  // 車の表示だけを今の設定に合わせる
  function show() {
    const { engine, tire, gear, df, susp, ...vis } = now(), k = JSON.stringify(vis); if (k === shown && viewer) return;
    if (viewer) { shown = k; viewer.update(now()); } else { const e = app.querySelector('.gv-car'); if (e && !e.classList.contains('is3d')) e.innerHTML = carSVG(id(), now(), { flat: true }); }
  }
  // 車のほかの部分（スクロールの位置は変えない）
  function paint() {
    const cfg = now(), old = base(), c = car(), st = carStats(c, cfg), so = carStats(c, old), t = guess(c, cfg), d = t - guess(c, old), any = Object.keys(trial).length;
    app.querySelector('.gv-stat').innerHTML = `<div class="gv-time"><small>1周の予想タイム</small><b class="en">${fmtTime(t)}</b>${any ? diffHTML(d) : `<small class="muted">きみのベスト ${fmtTime(state.race.best[c.id])}</small>`}</div>
      <div class="statbars">${[['POWER', 'power', 'var(--red)'], ['GRIP', 'grip', 'var(--cyan)'], ['AERO', 'aero', 'var(--yellow)']].map(([l, k, v]) => `<div class="sb"><span class="en">${l}</span><div class="sbar"><div style="width:${st[k]}%;background:${v}"></div></div><b class="en">${st[k]}${st[k] !== so[k] ? `<em>${st[k] > so[k] ? '+' : ''}${st[k] - so[k]}</em>` : ''}</b></div>`).join('')}</div>
      <div class="perks small">${perksHTML(st)}</div>`;
    const tr = app.querySelector('.gv-trial'), list = Object.values(trial).map(x => partById(x.pid)), sum = list.reduce((a, p) => a + p.price, 0);
    tr.classList.toggle('hidden', !any); tr.parentNode.classList.toggle('trying', !!any);
    tr.innerHTML = any ? `<span class="chip y">試着中</span><div class="grow"><b>${list.map(p => esc(p.name)).join('、')}</b><small class="muted">　合計 <b class="hl en">${fmtNum(sum)}</b> GP</small></div>
      <button class="btn btn-sm" data-act="trialoff">外す</button><button class="btn btn-yellow" data-act="buytrial">${sum > state.gp ? `あと ${fmtNum(sum - state.gp)} GP` : '買ってつける'}</button>` : '';
    const g = groupOf(tab), tabs = app.querySelector('.tabs'), x = tabs.scrollLeft, same = tabs.dataset.g === g.id;
    app.querySelector('.gv-groups').innerHTML = GROUPS.map(q => `<button class="gv-group ${q === g ? 'on' : ''}" data-group="${q.id}">${q.name}</button>`).join('');
    tabs.innerHTML = g.tabs.length > 1 ? g.tabs.map(k => `<button class="tab ${k === tab ? 'on' : ''}" data-tab="${k}">${PART_LABELS[k]}${trial[k] ? ' <i class="tr-dot"></i>' : ''}</button>`).join('') : '';
    tabs.dataset.g = g.id; tabs.scrollLeft = same ? x : 0;
    app.querySelector('.part-area').innerHTML = partArea(cfg);
    const on = tabs.querySelector('.on'); if (on) { const l = on.offsetLeft - tabs.offsetLeft, r = l + on.offsetWidth; if (l < tabs.scrollLeft) tabs.scrollLeft = l - 12; else if (r > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = r - tabs.clientWidth + 12; }
  }
  const refresh = () => { paint(); show(); };

  // ===== パーツの一覧 =====
  function partArea(cfg) {
    if (tab === 'setup') return setupArea(cfg);
    if (tab === 'color') return swatches('color', cfg);
    if (tab === 'tone') return optGrid('tone', cfg.tone) + (cfg.tone ? `<h4>下半分の色</h4>${swatches('color2', cfg)}` : '');
    if (tab === 'livery') return optGrid('livery', cfg.livery) + (cfg.livery !== 'none' ? `<div class="ink-rows">${ink('lc1', '色1', cfg)}${ink('lc2', '色2', cfg)}</div>` : '');
    if (tab === 'num') return optGrid('num', cfg.num) + (cfg.num ? `<div class="num-set"><div class="row"><span>番号</span>${[-10, -1].map(n => `<button class="btn btn-sm" data-num="${n}">${n === -1 ? '−1' : '−10'}</button>`).join('')}<b class="en num-v">${cfg.number}</b>${[1, 10].map(n => `<button class="btn btn-sm" data-num="${n}">＋${n}</button>`).join('')}</div>
      <div class="row"><span>形</span>${seg('numS', cfg.numS, [['circle', '丸'], ['square', '四角'], ['text', '数字だけ']])}</div><div class="row"><span>場所</span>${seg('numPos', cfg.numPos, [['door', 'ドア'], ['hood', 'ボンネット'], ['both', '両方']])}</div>${ink('numC', '色', cfg)}</div>` : '');
    const help = HELP[tab] ? `<p class="muted small gv-help">${HELP[tab]}</p>` : '';
    if (tab === 'susp') {
      const [mn, mx] = (PARTS.susp.find(p => p.id === cfg.susp) || PARTS.susp[0]).v;
      return help + optGrid('susp', cfg.susp || 'susp-stock', 'id') + `<div class="height-ctl"><div class="muted">車高　<b class="en hc">${cfg.height > 0 ? '+' : ''}${cfg.height}</b>　（${mn}〜${mx}）</div>
        <input type="range" min="${mn}" max="${mx}" step="1" value="${cfg.height}" data-range="height" ${mn === mx ? 'disabled' : ''}></div>`;
    }
    const fixed = tab === 'wing' && FIXED_TAIL[id()]?.length ? '<p class="small hl">この車は、純正のウイングを外せない。つけても見た目が変わらないウイングがある（性能は上がる）。</p>' : '';
    const full = FULL_KIT.has(id()) && ['lip', 'skirt', 'fender'].includes(tab) ? '<p class="small hl">この車は、フルカスタムのエアロが最初から付いている。つけても見た目は変わらない（性能は上がる）。</p>' : '';
    return help + fixed + full + optGrid(tab, cfg[tab] ?? 0);
  }
  const seg = (k, v, l) => l.map(([a, n]) => `<button class="btn btn-sm ${v === a ? 'btn-primary' : ''}" data-set="${k}" data-v="${a}">${n}</button>`).join('');
  const ink = (k, n, cfg) => `<div class="ink-row"><span>${n}</span>${INK.map(h => `<button class="ink ${(cfg[k] || '') === h ? 'on' : ''}" style="--c:${h}" data-set="${k}" data-v="${h}" aria-label="${h}"></button>`).join('')}</div>`;

  function swatches(key, cfg) {
    const free = owned('color-custom');
    return `<div class="swatches">${COLORS.filter(c => c.hex).map(c => {
      const own = owned(c.id), on = cfg[key] === c.hex;
      return `<button class="swatch ${on ? 'on' : ''} ${own ? '' : 'locked'}" ${own ? `data-set="${key}" data-v="${c.hex}"` : `data-try="${c.id}" data-key="${key}"`}><span class="sw" style="background:${c.hex}"></span><small>${esc(c.name)}</small>${own ? '' : `<em>${fmtNum(c.price)}GP</em>`}</button>`;
    }).join('')}</div>
    <div class="row wrap" style="margin-top:12px">${free ? `<label class="btn">🎨 自由に調色 <input type="color" data-color="${key}" value="${cfg[key]}"></label>` : `<button class="btn btn-yellow" data-buy="color-custom">🎨 カスタムカラーを解放（${fmtNum(partById('color-custom').price)}GP）</button>`}</div>`;
  }

  function optGrid(cat, cur, by = 'v') {
    const c = car(), cfg = now(), t0 = groupOf(tab).id === 'perf' ? guess(c, cfg) : null;
    return `<div class="opt-grid">${PARTS[cat].map(p => {
      const own = owned(p.id), on = by === 'id' ? cur === p.id : cur === p.v, tr = trial[cat]?.pid === p.id;
      if (p.drop && !own) return `<button class="opt locked drop-only" disabled><b>★ ？？？</b><small>部品箱だけで手に入る（${p.drop}）</small></button>`;
      let tm = ''; if (t0 != null && !on) { const d = guess(c, { ...cfg, ...setOf(cat, p, cfg) }) - t0; if (Math.abs(d) >= .005) tm = `<small class="opt-t">${diffHTML(d)}</small>`; }
      return `<button class="opt ${on ? 'on' : ''} ${own ? '' : 'locked'} ${p.drop ? 'drop-only' : ''}" ${own ? `data-equip="${cat}"` : `data-try="${p.id}"`} data-id="${p.id}"><b>${p.drop ? '★ ' : ''}${esc(p.name)}</b><small>${tr ? '試着中' : on ? '装着中' : own ? '持っている' : `${fmtNum(p.price)} GP`}</small>${tm}</button>`;
    }).join('')}</div>`;
  }

  // ===== レース設定 =====
  function setupArea(cfg) {
    const aero = !!(cfg.lip || cfg.wing);
    const row = (k, name, l, r, note, off) => `<div class="su-row ${off ? 'off' : ''}"><div class="su-h"><b>${name}</b><span class="muted small">${note}</span></div>
      <div class="su-c"><span>${l}</span><button class="btn" data-su="${k}" data-d="-1" ${off || cfg[k] <= -3 ? 'disabled' : ''}>◀</button><div class="su-dots">${[-3, -2, -1, 0, 1, 2, 3].map(v => `<i class="${v === cfg[k] ? 'on' : ''} ${v === 0 ? 'mid' : ''}"></i>`).join('')}</div><button class="btn" data-su="${k}" data-d="1" ${off || cfg[k] >= 3 ? 'disabled' : ''}>▶</button><span>${r}</span></div></div>`;
    const t = guess(car(), cfg), t0 = guess(car(), { ...cfg, gear: 0, df: 0 });
    return `<p class="muted small gv-help">オーバルレースの車の調整。お金はかからない。車によって、速くなる設定がちがう。予想タイムを見ながら、いちばん速いところをさがそう。</p>
      ${row('gear', 'ギア', '加速', '最高速', '加速：コーナーの出口で速い。最高速：まっすぐな道で速い。')}
      ${row('df', 'ダウンフォース', 'へらす', 'ふやす', aero ? 'へらす：空気の抵抗が小さい。ふやす：コーナーで速い。' : 'フロントエアロか、リアウイングをつけると変えられる。', !aero)}
      <div class="su-res">標準の設定とくらべて　<b>${diffHTML(t - t0)}</b>　<button class="btn btn-sm" data-act="sureset" ${cfg.gear || cfg.df ? '' : 'disabled'}>標準にもどす</button><a class="btn btn-sm btn-red" href="#/race">レースで試す ▶</a></div>`;
  }

  // ===== 操作 =====
  // パーツをつけたときに変わる設定
  function setOf(cat, p, cfg) {
    if (cat === 'susp') return { susp: p.id, height: Math.max(p.v[0], Math.min(p.v[1], p.id === 'susp-stock' ? 0 : cfg.height || (p.id === 'susp-down' ? -2 : -3))) };
    return { [cat]: p.v };
  }
  function store(set) { const k = id(); state.garage.cars[k] = { ...(state.garage.cars[k] || {}), ...set }; save(); }
  function put(cat, set) { delete trial[cat]; store(set); refresh(); }
  function tryOn(pid, key) {
    const p = partById(pid), cat = key || p.cat; if (!p) return;
    sfx.tap(); trial[cat] = { pid, set: key ? { [key]: p.hex } : setOf(cat, p, now()) }; refresh();
  }
  async function buy(pids, after) {
    const list = [...new Set(pids)].map(partById), sum = list.reduce((a, p) => a + p.price, 0);
    if (state.gp < sum) { toast(`GPが足りない！（あと ${fmtNum(sum - state.gp)} GP）　問題を解いてGPを稼ごう`); sfx.ng(); return; }
    const ok = await confirmBox('パーツを買う', `<b>${list.map(p => esc(p.name)).join('、')}</b> を <b class="hl">${fmtNum(sum)} GP</b> で買う？<br><span class="muted small">持っているGP：${fmtNum(state.gp)}　買ったパーツは、どの車にも使えるよ</span>`, '買う');
    if (!ok || !spendGP(sum)) return;
    list.forEach(p => { state.garage.ownedParts.push(p.id); state.stats.customs++; });
    after(); save(); sfx.coin(); toast(`${list.map(p => esc(p.name)).join('、')} を手に入れた！`); checkAchievements(); refresh();
    const gp = app.querySelector('.gp-val, .gp b'); if (gp) gp.textContent = fmtNum(state.gp);
  }

  function onClick(e) {
    const t = e.target, q = s => t.closest(s); let b;
    if ((b = q('[data-car]'))) { state.garage.current = b.dataset.car; save(); sfx.rev(); render(); return; }
    if ((b = q('[data-group]'))) { tab = GROUPS.find(g => g.id === b.dataset.group).tabs[0]; sfx.tap(); paint(); viewer?.look(LOOK[tab] || 'front'); return; }
    if ((b = q('[data-tab]'))) { tab = b.dataset.tab; paint(); viewer?.look(LOOK[tab] || 'front'); return; }
    if ((b = q('[data-try]'))) { tryOn(b.dataset.try, b.dataset.key); return; }
    if ((b = q('[data-buy]'))) { buy([b.dataset.buy], () => {}); return; }
    if ((b = q('[data-equip]'))) { sfx.tap(); const c = b.dataset.equip, p = partById(b.dataset.id); delete trial[c]; put(c, setOf(c, p, now())); return; }
    if ((b = q('[data-su]'))) { sfx.tap(); const k = b.dataset.su; store({ [k]: Math.max(-3, Math.min(3, base()[k] + +b.dataset.d)) }); paint(); return; }
    if ((b = q('[data-set]'))) { sfx.tap(); const k = b.dataset.set; put(k, { [k]: b.dataset.v }); if (k === 'numPos') viewer?.look(b.dataset.v === 'door' ? 'side' : 'top'); return; }
    if ((b = q('[data-num]'))) { sfx.tap(); store({ number: Math.max(0, Math.min(99, (base().number || 0) + +b.dataset.num)) }); refresh(); return; }
    if ((b = q('[data-act]'))) {
      const a = b.dataset.act;
      if (a === 'trialoff') { trial = {}; refresh(); }
      if (a === 'sureset') { store({ gear: 0, df: 0 }); paint(); }
      if (a === 'buytrial') { const tr = Object.values(trial); buy(tr.map(x => x.pid), () => { store(Object.assign({}, ...tr.map(x => x.set))); trial = {}; }); }
    }
  }
  let timer = null;
  function onInput(e) {
    const t = e.target;
    if (t.dataset.range === 'height') {
      const v = +t.value; if (trial.susp) trial.susp.set.height = v; else store({ height: v });
      app.querySelector('.height-ctl .hc').textContent = (v > 0 ? '+' : '') + v; show(); clearTimeout(timer); timer = setTimeout(paint, 400);
    }
    if (t.dataset.color) { delete trial[t.dataset.color]; store({ [t.dataset.color]: t.value }); show(); }
  }
  app.addEventListener('click', onClick);
  app.addEventListener('input', onInput);
  render();
  return () => { clearTimeout(timer); if (viewer) viewer.dispose(); viewer = null; seq++; app.removeEventListener('click', onClick); app.removeEventListener('input', onInput); };
}

export function dealerScreen(app) {
  const render = () => {
    app.innerHTML = `${topbar('🏁 カーディーラー', { back: '#/garage' })}
    <div class="page dealer">
      <p class="muted">GPで車を購入できる。ストーリーのライバルに勝つと、その車が手に入る！</p>
      <div class="dealer-grid">${CARS.map(c => {
        const own = state.garage.ownedCars.includes(c.id);
        let foot;
        if (own) foot = `<button class="btn btn-sm" data-ride="${c.id}">${state.garage.current === c.id ? '乗車中' : 'この車に乗る'}</button>`;
        else if (c.price) {
          // 目標が見えるように：所持GPの進み具合と、あといくつ
          const pct = Math.min(100, Math.floor(state.gp / c.price * 100)), rest = c.price - state.gp;
          foot = `<div class="dc-goal"><div class="dc-bar"><i style="width:${pct}%"></i></div><small>${rest > 0 ? `あと <b class="en">${fmtNum(rest)}</b> GP` : '購入できます！'}</small></div>
            <button class="btn btn-sm btn-yellow" data-buycar="${c.id}">${fmtNum(c.price)} GP で購入</button>`;
        }
        else if (c.unlock && chapters[c.unlock]) foot = `<span class="chip r">🔒 ${chapters[c.unlock].gradeName} STAGE ${chapters[c.unlock].no} のライバルに勝つ</span>`;
        else foot = '';
        return `<div class="dealer-card ${own ? 'own' : ''}">${carSVG(c.id, own ? getConfig(state, c.id) : {})}
          <div class="dc-name"><span class="chip c">${c.maker}</span> <span class="chip">${c.tag}</span><br><b>${esc(c.name)}</b></div>
          <div class="muted small">${c.year}年 / ${c.drive} / ${c.ps}ps / ${c.kg}kg</div>
          ${c.market ? `<div class="dc-market small">中古相場の目安 <b>${esc(c.market)}</b></div>` : ''}
          <div class="small">${esc(c.desc)}</div><div class="dc-foot">${foot}</div></div>`;
      }).join('')}</div>
    </div>`;
  };
  const onClick = async e => {
    const r = e.target.closest('[data-ride]');
    if (r) { state.garage.current = r.dataset.ride; save(); sfx.rev(); render(); return; }
    const b = e.target.closest('[data-buycar]');
    if (b) {
      const c = carById(b.dataset.buycar);
      if (state.gp < c.price) { toast(`GPが足りない！（あと ${fmtNum(c.price - state.gp)} GP）`); sfx.ng(); return; }
      const ok = await confirmBox('車を購入', `<div class="center">${carSVG(c.id, {})}</div><b>${esc(c.name)}</b> を <b class="hl">${fmtNum(c.price)} GP</b> で購入しますか？`, '購入する');
      if (!ok || !spendGP(c.price)) return;
      state.garage.ownedCars.push(c.id); state.garage.current = c.id; save();
      sfx.fanfare(); toast(`${esc(c.name)} がガレージに入った！`);
      checkAchievements(); render();
    }
  };
  app.addEventListener('click', onClick);
  render();
  return () => app.removeEventListener('click', onClick);
}

export function perksHTML(stt) {
  const k = battlePerks(stt);
  return `<b class="en">BATTLE</b>　POWER：ライバルを引き離す　／　GRIP：ミスを<b>${k.saves}</b>回カバー${k.saves < 2 ? `（${k.saves ? 85 : 65}でもう1回）` : ''}　／　AERO：スタート時コンボ<b>${k.startCombo}</b>${k.startCombo < 2 ? `（${k.startCombo ? 55 : 40}で＋1）` : ''}`;
}
