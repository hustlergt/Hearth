// Tests for C1 (src/lib/owncards.ts + saveConfig/loadConfig in storage.ts): own card pictures live in their own store key, not in
// the settings JSON; written only when one changes; an old config that still holds them is migrated; a full store frees them last.   Run: npm test
import {build} from 'esbuild';
const out = (n) => new URL('../node_modules/.cache-owncards-' + n + '.mjs', import.meta.url).pathname;
let fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a).slice(0, 200), '!=', JSON.stringify(b).slice(0, 200)); } else console.log('ok  ', m); };
function fake (quota) {
	const m = new Map(); const sets = {};
	const used = () => { let n = 0; m.forEach((v, k) => { n += k.length + v.length; }); return n; };
	return {
		getItem: (k) => (m.has(k) ? m.get(k) : null),
		setItem (k, v) { const old = m.has(k) ? k.length + m.get(k).length : 0; if (used() - old + k.length + String(v).length > quota) throw new Error('QuotaExceededError'); m.set(k, String(v)); sets[k] = (sets[k] || 0) + 1; },
		removeItem: (k) => { m.delete(k); },
		key: (i) => Array.from(m.keys())[i] ?? null,
		get length () { return m.size; },
		_sets: sets
	};
}
await build({stdin: {contents: "export * as o from './lib/owncards.ts'; export * as s from './lib/storage.ts'; export * as g from './lib/storeguard.ts';", resolveDir: new URL('../src/', import.meta.url).pathname, loader: 'ts'}, bundle: true, format: 'esm', outfile: out('m'), platform: 'node', logLevel: 'error', define: {__LEGACY__: 'false', __WEATHER__: 'true'}});
const {o, s, g} = await import(out('m'));
const pic = (n, len = 2000) => 'data:image/jpeg;base64,' + String.fromCharCode(65 + n).repeat(len);
const CFG = 'customlauncher-config-v1', OWN = 'hearth-own-cards-v1';

// pure parts
{
	const sp = o.splitCards({a: {label: 'A', cardData: pic(0)}, b: {cardData: pic(1)}, c: {icon: 'tv'}}, {h: {cardData: pic(2)}});
	eq(sp.cards, {'app:a': pic(0), 'app:b': pic(1), 'input:h': pic(2)}, 'split: the pictures on their own, apps and inputs apart');
	eq([sp.appEdits, sp.sourceEdits], [{a: {label: 'A'}, c: {icon: 'tv'}}, {}], 'split: edits without pictures; an edit left empty goes');
	const mg = o.mergeCards(sp.appEdits, sp.sourceEdits, sp.cards);
	eq([mg.appEdits.a, mg.appEdits.b, mg.appEdits.c, mg.sourceEdits.h, mg.legacy], [{label: 'A', cardData: pic(0)}, {cardData: pic(1)}, {icon: 'tv'}, {cardData: pic(2)}, false], 'merge: the round trip gives the edits back');
	eq(o.mergeCards({a: {cardData: pic(0)}}, {}, {}).legacy, true, 'merge: a picture still inside an edit is flagged as legacy');
	eq(o.mergeCards({a: {cardData: pic(0)}}, {}, {'app:a': pic(5)}).appEdits.a.cardData, pic(5), 'merge: the store wins over an old embedded picture');
	eq(o.parseCards(JSON.stringify({'app:a': pic(0), 'app:b': 'javascript:x', 'zzz:c': pic(1), 'input:d': pic(2, 100000)})), {'app:a': pic(0)}, 'parse: only valid pictures under app: / input: keys');
	eq(o.parseCards('{broken'), {}, 'parse: unreadable gives none');
}

// save and load
const edits = {a: {label: 'A', cardData: pic(0, 30000)}, b: {cardData: pic(1, 30000)}};
{
	const ls = fake(400000); globalThis.localStorage = ls;
	const cfg = {...s.DEFAULT_CONFIG, appEdits: edits};
	eq(s.saveConfig(cfg), true, 'save: ok');
	const stored = JSON.parse(ls.getItem(CFG));
	eq([stored.appEdits.a, stored.appEdits.b], [{label: 'A'}, undefined], 'the settings JSON holds no pictures');
	eq(ls.getItem(CFG).length < 20000, true, 'and stays small');
	eq(Object.keys(JSON.parse(ls.getItem(OWN))), ['app:a', 'app:b'], 'the pictures are in their own key');
	s.saveConfig({...cfg, rows: 1}); s.saveConfig({...cfg, rows: 2});
	eq(ls._sets[OWN], 1, 'a settings change does not rewrite the pictures');
	s.saveConfig({...cfg, appEdits: {...edits, b: {cardData: pic(3, 30000)}}});
	eq(ls._sets[OWN], 2, 'changing a picture writes them once');
	eq(s.saveConfigVerified(cfg), true, 'saveConfigVerified reads back (without the pictures)');
	const back = s.loadConfig();
	eq([back.appEdits.a.cardData === pic(0, 30000), back.appEdits.a.label, back.appEdits.b.cardData === pic(1, 30000)], [true, 'A', true], 'loadConfig puts the pictures back in the edits');
	s.saveConfig({...back, appEdits: {a: {label: 'A'}}});
	eq(ls.getItem(OWN), null, 'removing the last picture removes the key');
}

// migration of a config saved before this change
{
	const ls = fake(400000); globalThis.localStorage = ls;
	ls.setItem(CFG, JSON.stringify({...s.DEFAULT_CONFIG, appEdits: edits, sourceEdits: {h: {cardData: pic(2, 30000)}}}));
	const c = s.loadConfig();
	eq([c.appEdits.a.cardData === pic(0, 30000), c.sourceEdits.h.cardData === pic(2, 30000)], [true, true], 'migration: the old pictures are still read');
	eq(Object.keys(JSON.parse(ls.getItem(OWN))), ['app:a', 'app:b', 'input:h'], 'migration: they are moved to their own key');
	eq(ls.getItem(CFG).indexOf('base64') === -1, true, 'migration: the settings were saved without them');
	const again = s.loadConfig();
	eq([again.appEdits.b.cardData === pic(1, 30000), ls._sets[OWN]], [true, 1], 'migration: a second start reads them, writes nothing');
}

// a full store
{
	const ls = fake(70000); globalThis.localStorage = ls;
	let told = 0; s.setCardsFreedHandler(() => { told++; });
	const cfg = {...s.DEFAULT_CONFIG, appEdits: {a: {cardData: pic(0, 60000)}}};
	eq(s.saveConfig(cfg), true, 'room for one picture: ok');
	eq([told, ls.getItem(OWN) !== null], [0, true], 'nothing told, picture kept');
	// the settings grow until only the pictures can be freed
	const big = {...cfg, favourites: Array.from({length: 2500}, (_, i) => 'app.number.' + i)};
	const r = s.saveConfig(big);
	eq([r, told, ls.getItem(OWN)], [true, 1, null], 'a full store frees the pictures last and says so');
	eq(JSON.parse(ls.getItem(CFG)).appEdits, {}, 'the settings were kept (without them)');
}
{
	const ls = fake(30000); globalThis.localStorage = ls;
	let failed = 0; s.setSaveFailHandler(() => { failed++; });
	const cfg = {...s.DEFAULT_CONFIG, appEdits: {a: {cardData: pic(0, 60000)}}};
	eq([s.saveConfig(cfg), failed, ls.getItem(OWN)], [false, 1, null], 'a picture that fits nowhere: the save fails loudly (handler told), nothing half-written');
}
eq(g.FREE_ORDER[g.FREE_ORDER.length - 1], ['hearth-own-cards-v1'], 'storeguard: the own pictures are the last group');
process.exit(fail ? 1 : 0);
