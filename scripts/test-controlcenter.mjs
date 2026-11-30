// Tests for the Control Center (tvOS look P5): the trigger setting and its validation (storage.ts, the tvOS preset), the 2 x 2
// grid and the input list's movement, the sleep timer's steps and saved state, and the sleep timer job's shell text
// (src/lib/controlcenter.ts). The calls themselves (tvpower.ts) need a TV.   Run: npm test
import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const out = new URL('../node_modules/.cache-controlcenter-test.mjs', import.meta.url).pathname;
await build({
  stdin: {contents: "export * as c from './lib/controlcenter.ts'; export * as s from './lib/storage.ts'; export * as l from './lib/lookpreset.ts'; export * as p from './lib/prefs.ts';", resolveDir: new URL('../src/', import.meta.url).pathname, loader: 'ts'},
  bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error',
  plugins: [{name: 'stub-apps', setup(b) {
    b.onResolve({filter: /\.\/apps$/}, () => ({path: 'apps-stub', namespace: 'stub'}));
    b.onLoad({filter: /.*/, namespace: 'stub'}, () => ({contents: 'export const exec = () => Promise.resolve(""); export const shellQuote = (v) => v;', loader: 'js'}));
  }}]
});
const store = {};
globalThis.localStorage = {getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; }};
const {c, s, l, p} = await import(out);
let fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', m); };
const KEY = 'customlauncher-config-v1';

// ---- sleep timer: the banner names the clock time it ends ----
{
	const end = new Date(2026, 10, 29, 23, 40, 0).getTime();
	eq([c.sleepEndText(end, '24h'), c.sleepEndText(end, '12h')], ['23:40', '11:40 PM'], 'the end time follows the 24 / 12 hour setting');
	eq(c.sleepEndText(new Date(2026, 10, 29, 0, 5).getTime(), '12h'), '12:05 AM', 'and midnight reads 12:05 AM');
}

// ---- the setting ----
eq(s.loadConfig().controlCenter, 'up', 'a new install is in the tvOS look: Up opens the Control Center');
eq(l.applyLookPreset(s.loadConfig(), 'classic').controlCenter, 'off', 'Classic gets no new key behaviour (off)');
store[KEY] = JSON.stringify({defaultsV: 1, controlCenter: 'blue'});
eq(s.loadConfig().controlCenter, 'blue', 'a saved trigger is kept');
store[KEY] = JSON.stringify({defaultsV: 1, controlCenter: 'purple'});
eq(s.loadConfig().controlCenter, 'off', 'an unknown trigger reads as off');
const base = s.loadConfig();
const tv = l.applyLookPreset(base, 'tvos');
eq(tv.controlCenter, 'up', 'the tvOS preset sets Up');
eq(l.applyLookPreset(tv, 'classic').controlCenter, 'off', 'back to Classic: off again');
eq(l.applyLookPreset({...tv, controlCenter: 'red'}, 'classic').controlCenter, 'red', 'a trigger changed under tvOS is kept by Classic');
eq(s.cleanLookBackup({values: {controlCenter: 'green'}, clock: {}}), {values: {controlCenter: 'green'}, clock: {}}, 'the look backup keeps a valid trigger');
eq(s.cleanLookBackup({values: {controlCenter: 'x'}, clock: {}}), null, 'and drops an invalid one');
const row = p.PREFS.filter((r) => r.id === 'controlCenter')[0];
eq([row && row.tab, row && row.group], ['system', 'Remote control'], 'the Settings row sits under System → Remote control');
eq(row.change(base, 'right').controlCenter, 'up', 'the row steps Off → Up');
eq(row.text({...base, controlCenter: 'yellow'}), 'Yellow button', 'and names the choice');

// ---- triggers ----
eq([c.colorOpens('red', 403), c.colorOpens('green', 404), c.colorOpens('yellow', 405), c.colorOpens('blue', 406)], [true, true, true, true], 'colour buttons: 403 to 406');
eq([c.colorOpens('red', 404), c.colorOpens('up', 38), c.colorOpens('off', 403)], [false, false, false], 'other codes, Up and Off never open it here');

// ---- grid ----
eq([c.gridMove(0, 'right'), c.gridMove(0, 'down'), c.gridMove(5, 'left'), c.gridMove(6, 'up')], [1, 3, 4, 3], 'grid: moves inside three columns');
eq([c.gridMove(0, 'left'), c.gridMove(0, 'up'), c.gridMove(2, 'right'), c.gridMove(6, 'down'), c.gridMove(6, 'right')], [0, 0, 2, 6, 6], 'grid: edges stop');
eq([c.gridMove(4, 'down'), c.gridMove(5, 'down')], [6, 6], 'grid: down into the short last row lands on its tile');
eq(c.TILES, ['sleep', 'screenoff', 'inputs', 'picture', 'sound', 'settings', 'power'], 'tile order');
eq([c.listMove(0, 3, 'up'), c.listMove(0, 3, 'down'), c.listMove(2, 3, 'down'), c.listMove(5, 3, 'left'), c.listMove(4, 0, 'down')], [0, 1, 2, 2, 0], 'list: stops at both ends, clamps, empty list');

// ---- sleep steps ----
eq([0, 30, 60, 90, 120].map(c.nextSleepStep), [30, 60, 90, 120, 0], 'sleep: Off → 30 → 60 → 90 → 120 → Off');
eq(c.nextSleepStep(45), 0, 'an unknown step goes to Off');
const now = 1_000_000_000;
eq([c.sleepLeft(null, now), c.sleepLeft({id: 'a', step: 30, end: now + 29.5 * 60000}, now), c.sleepLeft({id: 'a', step: 30, end: now - 1}, now)], [0, 30, 0], 'minutes left round up; over = 0');
eq(c.cleanSleep({id: 'k1-x', step: 60, end: now + 3600000}, now), {id: 'k1-x', step: 60, end: now + 3600000}, 'a saved timer is kept');
eq([c.cleanSleep({id: 'k', step: 0, end: now + 1}, now), c.cleanSleep({id: 'k', step: 45, end: now + 1}, now), c.cleanSleep({id: "k'; rm", step: 30, end: now + 1}, now), c.cleanSleep({id: 'k', step: 30, end: now - 1}, now), c.cleanSleep({id: 'k', step: 30, end: now + 200 * 60000}, now), c.cleanSleep('x', now)],
  [null, null, null, null, null, null], 'a bad, unsafe, over or far-future timer is dropped');

// ---- the job's shell text ----
const cmd = c.sleepStartCommand('abc-1', 1800);
eq([/ember-sleep\.sh 'abc-1' 1800/.test(cmd), /echo 'abc-1' > \/tmp\/ember-sleep\.id/.test(cmd), /nohup/.test(cmd), /echo started$/.test(cmd)], [true, true, true, true], 'start: writes the id, starts the job with nohup, says started');
eq(c.SLEEP_SCRIPT.indexOf('com.webos.service.tvpower/power/powerOff') !== -1 && c.SLEEP_SCRIPT.indexOf('getPowerState') !== -1, true, 'the job reads the power state and calls powerOff');

// The script runs under sh with stand-ins for luna-send, date and sleep: the time passes at once.
const dir = mkdtempSync(join(tmpdir(), 'ember-cc-'));
const run = (state, idInFile) => {
  const id = join(dir, 'id'); const log = join(dir, 'calls');
  writeFileSync(log, '');
  if (idInFile !== null) writeFileSync(id, idInFile + '\n');
  writeFileSync(join(dir, 'luna-send'), `#!/bin/sh\necho "$3 $4" >> '${log}'\ncase "$3" in *getPowerState) echo '${state}';; *powerOff) echo '{"returnValue":true}';; esac\n`, {mode: 0o755});
  writeFileSync(join(dir, 'date'), `#!/bin/sh\nn=$(cat '${dir}/clock' 2>/dev/null || echo 100); echo $n\n`, {mode: 0o755});
  writeFileSync(join(dir, 'sleep'), `#!/bin/sh\nn=$(cat '${dir}/clock' 2>/dev/null || echo 100); echo $((n + $1)) > '${dir}/clock'\n`, {mode: 0o755});
  writeFileSync(join(dir, 'clock'), '100');
  const script = c.SLEEP_SCRIPT.split('/tmp/ember-sleep.id').join(id);
  writeFileSync(join(dir, 'job.sh'), script);
  execFileSync('sh', [join(dir, 'job.sh'), 'T1', '40'], {env: {...process.env, PATH: dir + ':' + process.env.PATH}});
  return {calls: readFileSync(log, 'utf8').trim().split('\n').filter(Boolean), idLeft: existsSync(id)};
};
let r = run('{"state":"Active","returnValue":true}', 'T1');
eq([r.calls.filter((x) => /getPowerState/.test(x)).length, r.calls.some((x) => /powerOff .*remoteKey/.test(x)), r.idLeft], [3, true, false], 'job: checks every 15 s while on, then switches off and removes its id');
r = run('{"state":"Screen Saver","returnValue":true}', 'T1');
eq(r.calls.some((x) => /powerOff/.test(x)), true, 'job: the screen saver counts as on');
r = run('{"state":"Active Standby","returnValue":true}', 'T1');
eq([r.calls.some((x) => /powerOff/.test(x)), r.idLeft], [false, false], 'job: the TV was switched off meanwhile: it ends without a call');
r = run('{"state":"Screen Off","returnValue":true}', 'T1');
eq(r.calls.some((x) => /powerOff/.test(x)), true, 'job: picture off (music) keeps counting and still switches off');
r = run('{"state":"Suspend","returnValue":true}', 'T1');
eq([r.calls.some((x) => /powerOff/.test(x)), r.idLeft], [false, false], 'job: suspend counts as off: it ends without a call');
r = run('{"state":"Active","returnValue":true}', 'OTHER');
eq(r.calls.some((x) => /powerOff/.test(x)), false, 'job: another timer replaced it: it ends');
r = run('{"state":"Active","returnValue":true}', null);
eq(r.calls.some((x) => /powerOff/.test(x)), false, 'job: cancelled (no id file): it ends');

rmSync(dir, {recursive: true, force: true});
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
