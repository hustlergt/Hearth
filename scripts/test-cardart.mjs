// Tests for the card art core (src/lib/cardart.ts, P8a): colours, layout maths, resolve order, cache keys and entries.   Run: npm test
import {build} from 'esbuild';
const out = new URL('../node_modules/.cache-cardart-test.mjs', import.meta.url).pathname;
await build({entryPoints: [new URL('../src/lib/cardart.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error'});
const m = await import(out + '?' + Date.now());
const out2 = new URL('../node_modules/.cache-cardedits-test.mjs', import.meta.url).pathname;
await build({entryPoints: [new URL('../src/lib/sourceicons.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out2, platform: 'node', logLevel: 'error'});
const se = await import(out2 + '?' + Date.now());
let bad = 0;
const check = (name, ok) => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) bad++; };
const eq = (a, b, name) => { const ok = JSON.stringify(a) === JSON.stringify(b); check(name + (ok ? '' : ` (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`), ok); };
const W = 32;
const make = (fn) => { const d = new Uint8ClampedArray(W * W * 4); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) d.set(fn(x, y), (y * W + x) * 4); return d; };
const red = [220, 20, 20, 255], white = [255, 255, 255, 255], blue = [0, 80, 255, 255], black = [5, 5, 5, 255], clear = [0, 0, 0, 0];
const inLogo = (x, y) => x > 10 && x < 22 && y > 10 && y < 22;
const corner = (x, y) => (x < 3 || x > W - 4) && (y < 3 || y > W - 4);

// edge colour
eq(m.edgeColour(make((x, y) => (inLogo(x, y) ? red : blue)), W, W), {r: 0, g: 80, b: 255}, 'edge: a filled icon gives its border colour');
eq(m.edgeColour(make((x, y) => (corner(x, y) ? clear : inLogo(x, y) ? red : white)), W, W), {r: 255, g: 255, b: 255}, 'edge: rounded (transparent) corners are skipped');
eq(m.edgeColour(make((x, y) => (inLogo(x, y) ? red : clear)), W, W), null, 'edge: a transparent edge is no background');

// dominant colour
eq(m.dominantColour(make((x, y) => (inLogo(x, y) ? red : clear)), W, W), {r: 220, g: 20, b: 20}, 'dominant: the opaque colour of a transparent icon');
eq(m.dominantColour(make(() => clear), W, W), null, 'dominant: nothing opaque');
eq(m.dominantColour(make((x, y) => (y < 20 ? blue : red)), W, W), {r: 0, g: 80, b: 255}, 'dominant: the most common colour wins');

// background rules
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? red : blue)), W, W, '#101010'), {colour: '#0050ff', fallback: false}, 'background: edge colour');
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? red : black)), W, W, '#0f1923'), {colour: '#050505', fallback: false}, 'background v3: a solid dark edge keeps its own colour (no box inside the card)');
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? white : clear)), W, W, '#000'), {colour: '#595959', fallback: false}, 'background: transparent icon -> its colour darkened (white logo stays readable)');
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? black : clear)), W, W, '#101010'), {colour: '#101010', fallback: true}, 'background: dark transparent icon -> tile colour');
eq(m.cardBackground(make(() => clear), W, W, '#101010'), {colour: '#101010', fallback: true}, 'background: empty icon -> tile colour');

// layout maths
eq(m.cropRect(1920, 1080), {x: 96, y: 0, w: 1728, h: 1080}, 'crop: a 16:9 picture loses its sides');
eq(m.cropRect(1000, 1000), {x: 0, y: 187, w: 1000, h: 625}, 'crop: a square picture loses top and bottom');
eq(m.cropRect(400, 250), {x: 0, y: 0, w: 400, h: 250}, 'crop: 16:10 stays whole');

// "made" follows the picture that was handed out, not the tile's settings
{
	const c = await import(out + '?made');          // its own module state: the store is read once
	const icon = 'data:image/png;base64,ICON', madeArt = 'data:image/jpeg;base64,MADE';
	const k = c.cardKey(icon + '\n');
	const kept = JSON.stringify({order: [k], items: {[k]: '|' + madeArt}});
	globalThis.window = {localStorage: {getItem: (x) => (x === c.CARD_STORE_KEY ? kept : null), removeItem () {}, setItem () {}}};
	c.setCardModes({app1: 'appIcon'});          // chosen artwork that cannot be used (no app info): falls back to the made card
	const art = c.cardArtFor('app1', icon, '#000000');
	eq(art, madeArt, 'made: the fallback gives the made picture');
	check('made: and it counts as made', c.isMadeCard('app1', art));
	c.setOwnCards({app1: 'data:image/jpeg;base64,OWN'});
	check('made: an own picture does not', !c.isMadeCard('app1', c.cardArtFor('app1', icon, '#000000')));
	delete globalThis.window;
}

// the queue pauses while hidden (no polling) and resumes on visibilitychange
{
	const ls = [];
	const doc = {hidden: true, addEventListener: (t, f) => { if (t === 'visibilitychange') ls.push(f); }, removeEventListener: (t, f) => { const i = ls.indexOf(f); if (i >= 0) ls.splice(i, 1); }};
	let ran = 0;
	check('whenVisible: hidden -> waits', m.whenVisible(doc, () => { ran++; }) === true && ran === 0 && ls.length === 1);
	ls[0]();
	eq(ran, 0, 'whenVisible: a change that leaves it hidden does not resume');
	doc.hidden = false; ls[0]();
	check('whenVisible: shown -> runs once and removes its listener', ran === 1 && ls.length === 0);
	check('whenVisible: visible -> runs at once', m.whenVisible(doc, () => { ran++; }) === false && ran === 2 && ls.length === 0);
}

// resolve order
eq(m.pickArt('own', 'theme', 'app', 'made'), 'own', 'resolve: own picture first');
eq(m.pickArt(undefined, 'theme', 'app', 'made'), 'theme', 'resolve: then the theme');
eq(m.pickArt(undefined, undefined, 'app', 'made'), 'app', 'resolve: then the chosen app artwork');
eq(m.pickArt('', '', null, 'made'), 'made', 'resolve: then the made one');
eq(m.pickArt(undefined, undefined, undefined, null), undefined, 'resolve: none');
m.setThemeCards({a: 'data:t'});
const v1 = m.cardVersion();
eq(m.cardArtFor('a'), 'data:t', 'cardArtFor: theme picture');
m.setOwnCards(m.ownCardsFrom({a: {cardData: 'data:o'}}, {b: {label: 'x'}}));
eq(m.cardArtFor('a'), 'data:o', 'cardArtFor: own picture wins over the theme');
check('version changes with the pictures', m.cardVersion() !== v1);
const v2 = m.cardVersion();
m.setOwnCards(m.ownCardsFrom({a: {cardData: 'data:o'}}));
eq(m.cardVersion(), v2, 'same own pictures: version unchanged (no redraw)');
m.setOwnCards({}); m.setThemeCards(null);
eq(m.cardArtFor('a'), undefined, 'cardArtFor: nothing without an icon');

// cache keys and entries
check('key: same address, same key', m.cardKey('data:image/png;base64,AAAA') === m.cardKey('data:image/png;base64,AAAA'));
check('key: a changed icon gets a new key', m.cardKey('data:image/png;base64,AAAA') !== m.cardKey('data:image/png;base64,AAAB'));
check('key: holds the length', /^26-[0-9a-f]+-[0-9a-f]+$/.test(m.cardKey('data:image/png;base64,AAAA')));
eq(m.entryArt(m.packEntry('data:x', ''), '#101010'), 'data:x', 'entry: edge-coloured card fits every theme');
eq(m.entryArt(m.packEntry('data:x', '#101010'), '#101010'), 'data:x', 'entry: tile-coloured card fits its theme');
eq(m.entryArt(m.packEntry('data:x', '#101010'), '#0F1923'), undefined, 'entry: another theme makes it again');
eq(m.entryArt(m.packEntry(null, ''), '#101010'), null, 'entry: cannot be made');
check('CARD_STORE_KEY is versioned', /-v\d+$/.test(m.CARD_STORE_KEY));
eq(m.CARD_STORE_KEY, 'ember-cardart-v3', 'CARD_STORE_KEY: bumped for the v3 colour and trim rules');

// trimming
const items = {a: 'x'.repeat(40), b: 'x'.repeat(40), c: 'x'.repeat(40)};
const order = ['a', 'b', 'c'];
eq(m.trimStore(items, order, 100, 10), ['a'], 'trim: oldest dropped over the size');
eq(order, ['b', 'c'], 'trim: order kept');
eq(m.trimStore(items, order, 1000, 1), ['b'], 'trim: oldest dropped over the count');

// P8b: own card picture (validation, encoding choice, storage in the edits)
const jpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const png = 'data:image/png;base64,iVBORw0KGgo=';
check('cardDataOk: jpeg and png data URIs', m.cardDataOk(jpg) && m.cardDataOk(png));
check('cardDataOk: rejects other types, non-strings, bad characters', !m.cardDataOk('data:image/gif;base64,AAAA') && !m.cardDataOk('http://x/y.jpg') && !m.cardDataOk(5) && !m.cardDataOk(undefined) && !m.cardDataOk('data:image/png;base64,AA AA<'));
check('cardDataOk: size cap', m.cardDataOk('data:image/jpeg;base64,' + 'A'.repeat(m.CARD_DATA_MAX_CHARS - 23)) && !m.cardDataOk('data:image/jpeg;base64,' + 'A'.repeat(m.CARD_DATA_MAX_CHARS)));
check('hasTransparency: opaque / see-through', !m.hasTransparency([1, 2, 3, 255, 4, 5, 6, 252]) && m.hasTransparency([1, 2, 3, 255, 4, 5, 6, 100]));
eq(m.chooseCardEncoding(jpg, png, true), png, 'encoding: transparent picture keeps the PNG when it fits');
eq(m.chooseCardEncoding(jpg, png, false), jpg, 'encoding: opaque picture is a JPEG');
eq(m.chooseCardEncoding(jpg, 'x'.repeat(200), true, 100), jpg, 'encoding: a PNG over the cap falls back to the JPEG');
eq(m.chooseCardEncoding('x'.repeat(200), 'y'.repeat(200), true, 100), null, 'encoding: nothing fits -> null');
eq(se.cleanEdits({a: {cardData: jpg}}), {a: {cardData: jpg}}, 'edits: cardData alone survives a reload');
eq(se.cleanEdits({a: {label: 'X', cardData: png}}), {a: {label: 'X', cardData: png}}, 'edits: cardData beside a name');
eq(se.cleanEdits({a: {cardData: 'javascript:alert(1)'}, b: {cardData: 'data:image/jpeg;base64,' + 'A'.repeat(m.CARD_DATA_MAX_CHARS)}}), {}, 'edits: bad or oversized cardData dropped');
eq(se.setEdit({a: {label: 'X', cardData: jpg}}, 'a', {cardData: ''}), {a: {label: 'X'}}, 'edits: Use automatic removes only the card picture');
eq(se.setEdit({a: {cardData: jpg}}, 'a', {cardData: ''}), {}, 'edits: an edit left empty is dropped');
eq(se.setEdit({a: {iconData: png}}, 'a', {cardData: jpg}), {a: {iconData: png, cardData: jpg}}, 'edits: icon and card pictures are kept side by side');
eq(m.ownCardsFrom({a: {cardData: jpg}}, {b: {cardData: png}, c: {}}), {a: jpg, b: png}, 'own cards read from both edit lists');

// ---------- P8d: brand colour, the app's artwork ----------
// brand colour for made cards
check('brandOk: #rgb and #rrggbb only', m.brandOk('#054553') && m.brandOk('#FFF') && !m.brandOk('054553') && !m.brandOk('#12345') && !m.brandOk(5) && !m.brandOk(undefined) && !m.brandOk('red'));
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? red : blue)), W, W, '#101010', '#054553'), {colour: '#0050ff', fallback: false}, 'brand v3: a solid icon background wins over the brand colour');
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? red : clear)), W, W, '#101010', '#054553'), {colour: '#054553', fallback: false}, 'brand: used for an icon with a transparent edge');
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? red : blue)), W, W, '#101010', 'nonsense'), {colour: '#0050ff', fallback: false}, 'brand: an invalid colour is ignored');
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? red : blue)), W, W, '#101010'), {colour: '#0050ff', fallback: false}, 'brand: none -> sampled as before');
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? red : clear)), W, W, '#0f1923', '#191414'), {colour: '#0f1923', fallback: true}, 'brand: a near-black brand colour uses the tile colour');
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? red : clear)), W, W, '#0f1923', '#000000'), {colour: '#0f1923', fallback: true}, 'brand: black uses the tile colour');

// v3: the logo without the icon's margin
eq(m.contentRect(make((x, y) => (inLogo(x, y) ? red : blue)), W, W, {r: 0, g: 80, b: 255}), {x: 10 / W, y: 10 / W, w: 13 / W, h: 13 / W}, 'trim: the logo area of a filled icon, one pixel of room');
eq(m.contentRect(make(() => blue), W, W, {r: 0, g: 80, b: 255}), {x: 0, y: 0, w: 1, h: 1}, 'trim: a flat icon keeps the whole icon');
eq(m.contentRect(make((x, y) => (inLogo(x, y) ? red : clear)), W, W, {r: 0, g: 0, b: 0}), {x: 10 / W, y: 10 / W, w: 13 / W, h: 13 / W}, 'trim: transparent margin is cut too');
eq(m.logoRect(300, 100), {x: 76, y: 84, w: 248, h: 83}, 'logo: a wide logo fills 62 % of the width');
eq(m.logoRect(100, 100), {x: 138, y: 63, w: 125, h: 125}, 'logo: a square logo fills half the height');
eq(m.logoRect(0, 10), {x: 0, y: 0, w: 0, h: 0}, 'logo: nothing to draw');
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? white : clear)), W, W, '#000', '#ffffff'), {colour: '#595959', fallback: false}, 'brand: a white logo on a white brand colour keeps the sampled (darkened) colour');
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? white : clear)), W, W, '#000', '#0578ff'), {colour: '#0578ff', fallback: false}, 'brand: a white logo on a blue brand colour');
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? [200, 200, 60, 255] : clear)), W, W, '#000', '#c8c83c'), {colour: '#464615', fallback: false}, 'brand: a logo close to the brand colour keeps the sampled colour');

// placeholder detection
const grey = [128, 128, 128, 255];
const P = 80;
const bigMake = (fn) => { const d = new Uint8ClampedArray(P * P * 4); for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) d.set(fn(x, y), (y * P + x) * 4); return d; };
check('placeholder: flat grey', m.isPlaceholder(bigMake(() => grey), P, P));
check('placeholder: flat grey with a small mark', m.isPlaceholder(bigMake((x, y) => (x > 30 && x < 50 && y > 30 && y < 40 ? [200, 200, 200, 255] : grey)), P, P));
check('placeholder: flat black', m.isPlaceholder(bigMake(() => [0, 0, 0, 255]), P, P));
check('not a placeholder: a blue gradient', !m.isPlaceholder(bigMake((x) => [10, 60 + x, 120 + x, 255]), P, P));
check('not a placeholder: a flat brand colour', !m.isPlaceholder(bigMake(() => [5, 69, 83, 255]), P, P));
check('not a placeholder: a grey photo-like picture (wide brightness range)', !m.isPlaceholder(bigMake((x, y) => { const v = (x * 7 + y * 13) % 256; return [v, v, v, 255]; }), P, P));
const stamps = {'/a/bg.png': '20464:100', '/b/bg.png': '20464:101', '/c/bg.png': '3200000:5', '/d/bg.png': '777:1'};
const paths = Object.keys(stamps);
check('shared size: two apps with a file of the same size', m.sharedSize('/a/bg.png', paths, stamps) && m.sharedSize('/b/bg.png', paths, stamps));
check('shared size: a file of its own size is fine', !m.sharedSize('/c/bg.png', paths, stamps) && !m.sharedSize('/d/bg.png', paths, stamps));
check('shared size: no stamp -> not shared', !m.sharedSize('/x/bg.png', paths.concat('/x/bg.png'), stamps));
eq(m.cornerIconRect(160, 160), {x: 20, y: 155, w: 75, h: 75}, 'icon corner: square icon, 30 % of the height, 20 px in');
eq(m.cornerIconRect(400, 100), {x: 20, y: 180, w: 200, h: 50}, 'icon corner: a wide logo is at most half the width');
eq(m.parseApp(m.packApp('1:2', 'data:x')), {stamp: '1:2', art: 'data:x'}, 'app entry: round trip');
eq(m.parseApp(m.packApp('1:2', null)), {stamp: '1:2', art: null}, 'app entry: a placeholder');
check('app entry: fresh while the file is as it was, or its stamp is unknown', m.appFresh('1:2', '1:2') && m.appFresh('1:2', undefined) && !m.appFresh('1:2', '1:3') && !m.appFresh('', '1:3'));
check('cardModeOk', m.cardModeOk('app') && m.cardModeOk('appIcon') && !m.cardModeOk('') && !m.cardModeOk('x') && !m.cardModeOk(undefined));

// cleanEdits for the choice
eq(se.cleanEdits({a: {cardMode: 'app'}}), {a: {cardMode: 'app'}}, 'edits: cardMode alone survives a reload');
eq(se.cleanEdits({a: {cardMode: 'appIcon', label: 'X'}}), {a: {label: 'X', cardMode: 'appIcon'}}, 'edits: cardMode beside a name');
eq(se.cleanEdits({a: {cardMode: 'photo'}, b: {cardMode: 5}, c: {cardMode: ''}}), {}, 'edits: unknown cardMode dropped');
eq(se.setEdit({a: {cardMode: 'app', label: 'X'}}, 'a', {cardMode: ''}), {a: {label: 'X'}}, 'edits: Automatic removes only the choice');
eq(se.setEdit({a: {label: 'X'}}, 'a', {cardMode: 'appIcon'}), {a: {label: 'X', cardMode: 'appIcon'}}, 'edits: choosing the artwork with icon');
eq(m.modesFrom({a: {cardMode: 'app'}, b: {cardMode: 'zz'}, c: {}}), {a: 'app'}, 'modes read from the edits');

// resolve order with the artwork (cache hits only: a fake page store, no reading)
const kv = {};
globalThis.window = {localStorage: {getItem: (k) => (k in kv ? kv[k] : null), setItem: (k, v) => { kv[k] = v; }, removeItem: (k) => { delete kv[k]; }}, setTimeout: () => 1};
const plainK = 'art-' + m.cardKey('/media/a/bg.png');
const placeK = 'art-' + m.cardKey('/media/p/bg.png');
const made = 'data:made';
kv[m.CARD_STORE_KEY] = JSON.stringify({order: [plainK, placeK, m.cardKey('data:icon\n#054553')], items: {[plainK]: m.packApp('9:9', 'data:artwork'), [placeK]: m.packApp('9:9', null), [m.cardKey('data:icon\n#054553')]: m.packEntry(made, '')}});
kv['ember-cardart-v1'] = 'old';
m.setArtSource({load: () => Promise.reject(new Error('not here')), stamps: () => Promise.resolve({})});
m.setAppInfo([{id: 'app.a', artPath: '/media/a/bg.png', brand: '#054553'}, {id: 'app.p', artPath: '/media/p/bg.png'}, {id: 'app.n'}]);
m.setCardModes({'app.a': 'app', 'app.p': 'app'});
eq(m.cardArtFor('app.a', 'data:icon', '#101010'), 'data:artwork', 'resolve: a chosen app artwork beats the made card');
eq(kv['ember-cardart-v1'], undefined, 'the old store entry is removed');
m.setThemeCards({'app.a': 'data:theme'});
eq(m.cardArtFor('app.a', 'data:icon', '#101010'), 'data:theme', 'resolve: the theme card beats the app artwork');
m.setOwnCards({'app.a': 'data:own'});
eq(m.cardArtFor('app.a', 'data:icon', '#101010'), 'data:own', 'resolve: own picture beats everything');
m.setOwnCards({}); m.setThemeCards(null);
eq(m.cardArtFor('app.p', 'data:icon', '#101010'), undefined, 'resolve: a placeholder artwork is skipped (no made card cached for that icon here)');
m.setCardModes({});
eq(m.cardArtFor('app.a', 'data:icon', '#101010'), made, 'resolve: no choice -> the made card (cached under the brand colour key)');
const v3 = m.cardVersion();
m.setAppInfo([{id: 'app.a', artPath: '/media/a/bg.png', brand: '#054553'}, {id: 'app.p', artPath: '/media/p/bg.png'}, {id: 'app.n'}]);
eq(m.cardVersion(), v3, 'same app info: no redraw');
m.setAppInfo([{id: 'app.a', artPath: '/media/a/bg.png', brand: '#0578ff'}]);
check('a changed brand colour redraws', m.cardVersion() !== v3);
let verdict = null;
m.setAppInfo([{id: 'app.a', artPath: '/media/a/bg.png'}, {id: 'app.p', artPath: '/media/p/bg.png'}]);
m.checkAppArt('app.a', (ok) => { verdict = ok; });
eq(verdict, true, 'checkAppArt: a kept real picture is offered');
m.checkAppArt('app.p', (ok) => { verdict = ok; });
eq(verdict, false, 'checkAppArt: a kept placeholder is not offered');
m.checkAppArt('app.n', (ok) => { verdict = ok; });
eq(verdict, false, 'checkAppArt: an app without artwork is not offered');

if (bad) { console.log(`${bad} failed`); process.exit(1); }
console.log('all card art tests passed');
