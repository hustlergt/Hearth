// Tests for the Quick Panel install commands (src/lib/panelcmd.ts).   Run: npm test
import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const out = new URL('../node_modules/.cache-panel-test.mjs', import.meta.url).pathname;
await build({entryPoints: [new URL('../src/lib/panelcmd.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error'});
const p = await import(out);
let fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', m); };

const info = JSON.parse(readFileSync(new URL('../overlay/appinfo.json', import.meta.url), 'utf8'));
eq(p.PANEL_VERSION, info.version, 'the version Ember expects is the panel\'s own');
eq(p.PANEL_ID, info.id, 'and so is the app id');
eq(p.panelState(''), 'absent', 'no appinfo: not installed');
eq(p.panelState(JSON.stringify({version: p.PANEL_VERSION})), 'current', 'same version: installed');
eq(p.panelState('{"version":"0.0.1"}'), 'old', 'another version: update');
eq(p.panelState('{broken'), 'old', 'unreadable: reinstall');
for (const [name, command] of [['install', p.INSTALL_PANEL], ['remove', p.REMOVE_PANEL]]) {
	let good = true;
	try { execFileSync('sh', ['-n', '-c', command]); } catch (e) { good = false; }
	eq(good, true, `the ${name} command is valid shell`);
}
process.exit(fail ? 1 : 0);
