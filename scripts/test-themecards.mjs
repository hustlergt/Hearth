// Tests for the pure parts of src/lib/themecards.ts (P8c: theme card pictures).   Run: npm test
import {build} from 'esbuild';
const out = new URL('../node_modules/.cache-themecards-test.mjs', import.meta.url).pathname;
await build({entryPoints: [new URL('../src/lib/themecards.ts', import.meta.url).pathname], define: {'import.meta.glob': '__glob'}, banner: {js: 'const __glob = () => ({});'}, bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error'});
// a small localStorage so keep/restore/clear can run
const mem = {}; let quota = Infinity;
globalThis.localStorage = {
	getItem: (k) => (k in mem ? mem[k] : null),
	setItem: (k, v) => { const used = Object.keys(mem).filter((x) => x !== k).reduce((n, x) => n + mem[x].length, 0); if (used + v.length > quota) throw new Error('full'); mem[k] = String(v); },
	removeItem: (k) => { delete mem[k]; }
};
globalThis.window = globalThis;
const m = await import(out + '?' + Date.now());
let bad = 0;
const eq = (a, b, name) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ` (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`)); if (!ok) bad++; };

const theme = {name: 'T', cards: [{app: 'a', file: 'c/a.jpg'}, {app: 'b', file: 'c/b.png'}, {app: 'c', file: 'c/c.jpg'}]};
eq(m.wantedCards(theme, []).length, 3, 'wanted: empty list = all cards');
eq(m.wantedCards(theme, ['b', 'z']).map((c) => c.app), ['b'], 'wanted: only apps on this TV');
eq(m.wantedCards({name: 'T'}, ['a']), [], 'wanted: a theme without cards');

eq(m.cardFormat('x.png', 50000), 'png', 'format: a small png stays png');
eq(m.cardFormat('x.PNG', m.MAX_PNG_CHARS + 1), 'jpeg', 'format: a big png becomes jpeg');
eq(m.cardFormat('x.jpg', null), 'jpeg', 'format: jpg stays jpeg');
eq(m.cardFormat('x.jpg', 10), 'jpeg', 'format: a jpg file is never written as png');

const good = 'data:image/jpeg;base64,AAAA';
eq(m.parseCards(null), {}, 'parse: nothing');
eq(m.parseCards('{bad'), {}, 'parse: broken json');
eq(m.parseCards('[1]'), {}, 'parse: a list is not a map');
eq(m.parseCards(JSON.stringify({a: good, b: 'http://x/y.png', c: 5})), {a: good}, 'parse: only data pictures are taken');

// keep / clear / quota
eq(m.keepThemeCards({a: good}), true, 'keep: stored');
eq(m.parseCards(mem[m.THEME_CARDS_KEY]), {a: good}, 'keep: entry has the map');
mem['hearth-mono-v3'] = 'x'.repeat(100); mem['hearth-cardart-v1'] = 'y'.repeat(100); mem['hearth-theme-icons-v1'] = 'i'.repeat(100);
quota = 330;
eq(m.keepThemeCards({a: good, b: good}), true, 'keep: frees the mono copy to make room');
eq([mem['hearth-mono-v3'] === undefined, mem['hearth-theme-icons-v1'] !== undefined], [true, true], 'keep: the theme icons are never given up');
quota = 10;
eq(m.keepThemeCards({a: good, b: good}), false, 'keep: reports a storage that is full');
eq(mem[m.THEME_CARDS_KEY], undefined, 'keep: nothing half-written is left');
quota = Infinity;
m.keepThemeCards({a: good});
m.clearThemeCards();
eq(mem[m.THEME_CARDS_KEY], undefined, 'clear: the entry is removed');
eq(m.keepThemeCards(null), true, 'keep null: fine');

// restore needs an active theme
m.keepThemeCards({a: good});
m.restoreThemeCards();
eq(Object.keys(mem).indexOf('hearth-theme-active-v1'), -1, 'restore: no active theme, nothing read');
mem['hearth-theme-active-v1'] = '{}';
m.restoreThemeCards();
eq(mem[m.THEME_CARDS_KEY] !== undefined, true, 'restore: with a theme the kept copy is read');

if (bad) { console.log(bad + ' failed'); process.exit(1); }
