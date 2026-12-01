// Tests for the tvOS look foundation (P1): the Preset row (src/lib/lookpreset.ts), its backup and validation (storage.ts),
// the app-names mode and its migration, the 16:10 card size (tileshape.ts) and the row's slide (rows.ts).   Run: npm test
import {build} from 'esbuild';

const out = new URL('../node_modules/.cache-lookpreset-test.mjs', import.meta.url).pathname;
await build({
  stdin: {contents: "export * as p from './lib/prefs.ts'; export * as s from './lib/storage.ts'; export * as l from './lib/lookpreset.ts'; export * as t from './lib/tileshape.ts'; export * as r from './lib/rows.ts';", resolveDir: new URL('../src/', import.meta.url).pathname, loader: 'ts'},
  bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error',
  plugins: [{name: 'stub-apps', setup(b) {
    b.onResolve({filter: /\.\/apps$/}, () => ({path: 'apps-stub', namespace: 'stub'}));
    b.onLoad({filter: /.*/, namespace: 'stub'}, () => ({contents: 'export const exec = () => Promise.resolve(""); export const shellQuote = (v) => v;', loader: 'js'}));
  }}]
});
const store = {};
globalThis.localStorage = {getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; }};
const {p, s, l, t, r} = await import(out);
let fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', m); };
const KEY = 'customlauncher-config-v1';

// ---- defaults, validation, migration ----
const fresh = s.loadConfig();
eq([fresh.look, fresh.tileShape, fresh.labelMode, fresh.lookBackup && fresh.lookBackup.values.tileShape, fresh.lookBackup && fresh.lookBackup.values.labelMode], ['tvos', 'card', 'focused', 'rounded', 'all'], 'a new install starts in the tvOS look, with Classic\'s defaults kept underneath');
const c0 = l.applyLookPreset(fresh, 'classic');
eq([c0.look, c0.lookBackup, c0.labelMode, c0.tileShape], ['classic', null, 'all', 'rounded'], 'Preset → Classic on a new install gives the Classic defaults');
store[KEY] = JSON.stringify({defaultsV: 1, look: 'neon', labelMode: 'some'});
eq([s.loadConfig().look, s.loadConfig().labelMode], ['classic', 'all'], 'an unknown preset or names mode falls back');
store[KEY] = JSON.stringify({defaultsV: 1, showLabels: false});
eq(s.loadConfig().labelMode, 'off', 'the old switch: Off reads as names Off');
store[KEY] = JSON.stringify({defaultsV: 1, showLabels: true});
eq(s.loadConfig().labelMode, 'all', 'the old switch: On reads as all names');
store[KEY] = JSON.stringify({defaultsV: 1, showLabels: false, labelMode: 'focused'});
eq(s.loadConfig().labelMode, 'focused', 'a saved names mode wins over the old switch');
store[KEY] = JSON.stringify({defaultsV: 1, tileShape: 'card'});
eq(s.loadConfig().tileShape, 'card', 'the card shape is read back');
store[KEY] = JSON.stringify({defaultsV: 1, look: 'tvos', lookBackup: {values: {tileShape: 'circle', iconScale: 77, rows: 3, nope: 1, labelMode: 'off'}, clock: {top: 20, font: 'papyrus', align: 'center'}}});
eq([s.loadConfig().look, s.loadConfig().lookBackup], ['tvos', {values: {tileShape: 'circle', labelMode: 'off'}, clock: {top: 20, align: 'center'}}], 'a saved backup keeps only known, valid values');
store[KEY] = JSON.stringify({defaultsV: 1, look: 'classic', lookBackup: {values: {tileShape: 'circle'}, clock: {}}});
eq(s.loadConfig().lookBackup, null, 'Classic never carries a backup');
store[KEY] = JSON.stringify({defaultsV: 1, look: 'tvos', lookBackup: {values: {rows: 9}, clock: 'x'}});
eq(s.loadConfig().lookBackup, null, 'a backup with nothing usable is dropped');
eq(s.cleanLookBackup(null), null, 'no backup');

// ---- the Preset row ----
const look = p.optionsFor('look', c0);
eq([look[0].id, look[0].valueText, look[0].stepper], ['look', 'Classic', true], 'Preset is the first row of Look and reads Classic');
const mine = {...c0, tileShape: 'circle', iconStyle: 'mono', minimal: true, iconScale: 120, rows: 1, labelMode: 'off', quietSec: 0, sideMargin: 40, fadeStrength: 10, clock: {...c0.clock, top: 30, left: 50, align: 'center', font: 'oswald', weight: 600, size: 180, color: 'white', dateSize: 80}};
const tv = p.applyPref(mine, 'look', 'ok');
eq([tv.look, tv.tileShape, tv.iconStyle, tv.minimal, tv.iconScale, tv.iconGap, tv.rows, tv.labelMode, tv.labelSize, tv.labelWeight, tv.quietSec, tv.sideMargin, tv.fadeStrength, tv.fadeHeight],
  ['tvos', 'card', 'tinted', false, 100, 100, 2, 'focused', 140, 500, 20, 90, 45, 60], 'tvOS sets the home-row values at once');
eq([tv.clock.top, tv.clock.left, tv.clock.align, tv.clock.font, tv.clock.weight, tv.clock.size, tv.clock.color], [8, 6, 'left', 'inter', 300, 110, 'white'], 'and the widget values (its colour stays)');
eq(tv.clock.dateSize, 115, 'a 115 % date size (a 30 px date at size 110: round(26 x 1.15))');
eq(Math.round(Math.max(26, tv.clock.size * 0.2) * tv.clock.dateSize / 100), 30, 'which is 30 px');
eq(p.optionsFor('look', tv)[0].valueText, 'tvOS', 'the row reads tvOS');
eq([tv.lookBackup.values.tileShape, tv.lookBackup.values.minimal, tv.lookBackup.clock.font, 'color' in tv.lookBackup.clock], ['circle', true, 'oswald', false], 'the replaced values are kept (preset fields only)');
// every preset value is one the rows and loadConfig accept
store[KEY] = JSON.stringify({...tv, defaultsV: 1});
const back = s.loadConfig();
eq([back.look, back.tileShape, back.rows, back.labelMode, back.clock.font, back.clock.weight, back.clock.size, back.clock.top, back.clock.left], ['tvos', 'card', 2, 'focused', 'inter', 300, 110, 8, 6], 'the tvOS values survive a reload unchanged');
eq(back.clock.dateSize, 115, 'including the date size');
eq(back.lookBackup, tv.lookBackup, 'and so does the backup');
eq(tv.lookBackup.clock.dateSize, 80, 'the replaced date size is kept in the backup (loadConfig keeps it too)');
eq(p.applyPref(tv, 'look', 'right'), tv, 'right on tvOS (the last preset) changes nothing');
// each value stays editable
const edited = p.applyPref(p.applyPref(tv, 'tileShape', 'left'), 'sideMargin', 'right');
eq([edited.look, edited.tileShape, edited.sideMargin], ['tvos', 'drop', 100], 'values can be changed one by one while tvOS is on');
// back to Classic
const cl = p.applyPref(tv, 'look', 'left');
eq([cl.look, cl.lookBackup, cl.tileShape, cl.iconStyle, cl.minimal, cl.iconScale, cl.rows, cl.labelMode, cl.quietSec, cl.sideMargin, cl.fadeStrength, cl.clock.font, cl.clock.align, cl.clock.size, cl.clock.dateSize],
  ['classic', null, 'circle', 'mono', true, 120, 1, 'off', 0, 40, 10, 'oswald', 'center', 180, 80], 'Classic puts every earlier value back');
const cl2 = p.applyPref(edited, 'look', 'ok');
eq([cl2.look, cl2.tileShape, cl2.sideMargin, cl2.iconStyle], ['classic', 'drop', 100, 'mono'], 'a value changed under tvOS is kept; the untouched ones go back');
const noBackup = p.applyPref({...tv, lookBackup: null}, 'look', 'ok');
eq([noBackup.look, noBackup.tileShape], ['classic', 'card'], 'without a backup Classic only switches the look off');
eq([p.resetLook(tv).look, p.resetLook(tv).tileShape, p.resetLook(tv).lookBackup.values.tileShape], ['tvos', 'card', 'rounded'], 'Reset look goes back to the default, the tvOS look, with Classic\'s defaults underneath');
eq(l.applyLookPreset(p.resetLook({...tv, controlCenter: 'up'}), 'classic').controlCenter, 'off', 'reset, then Classic: Up does not open the Control Center');
eq(p.resetLook(mine).look, 'tvos', 'reset from Classic also lands in the tvOS look (the default)');
eq(s.withDefaultLook(tv).look, 'classic', 'the one-time reset of saved looks (P41f) also means Classic');
eq(l.applyLookPreset(c0, 'classic'), c0, 'the same preset again changes nothing');

// ---- names mode row texts ----
eq(['all', 'focused', 'off'].map((m) => p.optionsFor('look', {...c0, labelMode: m}, undefined, 'Labels').find((o) => o.id === 'showLabels').valueText), ['All apps', 'Focused app only', 'Off'], 'Show app names reads its three modes');
eq(p.optionsFor('look', {...c0, tileShape: 'card'}, undefined, 'Icons').find((o) => o.id === 'tileShape').valueText, 'Wide card (16:10)', 'the card shape has its name');

// ---- card size and the row's slide ----
eq(t.tileBox('rounded', 100, 100), {width: 144, height: 144, gap: 28, radius: 24}, 'square tiles: as before (144, gap 28)');
eq(t.tileBox('circle', 90, 100), {width: 130, height: 130, gap: 25, radius: 22}, 'other shapes stay square at 90%');
eq(t.tileBox('card', 100, 100), {width: 250, height: 156, gap: 48, radius: 22}, 'card at 100%: 250 x 156, gap 48, radius 22 (16:10)');
eq(t.tileBox('card', 50, 200), {width: 125, height: 78, gap: 48, radius: 11}, 'card scales with icon size and gap');
eq(6 * 250 + 5 * 48, 1920 - 2 * 90, 'six cards fill the row between 90 px margins');
eq(r.trackOffset(6, 5, 250, 48, 1740), 0, 'six cards fit: no slide (the row is centred)');
eq(r.trackOffset(10, 0, 250, 48, 1740), 0, 'ten cards: the first one is at the start');
eq(r.trackOffset(10, 5, 250, 48, 1740), 5 * 298 + 125 - 870, 'a middle card is put in the middle');
eq(r.trackOffset(10, 9, 250, 48, 1740), 10 * 298 - 48 - 1740, 'the last card: clamped at the end');
eq(r.trackOffset(10, 5, 144, 28, 1740), 0, 'ten square tiles fit the same width');

console.log(fail ? `${fail} FAILED` : 'all ok');
if (fail) process.exit(1);
