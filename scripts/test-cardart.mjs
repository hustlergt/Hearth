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
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? red : black)), W, W, '#0f1923'), {colour: '#0f1923', fallback: true}, 'background: a near-black edge uses the tile colour');
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? white : clear)), W, W, '#000'), {colour: '#595959', fallback: false}, 'background: transparent icon -> its colour darkened (white logo stays readable)');
eq(m.cardBackground(make((x, y) => (inLogo(x, y) ? black : clear)), W, W, '#101010'), {colour: '#101010', fallback: true}, 'background: dark transparent icon -> tile colour');
eq(m.cardBackground(make(() => clear), W, W, '#101010'), {colour: '#101010', fallback: true}, 'background: empty icon -> tile colour');

// layout maths
eq(m.iconRect(160, 160), {x: 120, y: 45, w: 160, h: 160}, 'icon: square icon at 64 % of the height, centred');
eq(m.iconRect(300, 100), {x: 28, y: 68, w: 344, h: 115}, 'icon: a wide icon is limited to 86 % of the width');
eq(m.iconRect(100, 200), {x: 160, y: 45, w: 80, h: 160}, 'icon: a tall icon keeps its proportions');
eq(m.cropRect(1920, 1080), {x: 96, y: 0, w: 1728, h: 1080}, 'crop: a 16:9 picture loses its sides');
eq(m.cropRect(1000, 1000), {x: 0, y: 187, w: 1000, h: 625}, 'crop: a square picture loses top and bottom');
eq(m.cropRect(400, 250), {x: 0, y: 0, w: 400, h: 250}, 'crop: 16:10 stays whole');

// resolve order
eq(m.pickArt('own', 'theme', 'made'), 'own', 'resolve: own picture first');
eq(m.pickArt(undefined, 'theme', 'made'), 'theme', 'resolve: then the theme');
eq(m.pickArt('', '', 'made'), 'made', 'resolve: then the made one');
eq(m.pickArt(undefined, undefined, null), undefined, 'resolve: none');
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

if (bad) { console.log(`${bad} failed`); process.exit(1); }
console.log('all card art tests passed');
