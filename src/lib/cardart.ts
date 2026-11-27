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
export const CARD_STORE_KEY = 'hearth-cardart-v1';
const STORE_MAX_CHARS = 1000000;    // about 1 MB of the browser's storage at most (a card is about 10-25 k characters)
const STORE_MAX_ENTRIES = 120;
const ENTRY_MAX_CHARS = 60000;      // a card bigger than this (a very detailed icon) is used this session but not kept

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

/** The card's background for an icon's pixels: its edge colour; for a transparent icon its main colour, darkened (SHADE);
 *  the theme's tile colour (`tile`, "#rrggbb") when that is near black or the icon has no opaque pixel. `fallback` says the
 *  tile colour was used, so the card must be made again when the theme changes. */
export function cardBackground (px: ArrayLike<number>, w: number, h: number, tile: string): {colour: string; fallback: boolean} {
	let c = edgeColour(px, w, h);
	if (!c) {
		const d = dominantColour(px, w, h);
		c = d ? {r: d.r * SHADE, g: d.g * SHADE, b: d.b * SHADE} : null;
	}
	if (!c || luma(c) < DARK_LUMA) return {colour: rgbHex(hexRgb(tile)), fallback: true};
	return {colour: rgbHex(c), fallback: false};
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

/** Own picture, then the theme's, then the made one; empty strings count as none. */
export function pickArt (own?: string, theme?: string, made?: string | null): string | undefined {
	return own || theme || made || undefined;
}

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

// ---------- made pictures: kept copy ----------

let stored: {[key: string]: string} | null = null;
let storedOrder: string[] = [];
let saveTimer = 0;
let saveFailed = false;

function loadStore (): {[key: string]: string} {
	if (stored) return stored;
	stored = {};
	try {
		const raw = window.localStorage.getItem(CARD_STORE_KEY);
		const parsed = raw ? JSON.parse(raw) : null;
		if (parsed && parsed.order && parsed.items) { stored = parsed.items; storedOrder = parsed.order; }
	} catch { stored = {}; storedOrder = []; }
	return stored as {[key: string]: string};
}
function saveStoreSoon (): void {
	if (saveTimer || saveFailed) return;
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
	if (entry.length > ENTRY_MAX_CHARS) return;
	if (items[key] === undefined) storedOrder.push(key);
	items[key] = entry;
	saveStoreSoon();
}

// ---------- made pictures: making them ----------

const keyOf: {[url: string]: string} = {};
const mem: {[key: string]: string} = {};          // entries known this session (made, or read from the kept copy)
const waiting: {[job: string]: Array<() => void>} = {};
const queue: Array<{url: string; key: string; tile: string}> = [];
let busy = false;
let canvas: HTMLCanvasElement | null = null;

function idle (fn: () => void): void {
	const w = window as unknown as {requestIdleCallback?: (f: () => void, o: {timeout: number}) => number};
	if (w.requestIdleCallback) w.requestIdleCallback(fn, {timeout: 1000});
	else window.setTimeout(fn, 40);
}

function make (url: string, tile: string, done: (entry: string | null) => void): void {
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
			const bg = cardBackground(ctx.getImageData(0, 0, sw, sh).data, sw, sh, tile);   // throws when the icon is from another origin
			// the card: background, then the icon with its own corners (no mask, no shadow, no filter)
			c.width = CARD_W; c.height = CARD_H;      // also clears it
			ctx = c.getContext('2d') as CanvasRenderingContext2D;
			ctx.fillStyle = bg.colour;
			ctx.fillRect(0, 0, CARD_W, CARD_H);
			ctx.imageSmoothingEnabled = true;
			const r = iconRect(iw, ih);
			ctx.drawImage(img, r.x, r.y, r.w, r.h);
			const art = c.toDataURL('image/jpeg', JPEG_QUALITY);
			c.width = c.height = 1;                   // let the TV free the pixels between jobs
			done(art.indexOf('data:image/jpeg') === 0 ? packEntry(art, bg.fallback ? rgbHex(hexRgb(tile)) : '') : '-');
		} catch { done('-'); }
	};
	img.onerror = () => done(null);
	img.src = url;
}

function next (): void {
	const job = queue.shift();
	if (!job) { busy = false; return; }
	if (typeof document !== 'undefined' && document.hidden) { queue.unshift(job); window.setTimeout(next, 2000); return; }   // an app is in front: wait
	const id = `${job.key}|${job.tile}`;
	make(job.url, job.tile, (entry) => {
		if (entry) { mem[job.key] = entry; remember(job.key, entry); }
		else mem[job.key] = '-';                    // did not load: not tried again this session, not kept (the next start tries again)
		const list = waiting[id] || [];
		delete waiting[id];
		if (entry && entryArt(entry, job.tile)) for (let i = 0; i < list.length; i++) list[i]();
		idle(next);                                 // one icon per slice, so keys and scrolling never wait for more than one
	});
}

/** The card picture for a tile: own, then theme, then made from `iconUrl` on the tile colour `tile` ("#rrggbb", the colour a
 *  dark or transparent icon gets). Undefined while it is being made (`ready` is called when it is there), or when there is none:
 *  the tile then draws as it does without card art. */
export function cardArtFor (key: string, iconUrl?: string, tile: string = '#000000', ready?: () => void): string | undefined {
	const mine = pickArt(own[key], themed[key]);
	if (mine || !iconUrl) return mine;
	const k = keyOf[iconUrl] || (keyOf[iconUrl] = cardKey(iconUrl));
	let entry: string | undefined = mem[k];
	if (entry === undefined) {
		const items = loadStore();
		entry = items[k];
		if (entry !== undefined) {
			mem[k] = entry;
			const at = storedOrder.indexOf(k);                // used again: last to be dropped
			if (at >= 0 && at < storedOrder.length - 1) { storedOrder.splice(at, 1); storedOrder.push(k); }
		}
	}
	if (entry !== undefined) {
		const art = entryArt(entry, tile);
		if (art !== undefined) return pickArt(undefined, undefined, art);
	}
	const id = `${k}|${tile}`;
	if (waiting[id]) { if (ready) waiting[id].push(ready); return undefined; }
	waiting[id] = ready ? [ready] : [];
	queue.push({url: iconUrl, key: k, tile});
	if (!busy) { busy = true; window.setTimeout(next, startDelay(TIER2_MS, 0)); }   // at start, after the Home button work
	return undefined;
}
