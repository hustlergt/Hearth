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
eq(p.HOLD_RELAUNCH_MS > p.HOLD_START_MS, true, 'a relaunch fires earlier than a page start, so it holds longer');
console.log(fail ? `${fail} FAILED` : 'all ok');
process.exit(fail ? 1 : 0);
