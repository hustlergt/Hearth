// P8a card art: a 16:10 picture that fills a card tile (Settings -> Look -> Icon shape: card, with the Original or Tinted style;
// the mono and Glyph styles keep their look). Three sources, first one wins: the user's own picture (P8b), the theme's card
// picture (P8c), then a picture made here from the icon the tile shows today (the icon centred on its own edge colour).
// Made pictures are kept between starts in one localStorage entry, keyed by a hash of the icon's address: on the TV an icon is
// a data URI that is read again when its file changes (lib/iconstamps.ts), so a changed icon has a new key and is made again.
// Making them waits until the start-up work is done (TIER2, like the mono icons), then one icon per idle slice.

import {startDelay, TIER2_MS} from './startup';

export const CARD_W = 400;
export const CARD_H = 250;
/** the icon's height on the made card, share of the card height */
export const ICON_SHARE = 0.64;
/** and its widest, share of the card width (a wide logo) */
const ICON_MAX_W = 0.86;
const JPEG_QUALITY = 0.85;
/** the icon is read at this size to find its colours (small: only the colours matter) */
const SAMPLE = 64;

// The key holds the maker's version: bump it when the picture changes (colour rules, layout, size).
// v2 (P8d): made cards start from the app's brand colour (iconColor) when it has one.
// v3 (design review): an icon with its own solid background keeps that colour (no box inside the card), and the icon's empty
// margin is trimmed so the logo itself is fitted (TV icons are 130 px with wide padding, so logos came out small).
export const CARD_STORE_KEY = 'hearth-cardart-v3';
const OLD_STORE_KEYS = ['hearth-cardart-v1', 'hearth-cardart-v2'];
/** the trimmed logo's largest size on the made card, shares of the card width and height */
export const LOGO_MAX_W = 0.62;
export const LOGO_MAX_H = 0.5;
const STORE_MAX_CHARS = 1000000;    // about 1 MB of the browser's storage at most (a card is about 10-25 k characters)
const STORE_MAX_ENTRIES = 120;
const ENTRY_MAX_CHARS = 60000;      // a card bigger than this (a very detailed icon) is used this session but not kept
const ART_ENTRY_MAX_CHARS = 90000;  // an app's artwork is a photo-like picture: a little more room

// ---------- pure parts (tested in scripts/test-cardart.mjs) ----------

export interface Rgb { r: number; g: number; b: number }
export interface Rect { x: number; y: number; w: number; h: number }

/** "#rgb" / "#rrggbb" to numbers; anything else is black. */
export function hexRgb (hex: string): Rgb {
	let h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex) ? hex.slice(1) : '000000';
	if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
	return {r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16)};
}
export function rgbHex (c: Rgb): string {
	return '#' + [c.r, c.g, c.b].map((v) => ('0' + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2)).join('');
}
export function luma (c: Rgb): number {
	return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}
/** below this brightness (0-255) a background reads as black: the theme's tile colour is used instead */
export const DARK_LUMA = 28;
/** a transparent icon's own colour is darkened to this share as its background, so the icon stays readable on it */
export const SHADE = 0.35;

/** The colour of the icon's outer ring (two pixels deep), from its opaque pixels; null when the ring is mostly transparent. */
export function edgeColour (px: ArrayLike<number>, w: number, h: number): Rgb | null {
	const r: number[] = [];
	const g: number[] = [];
	const b: number[] = [];
	let ring = 0;
	const take = (x: number, y: number) => {
		const i = (y * w + x) * 4;
		ring++;
		if (px[i + 3] >= 200) { r.push(px[i]); g.push(px[i + 1]); b.push(px[i + 2]); }
	};
	for (let y = 0; y < h; y++) {
		if (y < 2 || y >= h - 2) { for (let x = 0; x < w; x++) take(x, y); }
		else { take(0, y); if (w > 1) take(1, y); if (w > 3) { take(w - 2, y); take(w - 1, y); } }
	}
	if (!ring || r.length < ring * 0.5) return null;      // rounded corners are fine; a transparent edge is not a background
	const median = (v: number[]) => { v.sort((p, q) => p - q); return v[v.length >> 1]; };
	return {r: median(r), g: median(g), b: median(b)};
}

/** The most common opaque colour (colours grouped 16 levels per channel, the group's average); null when nothing is opaque. */
export function dominantColour (px: ArrayLike<number>, w: number, h: number): Rgb | null {
	const count: {[bin: number]: number} = {};
	const sum: {[bin: number]: [number, number, number]} = {};
	let best = -1;
	let bestN = 0;
	for (let p = 0; p < w * h; p++) {
		const i = p * 4;
		if (px[i + 3] < 200) continue;
		const bin = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
		const n = (count[bin] || 0) + 1;
		count[bin] = n;
		const s = sum[bin] || (sum[bin] = [0, 0, 0]);
		s[0] += px[i]; s[1] += px[i + 1]; s[2] += px[i + 2];
		if (n > bestN) { bestN = n; best = bin; }
	}
	if (best < 0) return null;
	const s = sum[best];
	return {r: Math.round(s[0] / bestN), g: Math.round(s[1] / bestN), b: Math.round(s[2] / bestN)};
}

/** P8d: an app's iconColor is usable as a card background when it is "#rgb" or "#rrggbb". */
export function brandOk (v: unknown): boolean {
	return typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);
}
/** the icon's main colour this close (RGB distance) to the brand colour: the logo would vanish on it */
export const BRAND_CLOSE = 70;

/** The card's background for an icon's pixels: the app's brand colour (`brand`, "#rrggbb", P8d) when it has one, unless the
 *  icon's main colour is too close to it (a white logo on white); otherwise its edge colour; for a transparent icon its main
 *  colour, darkened (SHADE); the theme's tile colour (`tile`, "#rrggbb") when that is near black (a near-black brand colour
 *  too) or the icon has no opaque pixel. `fallback` says the tile colour was used, so the card must be made again when the
 *  theme changes. */
export function cardBackground (px: ArrayLike<number>, w: number, h: number, tile: string, brand?: string): {colour: string; fallback: boolean} {
	// v3: an icon with its own solid background (an opaque outer ring) keeps that colour, dark ones too: any other colour
	// shows the icon as a box inside the card (YouTube's white square on red, Apple TV's black square on grey)
	const own = edgeColour(px, w, h);
	if (own) return {colour: rgbHex(own), fallback: false};
	if (brand && brandOk(brand)) {
		const b = hexRgb(brand);
		if (luma(b) < DARK_LUMA) return {colour: rgbHex(hexRgb(tile)), fallback: true};
		const d = dominantColour(px, w, h);
		const near = d && Math.sqrt((d.r - b.r) * (d.r - b.r) + (d.g - b.g) * (d.g - b.g) + (d.b - b.b) * (d.b - b.b)) < BRAND_CLOSE;
		if (!near) return {colour: rgbHex(b), fallback: false};
	}
	let c = edgeColour(px, w, h);
	if (!c) {
		const d = dominantColour(px, w, h);
		c = d ? {r: d.r * SHADE, g: d.g * SHADE, b: d.b * SHADE} : null;
	}
	if (!c || luma(c) < DARK_LUMA) return {colour: rgbHex(hexRgb(tile)), fallback: true};
	return {colour: rgbHex(c), fallback: false};
}

/** v3: the part of a w x h icon (RGBA pixels) that is not its background: pixels that are opaque enough and differ from the
 *  card colour `bg`, as fractions 0..1 of the icon. The whole icon when nothing stands out (a flat icon) or the result is tiny. */
export function contentRect (px: ArrayLike<number>, w: number, h: number, bg: Rgb): Rect {
	let x0 = w, y0 = h, x1 = -1, y1 = -1;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 4;
			if (px[i + 3] < 48) continue;
			const d = Math.abs(px[i] - bg.r) + Math.abs(px[i + 1] - bg.g) + Math.abs(px[i + 2] - bg.b);
			if (d < 60) continue;
			if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
		}
	}
	if (x1 < 0 || x1 - x0 < 2 || y1 - y0 < 2) return {x: 0, y: 0, w: 1, h: 1};
	const pad = 1;          // one sample pixel of room so anti-aliased edges are not cut
	x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
	return {x: x0 / w, y: y0 / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h};
}

/** v3: where a trimmed logo of cw x ch is drawn: centred, as large as fits LOGO_MAX_W x LOGO_MAX_H of the card. */
export function logoRect (cw: number, ch: number, W: number = CARD_W, H: number = CARD_H): Rect {
	if (cw <= 0 || ch <= 0) return {x: 0, y: 0, w: 0, h: 0};
	const s = Math.min((W * LOGO_MAX_W) / cw, (H * LOGO_MAX_H) / ch);
	const w = Math.round(cw * s), h = Math.round(ch * s);
	return {x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h};
}

/** Where an iw x ih icon is drawn on the W x H card: centred, `share` of the card height, keeping its proportions (a wide icon
 *  is limited to ICON_MAX_W of the width). */
export function iconRect (iw: number, ih: number, W: number = CARD_W, H: number = CARD_H, share: number = ICON_SHARE): Rect {
	const ratio = iw > 0 && ih > 0 ? iw / ih : 1;
	let h = H * share;
	let w = h * ratio;
	if (w > W * ICON_MAX_W) { w = W * ICON_MAX_W; h = w / ratio; }
	w = Math.round(w); h = Math.round(h);
	return {x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h};
}

/** The centre part of an iw x ih picture with the card's proportions (W:H), as a source rectangle for drawImage (P8b, P8c). */
export function cropRect (iw: number, ih: number, W: number = CARD_W, H: number = CARD_H): Rect {
	const want = W / H;
	if (iw <= 0 || ih <= 0) return {x: 0, y: 0, w: 0, h: 0};
	if (iw / ih > want) { const w = Math.round(ih * want); return {x: Math.floor((iw - w) / 2), y: 0, w, h: ih}; }
	const h = Math.round(iw / want);
	return {x: 0, y: Math.floor((ih - h) / 2), w: iw, h};
}

/** P8b: the most characters an own card picture may take in the settings (a 400x250 JPEG is usually 15-40 k). */
export const CARD_DATA_MAX_CHARS = 90000;
const CARD_DATA_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;

/** Is this a card picture the settings may keep: a PNG or JPEG data URI, small enough. */
export function cardDataOk (v: unknown): boolean {
	return typeof v === 'string' && v.length <= CARD_DATA_MAX_CHARS && CARD_DATA_RE.test(v);
}

/** Does any pixel (RGBA) let the background show through? Only then is a PNG worth keeping (a JPEG would turn it black). */
export function hasTransparency (px: ArrayLike<number>): boolean {
	for (let i = 3; i < px.length; i += 4) if (px[i] < 250) return true;
	return false;
}

/** Which encoding to keep for an own card picture: the JPEG, or the PNG when the picture is transparent and the PNG fits.
 *  `png` is only worth making when `alpha`. null = neither fits (the picture is too detailed). */
export function chooseCardEncoding (jpeg: string, png: string | null, alpha: boolean, max: number = CARD_DATA_MAX_CHARS): string | null {
	if (alpha && png && png.length <= max) return png;
	return jpeg.length <= max ? jpeg : null;
}

/** Own picture, then the theme's, then the app's own artwork (P8d, only when chosen), then the made one; empty strings count as none. */
export function pickArt (own?: string, theme?: string, app?: string | null, made?: string | null): string | undefined {
	return own || theme || app || made || undefined;
}

// ---------- P8d: the app's own artwork (appinfo bgImage) ----------

/** The per-app choice kept on the edit: absent = automatic. */
export type CardMode = 'app' | 'appIcon';
export function cardModeOk (v: unknown): v is CardMode { return v === 'app' || v === 'appIcon'; }

/** Is this 400x250 (or any size) picture an empty placeholder: almost flat (most pixels within 12 levels of the middle
 *  brightness) and almost grey (low colour spread)? Looks at a thin grid of pixels, not all of them. */
export function isPlaceholder (px: ArrayLike<number>, w: number, h: number): boolean {
	const step = Math.max(1, Math.floor(Math.min(w, h) / 80));
	const hist = new Array(256);
	for (let i = 0; i < 256; i++) hist[i] = 0;
	let n = 0;
	let chroma = 0;
	for (let y = 0; y < h; y += step) {
		for (let x = 0; x < w; x += step) {
			const i = (y * w + x) * 4;
			const r = px[i], g = px[i + 1], b = px[i + 2];
			hist[Math.max(0, Math.min(255, Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)))]++;
			chroma += Math.max(r, g, b) - Math.min(r, g, b);
			n++;
		}
	}
	if (!n) return true;
	let seen = 0;
	let mid = 0;
	while (mid < 255 && seen + hist[mid] < n / 2) seen += hist[mid++];
	let near = 0;
	for (let l = Math.max(0, mid - 12); l <= Math.min(255, mid + 12); l++) near += hist[l];
	return near >= n * 0.85 && chroma / n < 20;
}

/** The size part of a file stamp ("size:mtime", iconstamps.ts). */
function sizeOf (stamp?: string): string { return stamp ? stamp.split(':')[0] : ''; }
/** Does another app's artwork file have this file's size? LG's placeholder is one file shared by several apps. */
export function sharedSize (path: string, paths: string[], stamps: {[path: string]: string}): boolean {
	const size = sizeOf(stamps[path]);
	if (!size) return false;
	for (let i = 0; i < paths.length; i++) if (paths[i] !== path && sizeOf(stamps[paths[i]]) === size) return true;
	return false;
}

/** Where the app's own icon goes on its artwork: bottom-left, 30 % of the card height (a wide logo at most half the width),
 *  20 px in from the edges. */
export function cornerIconRect (iw: number, ih: number, W: number = CARD_W, H: number = CARD_H): Rect {
	const ratio = iw > 0 && ih > 0 ? iw / ih : 1;
	let h = H * 0.3;
	let w = h * ratio;
	if (w > W * 0.5) { w = W * 0.5; h = w / ratio; }
	w = Math.round(w); h = Math.round(h);
	return {x: 20, y: H - 20 - h, w, h};
}

/** A kept artwork entry: "<file stamp>|<picture>", the picture '-' = the artwork is a placeholder (not offered). */
export function packApp (stamp: string, art: string | null): string { return `${stamp}|${art || '-'}`; }
export function parseApp (entry: string): {stamp: string; art: string | null} {
	const bar = entry.indexOf('|');
	if (bar < 0) return {stamp: '', art: null};
	const art = entry.slice(bar + 1);
	return {stamp: entry.slice(0, bar), art: art === '-' ? null : art};
}
/** Is an entry made from the file as it is now? No stamp for the file now (not read yet, or stat failed): trusted. */
export function appFresh (entryStamp: string, now?: string): boolean { return now === undefined || entryStamp === now; }

/** The cache key of an icon address: its length and two 32-bit hashes (a data URI is long; two hashes keep a mix-up unlikely). */
export function cardKey (url: string): string {
	let a = 5381;
	let b = 2166136261;
	for (let i = 0; i < url.length; i++) {
		const c = url.charCodeAt(i);
		a = ((a * 33) ^ c) >>> 0;
		b = Math.imul(b ^ c, 16777619) >>> 0;
	}
	return `${url.length}-${a.toString(16)}-${b.toString(16)}`;
}

/** A kept entry: '-' = this icon cannot be made into a card; otherwise "<tile colour or nothing>|<picture>". The tile colour is
 *  saved only when the card was made on it (cardBackground's fallback). */
export function packEntry (art: string | null, fallbackTile: string): string {
	return art ? `${fallbackTile}|${art}` : '-';
}
/** The picture in an entry for the current tile colour: the picture, null = cannot be made, undefined = made on another theme's
 *  tile colour (make it again). */
export function entryArt (entry: string, tile: string): string | null | undefined {
	if (entry === '-') return null;
	const bar = entry.indexOf('|');
	if (bar < 0) return undefined;
	const made = entry.slice(0, bar);
	return made === '' || made.toLowerCase() === rgbHex(hexRgb(tile)) ? entry.slice(bar + 1) : undefined;
}

/** Drops the oldest entries until both limits hold; returns the dropped keys. Mutates `items` and `order` (oldest first). */
export function trimStore (items: {[k: string]: string}, order: string[], maxChars: number = STORE_MAX_CHARS, maxEntries: number = STORE_MAX_ENTRIES): string[] {
	let chars = 0;
	for (let i = 0; i < order.length; i++) chars += (items[order[i]] || '').length;
	const dropped: string[] = [];
	while (order.length > 0 && (chars > maxChars || order.length > maxEntries)) {
		const old = order.shift() as string;
		chars -= (items[old] || '').length;
		delete items[old];
		dropped.push(old);
	}
	return dropped;
}

// ---------- own and theme pictures (P8b, P8c) ----------

let own: {[key: string]: string} = {};
let themed: {[key: string]: string} = {};
let version = 0;

/** Changes whenever own or theme pictures change, so a tile knows to draw itself again (like monoVersion). */
export function cardVersion (): number { return version; }

function sameMap (a: {[k: string]: string}, b: {[k: string]: string}): boolean {
	const ka = Object.keys(a);
	if (ka.length !== Object.keys(b).length) return false;
	for (let i = 0; i < ka.length; i++) if (a[ka[i]] !== b[ka[i]]) return false;
	return true;
}

/** P8b: the user's own pictures, tile key (app id or input id) -> data URI. Called on every app render; does nothing when unchanged. */
export function setOwnCards (map: {[key: string]: string}): void {
	if (sameMap(own, map)) return;
	own = map;
	version++;
}
/** P8b: the own pictures kept in the settings (the `cardData` of appEdits / sourceEdits). */
export function ownCardsFrom (...lists: Array<{[key: string]: {cardData?: string}}>): {[key: string]: string} {
	const out: {[key: string]: string} = {};
	for (let l = 0; l < lists.length; l++) for (const key in lists[l]) { const d = lists[l][key] && lists[l][key].cardData; if (d) out[key] = d; }
	return out;
}
/** P8c: the loaded theme's card pictures, app id -> data URI (null: no theme or none). Holds them in memory only. */
export function setThemeCards (map: {[key: string]: string} | null): void {
	const next = map || {};
	if (sameMap(themed, next)) return;
	themed = next;
	version++;
}

// ---------- P8d: what the app list tells (brand colour, artwork file) and what the user chose ----------

interface AppInfo { path?: string; brand?: string }
let infos: {[id: string]: AppInfo} = {};
let infoSig = '';
let infoFrom: unknown = null;
let modes: {[id: string]: CardMode} = {};

/** The brand colour and artwork file of each app (AppEntry.brand / artPath). Called on every app render; the list is only
 *  looked at again when it is a new list, and tiles redraw only when something in it changed. */
export function setAppInfo (apps: Array<{id: string; artPath?: string; brand?: string}>): void {
	if (apps === infoFrom) return;
	infoFrom = apps;
	const next: {[id: string]: AppInfo} = {};
	let sig = '';
	for (let i = 0; i < apps.length; i++) {
		const a = apps[i];
		const brand = a.brand && brandOk(a.brand) ? a.brand : undefined;
		if (!brand && !a.artPath) continue;
		next[a.id] = {path: a.artPath, brand};
		sig += `${a.id}\n${a.artPath || ''}\n${brand || ''}\n`;
	}
	if (sig === infoSig) return;
	infoSig = sig;
	infos = next;
	version++;
}
/** The apps' chosen card pictures, app id -> mode (the `cardMode` of appEdits). Same-content calls are free. */
export function modesFrom (edits: {[key: string]: {cardMode?: string}}): {[key: string]: CardMode} {
	const out: {[key: string]: CardMode} = {};
	for (const key in edits) { const m = edits[key] && edits[key].cardMode; if (cardModeOk(m)) out[key] = m; }
	return out;
}
export function setCardModes (map: {[key: string]: CardMode}): void {
	if (sameMap(modes as {[k: string]: string}, map as {[k: string]: string})) return;
	modes = map;
	version++;
}

/** Where the artwork file is read: `load` gives an address of the picture (an object URL), `stamps` the files' size and change
 *  time (lib/appart.ts; both need root). */
export interface ArtSource {
	load: (path: string) => Promise<string>;
	stamps: (paths: string[]) => Promise<{[path: string]: string}>;
}
let artSource: ArtSource | null = null;
export function setArtSource (source: ArtSource): void { artSource = source; }

// ---------- made pictures: kept copy ----------

let stored: {[key: string]: string} | null = null;
let storedOrder: string[] = [];
let saveTimer = 0;
let saveFailed = false;

function loadStore (): {[key: string]: string} {
	if (stored) return stored;
	stored = {};
	for (let i = 0; i < OLD_STORE_KEYS.length; i++) { try { window.localStorage.removeItem(OLD_STORE_KEYS[i]); } catch { /* nothing to free */ } }
	try {
		const raw = window.localStorage.getItem(CARD_STORE_KEY);
		const parsed = raw ? JSON.parse(raw) : null;
		if (parsed && parsed.order && parsed.items) { stored = parsed.items; storedOrder = parsed.order; }
	} catch { stored = {}; storedOrder = []; }
	return stored as {[key: string]: string};
}
// Written once the making has settled (3 s after the last new entry), not every 3 s while it runs: the entry is up to about 1 MB
// of JSON, and each write blocks the TV's main thread. A start cut short before then makes the missing cards again next time.
function saveStoreSoon (): void {
	if (saveFailed) return;
	if (saveTimer) window.clearTimeout(saveTimer);
	saveTimer = window.setTimeout(() => {
		saveTimer = 0;
		const items = loadStore();
		trimStore(items, storedOrder);
		// No freeing of other entries here (storeguard frees this one for the settings): when the store is full the cards are
		// used this session only and made again at the next start.
		try { window.localStorage.setItem(CARD_STORE_KEY, JSON.stringify({order: storedOrder, items})); } catch { saveFailed = true; }
	}, 3000);
}
function remember (key: string, entry: string): void {
	const items = loadStore();
	if (entry.length > (/^a(rt|i)-/.test(key) ? ART_ENTRY_MAX_CHARS : ENTRY_MAX_CHARS)) return;
	if (items[key] === undefined) storedOrder.push(key);
	items[key] = entry;
	saveStoreSoon();
}

// ---------- made pictures: making them ----------

const keyOf: {[url: string]: string} = {};
const mem: {[key: string]: string} = {};          // entries known this session (made, or read from the kept copy)
const failed: {[key: string]: boolean} = {};      // artwork that could not be read this session (not tried again until the next start)
const waiting: {[job: string]: Array<() => void>} = {};
interface ArtJob { path: string; plainKey: string; icon?: string }
interface Job { key: string; tile: string; url?: string; brand?: string; art?: ArtJob }
const queue: Job[] = [];
let busy = false;
let canvas: HTMLCanvasElement | null = null;

function idle (fn: () => void): void {
	const w = window as unknown as {requestIdleCallback?: (f: () => void, o: {timeout: number}) => number};
	if (w.requestIdleCallback) w.requestIdleCallback(fn, {timeout: 1000});
	else window.setTimeout(fn, 40);
}

function make (url: string, tile: string, brand: string | undefined, done: (entry: string | null) => void): void {
	const img = new Image();
	img.onload = () => {
		try {
			const iw = img.naturalWidth || SAMPLE;
			const ih = img.naturalHeight || SAMPLE;
			const c = canvas || (canvas = document.createElement('canvas'));
			// the colours, from a small copy of the icon
			const s = SAMPLE / Math.max(iw, ih);
			const sw = Math.max(4, Math.round(iw * s));
			const sh = Math.max(4, Math.round(ih * s));
			c.width = sw; c.height = sh;
			let ctx = c.getContext('2d');
			if (!ctx) { done('-'); return; }
			ctx.drawImage(img, 0, 0, sw, sh);
			const sample = ctx.getImageData(0, 0, sw, sh).data;   // throws when the icon is from another origin
			const bg = cardBackground(sample, sw, sh, tile, brand);
			// v3: only the logo, without the icon's empty margin (found on the small copy, cut from the full icon)
			const cut = contentRect(sample, sw, sh, hexRgb(bg.colour));
			const cx = cut.x * iw, cy = cut.y * ih, cw = cut.w * iw, ch = cut.h * ih;
			// the card: background, then the logo (no mask, no shadow, no filter)
			c.width = CARD_W; c.height = CARD_H;      // also clears it
			ctx = c.getContext('2d') as CanvasRenderingContext2D;
			ctx.fillStyle = bg.colour;
			ctx.fillRect(0, 0, CARD_W, CARD_H);
			ctx.imageSmoothingEnabled = true;
			const r = logoRect(cw, ch);
			ctx.drawImage(img, cx, cy, cw, ch, r.x, r.y, r.w, r.h);
			const art = c.toDataURL('image/jpeg', JPEG_QUALITY);
			c.width = c.height = 1;                   // let the TV free the pixels between jobs
			done(art.indexOf('data:image/jpeg') === 0 ? packEntry(art, bg.fallback ? rgbHex(hexRgb(tile)) : '') : '-');
		} catch { done('-'); }
	};
	img.onerror = () => done(null);
	img.src = url;
}

// --- the app's artwork: read once, only the 400x250 result is kept ---

let stampMap: {[path: string]: string} = {};
let stampState = 0;                               // 0 not asked, 1 asking, 2 known (or not available)
let stampTimer = 0;
const stampWaiters: Array<() => void> = [];

function artPaths (): string[] {
	const out: string[] = [];
	for (const id in infos) { const p = infos[id].path; if (p && out.indexOf(p) === -1) out.push(p); }
	return out;
}
function plainKeyOf (path: string): string { return 'art-' + cardKey(path); }
function iconKeyOf (path: string, icon: string): string { return 'ai-' + cardKey(path) + '-' + cardKey(icon); }

/** Entries kept for an app's artwork whose file changed (an app update) are dropped, and the tiles draw again. */
function dropStale (): void {
	const items = loadStore();
	let changed = false;
	for (const id in modes) {
		const path = infos[id] && infos[id].path;
		if (!path || stampMap[path] === undefined) continue;
		const plain = plainKeyOf(path);
		const withIcon = 'ai-' + cardKey(path) + '-';
		for (const k of Object.keys(items)) {
			if (k !== plain && k.indexOf(withIcon) !== 0) continue;
			if (!appFresh(parseApp(items[k]).stamp, stampMap[path])) { forget(k); changed = true; }
		}
	}
	if (changed) version++;
}
function forget (k: string): void {
	delete mem[k];
	const items = loadStore();
	delete items[k];
	const at = storedOrder.indexOf(k);
	if (at >= 0) storedOrder.splice(at, 1);
	saveStoreSoon();
}
/** One `stat` for every artwork file (their size and change time), once per session, when an app's artwork is first needed. */
function ensureStamps (then: () => void): void {
	if (stampState === 2) { then(); return; }
	stampWaiters.push(then);
	if (stampState === 1) return;
	stampState = 1;
	const paths = artPaths();
	(artSource && paths.length ? artSource.stamps(paths) : Promise.resolve({} as {[path: string]: string})).then((got) => { stampMap = got || {}; }, () => { /* unknown: the kept pictures are trusted */ }).then(() => {
		stampState = 2;
		dropStale();
		const list = stampWaiters.splice(0);
		for (let i = 0; i < list.length; i++) list[i]();
	});
}
function stampsLater (): void {
	if (stampState || stampTimer) return;
	stampTimer = window.setTimeout(() => ensureStamps(() => undefined), startDelay(TIER2_MS, 500));
}

function loadImage (src: string, cb: (img: HTMLImageElement | null) => void): void {
	const img = new Image();
	img.onload = () => cb(img);
	img.onerror = () => cb(null);
	img.src = src;
}

/** The artwork file as a 400x250 picture: its centre, as a JPEG; null picture = a placeholder. Fails (null entry) when the file
 *  cannot be read. The big decoded picture is dropped as soon as the small one is drawn. */
function readArt (path: string, done: (art: string | null | undefined) => void): void {
	if (!artSource) { done(undefined); return; }
	artSource.load(path).then((url) => {
		const release = () => { if (url.indexOf('blob:') === 0) URL.revokeObjectURL(url); };
		loadImage(url, (img) => {
			release();
			if (!img) { done(undefined); return; }
			try {
				const from = cropRect(img.naturalWidth, img.naturalHeight);
				const c = canvas || (canvas = document.createElement('canvas'));
				c.width = CARD_W; c.height = CARD_H;
				const ctx = c.getContext('2d') as CanvasRenderingContext2D;
				ctx.drawImage(img, from.x, from.y, from.w, from.h, 0, 0, CARD_W, CARD_H);
				img.src = '';
				const flat = isPlaceholder(ctx.getImageData(0, 0, CARD_W, CARD_H).data, CARD_W, CARD_H);
				const art = flat ? null : c.toDataURL('image/jpeg', JPEG_QUALITY);
				c.width = c.height = 1;
				done(art === null || art.indexOf('data:image/jpeg') === 0 ? art : undefined);
			} catch { done(undefined); }
		});
	}, () => done(undefined));
}

/** The app's own icon drawn on its artwork (P8d "App's artwork with icon"): bottom-left, no shadow, no blur. */
function compose (art: string, icon: string, done: (art: string | null) => void): void {
	loadImage(art, (a) => {
		if (!a) { done(null); return; }
		loadImage(icon, (i) => {
			if (!i) { done(null); return; }
			try {
				const c = canvas || (canvas = document.createElement('canvas'));
				c.width = CARD_W; c.height = CARD_H;
				const ctx = c.getContext('2d') as CanvasRenderingContext2D;
				ctx.drawImage(a, 0, 0, CARD_W, CARD_H);
				ctx.imageSmoothingEnabled = true;
				const r = cornerIconRect(i.naturalWidth || 1, i.naturalHeight || 1);
				ctx.drawImage(i, r.x, r.y, r.w, r.h);
				const out = c.toDataURL('image/jpeg', JPEG_QUALITY);
				c.width = c.height = 1;
				done(out.indexOf('data:image/jpeg') === 0 ? out : null);
			} catch { done(null); }
		});
	});
}

function makeArt (job: Job, done: (entry: string | null) => void): void {
	const a = job.art as ArtJob;
	ensureStamps(() => {
		const stamp = stampMap[a.path] || '';
		const plainDone = (plain: string | null) => {
			if (plain === null) { done(null); return; }
			const p = parseApp(plain);
			if (a.plainKey !== job.key) { mem[a.plainKey] = plain; remember(a.plainKey, plain); }
			if (!p.art || !a.icon) { done(plain); return; }
			compose(p.art, a.icon, (withIcon) => done(packApp(stamp, withIcon || p.art)));
		};
		const have = entryFor(a.plainKey);
		if (have !== undefined && appFresh(parseApp(have).stamp, stampMap[a.path])) { plainDone(have); return; }
		if (sharedSize(a.path, artPaths(), stampMap)) { plainDone(packApp(stamp, null)); return; }   // the same file serves several apps: a placeholder
		readArt(a.path, (art) => plainDone(art === undefined ? null : packApp(stamp, art)));
	});
}

/** Runs `go` once the page is visible again: at once when it is, else on the next `visibilitychange` (one listener, then gone).
 *  Nothing polls while an app is in front. Returns true when it had to wait. */
export function whenVisible (doc: {hidden: boolean; addEventListener: (t: string, f: () => void) => void; removeEventListener: (t: string, f: () => void) => void}, go: () => void): boolean {
	if (!doc.hidden) { go(); return false; }
	const on = () => {
		if (doc.hidden) return;
		doc.removeEventListener('visibilitychange', on);
		go();
	};
	doc.addEventListener('visibilitychange', on);
	return true;
}

function next (): void {
	const job = queue.shift();
	if (!job) { busy = false; return; }
	if (typeof document !== 'undefined' && document.hidden) { queue.unshift(job); whenVisible(document, next); return; }   // an app is in front: pause until Hearth is shown again (`busy` stays set, so nothing else starts the queue)
	const id = `${job.key}|${job.tile}`;
	const finish = (entry: string | null) => {
		if (entry) { mem[job.key] = entry; remember(job.key, entry); }
		else if (job.art) failed[job.key] = true;
		else mem[job.key] = '-';                    // did not load: not tried again this session, not kept (the next start tries again)
		const list = waiting[id] || [];
		delete waiting[id];
		if (job.art || entry && entryArt(entry, job.tile)) for (let i = 0; i < list.length; i++) list[i]();
		idle(next);                                 // one icon per slice, so keys and scrolling never wait for more than one
	};
	if (job.art) makeArt(job, finish);
	else make(job.url as string, job.tile, job.brand, finish);
}

function enqueue (job: Job, ready: (() => void) | undefined, urgent: boolean): void {
	const id = `${job.key}|${job.tile}`;
	if (waiting[id]) { if (ready) waiting[id].push(ready); return; }
	waiting[id] = ready ? [ready] : [];
	if (urgent) queue.unshift(job); else queue.push(job);
	if (!busy) { busy = true; window.setTimeout(next, urgent ? 0 : startDelay(TIER2_MS, 0)); }   // at start, after the Home button work
}

/** The kept (or this session's) entry for a key; reading it from the kept copy makes it the last to be dropped. */
function entryFor (k: string): string | undefined {
	let entry: string | undefined = mem[k];
	if (entry === undefined) {
		const items = loadStore();
		entry = items[k];
		if (entry !== undefined) {
			mem[k] = entry;
			const at = storedOrder.indexOf(k);
			if (at >= 0 && at < storedOrder.length - 1) { storedOrder.splice(at, 1); storedOrder.push(k); }
		}
	}
	return entry;
}

function artJob (id: string, withIcon: string | undefined): Job | null {
	const info = infos[id];
	if (!info || !info.path || !artSource) return null;
	const plainKey = plainKeyOf(info.path);
	return {key: withIcon ? iconKeyOf(info.path, withIcon) : plainKey, tile: '', art: {path: info.path, plainKey, icon: withIcon}};
}

/** The app's artwork for a tile whose user chose it (mode 'app', or 'appIcon' with the icon drawn on it); undefined while it is
 *  being made, when it cannot be read, or when the artwork is a placeholder: the made card is used then. */
function appArtFor (id: string, mode: CardMode, iconUrl: string | undefined, ready?: () => void): string | undefined {
	const job = artJob(id, mode === 'appIcon' ? iconUrl : undefined);
	if (!job || failed[job.key]) return undefined;
	const entry = entryFor(job.key);
	if (entry !== undefined) {
		const p = parseApp(entry);
		if (appFresh(p.stamp, stampMap[(job.art as ArtJob).path])) return p.art || undefined;
		forget(job.key);
	}
	stampsLater();
	enqueue(job, ready, false);
	return undefined;
}

/** P8d: can this app's artwork be used? Called when its tile editor opens (needs root): `done(true)` when it is a real picture,
 *  false for a placeholder, a file several apps share, or a file that cannot be read. Made at once, not after the start-up wait. */
export function checkAppArt (id: string, done: (ok: boolean) => void): void {
	const job = artJob(id, undefined);
	if (!job) { done(false); return; }
	const verdict = () => { const e = entryFor(job.key); return !failed[job.key] && e !== undefined && parseApp(e).art !== null; };
	const entry = entryFor(job.key);
	if (entry !== undefined && appFresh(parseApp(entry).stamp, stampMap[(job.art as ArtJob).path])) { done(verdict()); return; }
	if (failed[job.key]) { done(false); return; }
	enqueue(job, () => done(verdict()), true);
}

/** The card picture for a tile: own, then theme, then the app's artwork when chosen, then made from `iconUrl` on the tile colour
 *  `tile` ("#rrggbb", the colour a dark or transparent icon's card gets). Undefined while it is being made (`ready` is called
 *  when it is there), or when there is none: the tile then draws as it does without card art. */
export function cardArtFor (key: string, iconUrl?: string, tile: string = '#000000', ready?: () => void): string | undefined {
	const mine = pickArt(own[key], themed[key]);
	if (mine) return mine;
	const mode = modes[key];
	const chosen = mode ? appArtFor(key, mode, iconUrl, ready) : undefined;
	if (chosen) return chosen;
	if (!iconUrl) return undefined;
	const brand = infos[key] && infos[key].brand;
	const ku = iconUrl + '\n' + (brand || '');
	const k = keyOf[ku] || (keyOf[ku] = cardKey(ku));
	const entry = entryFor(k);
	if (entry !== undefined) {
		const art = entryArt(entry, tile);
		if (art !== undefined) return pickArt(undefined, undefined, undefined, art);
	}
	enqueue({key: k, tile, url: iconUrl, brand}, ready, false);
	return undefined;
}

/** Is the tile's card picture a made one (the icon on a flat colour), rather than an own, theme or app picture? Read after
 *  cardArtFor. The app switcher draws made cards differently: their 400x250 picture would be stretched to 760 px, blurring the
 *  icon, while the flat colour and the icon at near its own size stay sharp. */
export function isMadeCard (key: string): boolean {
	return !pickArt(own[key], themed[key]) && !modes[key];
}

/** The flat colour of a made card (read from a corner of its picture, where only the background is), "#rrggbb"; undefined until
 *  read (`ready` is called then). Kept in memory, keyed by the picture. */
const artColours: {[art: string]: string} = {};
export function madeCardColour (art: string, ready?: () => void): string | undefined {
	if (artColours[art] !== undefined) return artColours[art] || undefined;
	if (typeof document === 'undefined') return undefined;
	artColours[art] = '';
	const img = new Image();
	img.onload = () => {
		try {
			const c = document.createElement('canvas');
			c.width = 1; c.height = 1;
			const ctx = c.getContext('2d');
			if (!ctx) return;
			ctx.drawImage(img, 4, 4, 1, 1, 0, 0, 1, 1);          // a pixel near the top-left corner: always background on a made card
			const px = ctx.getImageData(0, 0, 1, 1).data;
			artColours[art] = rgbHex({r: px[0], g: px[1], b: px[2]});
			if (ready) ready();
		} catch { /* a data URI never taints the canvas; on any failure the stretched picture is used */ }
	};
	img.src = art;
	return undefined;
}
