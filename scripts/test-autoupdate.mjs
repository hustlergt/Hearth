// Check and notify (src/lib/autoupdate.ts): once a day, once per version, nothing noted when it failed or was not seen.   Run: npm test
import {build} from 'esbuild';
const out = new URL('../node_modules/.cache-autoupdate-test.mjs', import.meta.url).pathname;
await build({entryPoints: [new URL('../src/lib/autoupdate.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error',
	plugins: [{name: 'stub', setup (b) {
		b.onResolve({filter: /^\.\/updates$/}, () => ({path: 'updates', namespace: 'stub'}));
		b.onLoad({filter: /.*/, namespace: 'stub'}, () => ({contents: 'export const checkUpdates = () => Promise.resolve(globalThis.answer);', loader: 'js'}));
	}}]});
const store = {};
globalThis.localStorage = {getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }};
const a = await import(out);
let fail = 0;
const eq = (x, y, m) => { const ok = JSON.stringify(x) === JSON.stringify(y); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(x), '!=', JSON.stringify(y)); } else console.log('ok  ', m); };
const list = (...v) => ({ok: true, entries: v.map((version) => ({version, date: '', summary: [], ipkUrl: '', sha256: '', size: 0}))});
const seen = () => true;
const DAY = 86400000;

eq(a.checkDue(Date.now()), true, 'never read: due');
globalThis.answer = {ok: false};
eq([await a.findNewVersion(seen, '2.2.1'), a.checkDue(Date.now())], ['', true], 'a failed read says nothing and stays due');
globalThis.answer = list('2.2.2', '2.2.1');
eq([await a.findNewVersion(() => false, '2.2.1'), a.checkDue(Date.now())], ['', true], 'not on screen: nothing noted');
eq(await a.findNewVersion(seen, '2.2.1'), '2.2.2', 'a newer version is announced');
eq([a.checkDue(Date.now()), a.checkDue(Date.now() + DAY), a.checkDue(Date.now() - DAY)], [false, true, true], 'due again after a day, or when the clock went back');
eq(await a.findNewVersion(seen, '2.2.1'), '', 'the same version is announced once');
globalThis.answer = list('2.2.3', '2.2.2');
eq(await a.findNewVersion(seen, '2.2.1'), '2.2.3', 'a later version is announced');
globalThis.answer = list('2.2.1');
eq(await a.findNewVersion(seen, '2.2.1'), '', 'up to date: nothing');
store['ember-update-notice'] = 'junk';
eq(a.checkDue(Date.now()), true, 'unreadable note: due');
process.exit(fail ? 1 : 0);
