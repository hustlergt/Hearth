// Tests for src/lib/migrate.ts: the hearth-* localStorage keys move to ember-* once, nothing else is touched.   Run: npm test
import {build} from 'esbuild';
const out = new URL('../node_modules/.cache-migrate.mjs', import.meta.url).pathname;
let fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', m); };
function fake (quota = Infinity) {
	const m = new Map();
	const used = () => { let n = 0; m.forEach((v, k) => { n += k.length + v.length; }); return n; };
	return {
		getItem: (k) => (m.has(k) ? m.get(k) : null),
		setItem (k, v) { const old = m.has(k) ? k.length + m.get(k).length : 0; if (used() - old + k.length + String(v).length > quota) throw new Error('QuotaExceededError'); m.set(k, String(v)); },
		removeItem: (k) => { m.delete(k); },
		key: (i) => Array.from(m.keys())[i] ?? null,
		get length () { return m.size; },
		_m: m
	};
}
await build({entryPoints: [new URL('../src/lib/migrate.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error'});
const {migrateStorage} = await import(out);
{ // old keys move, values are kept, dynamic keys too, other keys stay
	const s = fake();
	s.setItem('hearth-theme-v1', '{"a":1}'); s.setItem('hearth-theme-saved-my-theme', 'zipdata'); s.setItem('hearth-own-cards-v1', 'pics');
	s.setItem('hearth-prefs-backup-v1', 'backup'); s.setItem('hearth-cardart-v3', 'art'); s.setItem('customlauncher-config-v1', 'cfg'); s.setItem('other', 'x');
	eq(migrateStorage(s), 5, 'five keys moved');
	eq([s.getItem('ember-theme-v1'), s.getItem('ember-theme-saved-my-theme'), s.getItem('ember-own-cards-v1'), s.getItem('ember-prefs-backup-v1'), s.getItem('ember-cardart-v3')], ['{"a":1}', 'zipdata', 'pics', 'backup', 'art'], 'values copied');
	eq(Array.from(s._m.keys()).filter((k) => k.indexOf('hearth-') === 0), [], 'no old key is left');
	eq([s.getItem('customlauncher-config-v1'), s.getItem('other')], ['cfg', 'x'], 'the config key and other keys are untouched');
	eq(migrateStorage(s), 0, 'a second run moves nothing');
}
{ // a new key that exists wins; the old one is dropped
	const s = fake(); s.setItem('hearth-firstscreen-v1', 'old'); s.setItem('ember-firstscreen-v1', 'new');
	migrateStorage(s); eq([s.getItem('ember-firstscreen-v1'), s.getItem('hearth-firstscreen-v1')], ['new', null], 'existing new key kept');
}
{ // the bundled language copy is kept but counts as stale (version cleared), so the new build copies the texts again
	const s = fake(); s.setItem('hearth-langbundled-v1', JSON.stringify({code: 'de', v: '2.1.5', strings: {a: 'b'}}));
	migrateStorage(s); eq(JSON.parse(s.getItem('ember-langbundled-v1')), {code: 'de', v: '', strings: {a: 'b'}}, 'language copy marked stale');
}
{ // no room: the old key stays (tried again next start), the others still move
	const s = fake(70); s.setItem('hearth-big', 'x'.repeat(40)); s.setItem('hearth-a', '1');
	const n = migrateStorage(s);
	eq(s.getItem('hearth-big'), 'x'.repeat(40), 'full storage: old key kept'); eq([n, s.getItem('ember-a'), s.getItem('ember-big')], [1, '1', null], 'full storage: small key moved');
}
{ // storage that throws on access
	const bad = {get length () { throw new Error('no'); }, key () { throw new Error('no'); }, getItem () { throw new Error('no'); }, setItem () { throw new Error('no'); }, removeItem () { throw new Error('no'); }};
	eq(migrateStorage(bad), 0, 'unusable storage: no throw');
}
console.log(fail ? fail + ' FAILED' : 'all ok'); process.exit(fail ? 1 : 0);
