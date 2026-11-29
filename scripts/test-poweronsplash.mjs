// Tests for src/lib/poweronsplash.ts: which launch params count as a power-on.   Run: npm test
import {build} from 'esbuild';
const out = new URL('../node_modules/.cache-poweronsplash-test.mjs', import.meta.url).pathname;
await build({entryPoints: [new URL('../src/lib/poweronsplash.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error',
  plugins: [{name: 'stub-log', setup (b) { b.onResolve({filter: /\.\/log$/}, () => ({path: 'log', namespace: 'stub'})); b.onLoad({filter: /.*/, namespace: 'stub'}, () => ({contents: 'export const log = () => undefined;', loader: 'js'})); }}]});
const p = await import(out);
let fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', m); };
eq(p.powerOnReason({reason: 'remoteKey'}), 'remoteKey', 'the power key on the remote (bootd Hotkey event, webOS 11)');
eq(p.powerOnReason('{"reason":"micomPower"}'), 'micomPower', 'a JSON string from PalmSystem.launchParams');
eq(p.powerOnReason({reason: 'localKey'}), 'localKey', 'the TV\'s own power button');
eq(p.powerOnReason({}), null, 'Home button / SAM stand-in launches pass empty params: no splash');
eq(p.powerOnReason('{}'), null, 'empty params as a string');
eq(p.powerOnReason({keepAlive: true}), null, 'the Keep ready relaunch');
eq(p.powerOnReason({reason: 'hotkey'}), null, 'another reason is not a power-on');
eq(p.powerOnReason('not json'), null, 'unreadable params');
eq(p.powerOnReason(null), null, 'no params');
eq(p.powerOnReason(undefined), null, 'no params (undefined)');
const cover = (up, at, caller) => `up=${up}\n2026-11-29T17:47:00Z [${at}] user.info sam [] SAM NL_APP_LAUNCH_BEGIN {"app_id":"tld.my.customlauncher","caller_id":"${caller}","mode":"normal"}`;
eq(p.coverLaunchedRecently(cover('29.80', '24.532287169', 'com.webos.app.cpcover')), true, 'full start: the cover opened Ember 5 s ago (the TV log of 2026-11-29)');
eq(p.coverLaunchedRecently(cover('703.10', '701.950000000', 'com.webos.app.cpcover')), true, 'wake from Quick Start+: a relaunch by the cover just now');
eq(p.coverLaunchedRecently(cover('900.00', '701.950000000', 'com.webos.app.cpcover')), false, 'the cover opened Ember long ago: a later Home press is not a power-on');
eq(p.coverLaunchedRecently(cover('40.00', '38.000000000', 'com.webos.app.home')), false, 'opened by the LG Home stand-in (Home button): no splash');
eq(p.coverLaunchedRecently('up=40.00\n'), false, 'no launch in the log');
eq(p.coverLaunchedRecently(''), false, 'no answer');
eq(p.COVER_CHECK_COMMAND.indexOf('grep -a -v \'"caller_id":"tld.my.customlauncher"\'') !== -1, true, 'Ember\'s own relaunches (Keep ready) are left out of the check');
console.log(fail ? `${fail} FAILED` : 'all ok');
process.exit(fail ? 1 : 0);
