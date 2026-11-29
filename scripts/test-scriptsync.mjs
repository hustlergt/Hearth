// Tests for src/lib/scriptsynccmd.ts: the four helper scripts without a version file (keepready, power-on guard, boot guard,
// Home app check) are written again when an installed copy lacks this build's mark, only when installed, never half-written.   Run: npm test
import {build} from 'esbuild';
import {execSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, readFileSync, existsSync, symlinkSync, statSync, mkdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const out = new URL('../node_modules/.cache-scriptsync.mjs', import.meta.url).pathname;
let fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', m); };
await build({entryPoints: [new URL('../src/lib/scriptsynccmd.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error'});
const s = await import(out);
const sh = (cmd) => { try { return execSync(cmd, {shell: '/bin/sh', encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim(); } catch (e) { return 'exit ' + e.status; } };
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

// the four scripts carry the mark in their second line, and the targets are the four
const files = {keepready: 'keepready/keepready.sh', poweron: 'poweron/guard.sh', bootguard: 'bootguard/guard.sh', homeapp: 'homeapp/guard.sh'};
eq(s.SYNC_TARGETS.map((t) => t.name), Object.keys(files), 'the four targets');
for (const name of Object.keys(files)) {
	const text = src(files[name]);
	eq([text.split('\n')[1].indexOf(s.SCRIPT_MARK) > 0, sh(`sh -n '${new URL('../src/' + files[name], import.meta.url).pathname}'`)], [true, ''], name + ': mark in line 2, shell accepts the script');
}
eq(s.SYNC_TARGETS.map((t) => t.link.replace(/.*\//, '')), ['51-launcher-keepready', '45-launcher-poweron', '44-launcher-bootguard', '46-launcher-homeapp'], 'the start-up links are the ones the installers make');

const dir = mkdtempSync(join(tmpdir(), 'ember-sync-'));
const target = (n) => { mkdirSync(join(dir, n), {recursive: true}); return {name: n, path: join(dir, n, 'guard.sh'), link: join(dir, n, 'link')}; };
const OLD = '#!/bin/sh\n# old copy\necho old\n';
const NEW = `#!/bin/sh\n# ${s.SCRIPT_MARK}: new\necho new\n`;
const install = (t, text) => { writeFileSync(t.path, text, {mode: 0o755}); try { rmSync(t.link); } catch (e) { /* none */ } symlinkSync(t.path, t.link); };
const steps = (t, text) => s.syncSteps(t, text).map((x) => x.command);
const run = (t, text) => steps(t, text).map(sh).pop();

{ // stale only when installed and without the mark
	const t = target('a'); install(t, OLD);
	eq(sh(s.staleCommand(t)), 'stale', 'installed, old copy: stale');
	install(t, NEW); eq(sh(s.staleCommand(t)), 'ok', 'copy with the mark: ok');
	install(t, OLD); rmSync(t.link); eq(sh(s.staleCommand(t)), 'ok', 'no start-up link (feature off): never touched');
	const u = target('b'); eq(sh(s.staleCommand(u)), 'ok', 'nothing installed: never installed');
	install(t, OLD); writeFileSync(t.path + '.hearth-new', 'half'); eq(sh(s.staleCommand(t)), 'ok', 'a change of the feature is half done: left alone');
}
{ // the rewrite: new text in place, runnable, link intact, no temp file
	const t = target('c'); install(t, OLD);
	eq(run(t, NEW), 'synced', 'rewrite reports synced');
	eq([readFileSync(t.path, 'utf8'), (statSync(t.path).mode & 0o111) !== 0, existsSync(t.path + '.ember-new'), readFileSync(t.link, 'utf8') === NEW], [NEW, true, false, true], 'new text in place, runnable, no temp file, link still reaches it');
	eq(sh(s.staleCommand(t)), 'ok', 'after the rewrite it is no longer stale');
	eq(sh(`sh '${t.path}'`), 'new', 'and it runs');
}
{ // a broken new text never replaces the working copy
	const t = target('d'); install(t, OLD);
	eq(run(t, `#!/bin/sh\n# ${s.SCRIPT_MARK}\nif true; then\n`), 'failed', 'syntax error: failed');
	eq([readFileSync(t.path, 'utf8'), existsSync(t.path + '.ember-new')], [OLD, false], 'syntax error: the old copy stays, the temp file is removed');
	eq(run(t, '#!/bin/sh\necho no mark\n'), 'failed', 'no mark: failed'); eq(readFileSync(t.path, 'utf8'), OLD, 'no mark: old copy stays');
	eq(run(t, ''), 'failed', 'empty: failed'); eq(readFileSync(t.path, 'utf8'), OLD, 'empty: old copy stays');
}
{ // a long text is written in pieces and arrives whole
	const t = target('e'); install(t, OLD);
	const long = `#!/bin/sh\n# ${s.SCRIPT_MARK}\n` + '# ' + 'x'.repeat(9000) + '\necho long\n';
	eq([steps(t, long).length > 3, run(t, long), readFileSync(t.path, 'utf8') === long], [true, 'synced', true], 'long text: several pieces, whole at the end');
}
{ // every real script passes the whole procedure
	for (const name of Object.keys(files)) {
		const t = target('r-' + name); install(t, OLD);
		eq([run(t, src(files[name])), readFileSync(t.path, 'utf8') === src(files[name])], ['synced', true], name + ': the real script is moved into place');
	}
}
rmSync(dir, {recursive: true, force: true});
console.log(fail ? fail + ' FAILED' : 'all ok'); process.exit(fail ? 1 : 0);
