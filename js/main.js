import { route, start } from './router.js';
import { state } from './state.js';
import { toast } from './util.js';
import { titleScreen, homeScreen } from './screens/home.js';
import { mapScreen, chapterScreen } from './screens/map.js';
import { stepScreen, battleScreen } from './screens/step.js';
import { pitScreen, pitSingle, notesScreen, maintScreen } from './screens/pit.js';
import { attackScreen } from './screens/attack.js';
import { raceScreen } from './screens/race.js';
import { garageScreen, dealerScreen } from './screens/garage.js';
import { showTerm, sayItems } from './easy.js';
import { speak, stopSpeech } from './speech.js';
import { CARS } from '../data/cars.js';
import { recordsScreen, settingsScreen, applySettings } from './screens/misc.js';
// あとから追加された車：もう勝っているライバルの車は、ガレージに入れておく
for (const c of CARS) if (state.battles[c.unlock]?.cleared && !state.garage.ownedCars.includes(c.id)) state.garage.ownedCars.push(c.id);

applySettings();

route('/', (app) => state.profile.started ? homeScreen(app) : titleScreen(app));
route('/title', titleScreen);
route('/home', homeScreen);
route('/map', mapScreen);
route('/chapter/:id', chapterScreen);
route('/step/:id', stepScreen);
route('/battle/:id', battleScreen);
route('/pit', pitScreen);
route('/pit/p/:pid', pitSingle);
route('/maint', maintScreen);
route('/attack', attackScreen);
route('/race', raceScreen);
route('/notes', notesScreen);
route('/garage', garageScreen);
route('/dealer', dealerScreen);
route('/records', recordsScreen);
route('/settings', settingsScreen);

start();

// やさしいモード：用語の説明と、ブリーフィングの読み上げ
document.addEventListener('click', e => {
  const g = e.target.closest('[data-gl]'); if (g) { showTerm(g.dataset.gl); return; }
  const b = e.target.closest('[data-saybrief]'); if (b) speak(sayItems(b.closest('[data-saybox]')), b);
});
window.addEventListener('hashchange', stopSpeech);

window.addEventListener('save-error', () => toast('⚠ 保存容量がいっぱいです。設定からバックアップを取り、不要なメモを消してください'));

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
