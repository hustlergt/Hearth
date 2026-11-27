// P8c: the card pictures (16:10) of the loaded theme. Read from the kept theme folder when the theme is loaded, cut to the
// centre 16:10 and scaled to 400x250, kept as one localStorage entry and handed to cardart.ts (setThemeCards). Like themeicons.ts.

import {readFileChunks, isSafePath, mimeType} from './wallpaper';
import {THEME_STORE} from './themecmd';
import {CARD_W, CARD_H, cropRect, setThemeCards} from './cardart';
import {log} from './log';
import type {ThemeData} from './themefile';

export const THEME_CARDS_KEY = 'hearth-theme-cards-v1';
/** a picture longer than this (as a data URI) is not kept: one card is about 30-60 000 characters as a JPEG */
export const MAX_CARD_CHARS = 120000;
/** a PNG (a source that may be transparent) is kept as PNG only while it is this small, else it becomes a JPEG */
export const MAX_PNG_CHARS = 70000;

/** The theme's card entries for the apps on this TV (`wanted` empty = all). Pure. */
export function wantedCards (theme: ThemeData, wanted: string[]): {app: string; file: string}[] {
	const all = theme.cards || [];
	return wanted.length ? all.filter((c) => wanted.indexOf(c.app) !== -1) : all;
}

/** Which format a card is written in: PNG only for a PNG file whose result is small, else JPEG. Pure. */
export function cardFormat (file: string, pngChars: number | null): 'png' | 'jpeg' {
	return /\.png$/i.test(file) && pngChars !== null && pngChars <= MAX_PNG_CHARS ? 'png' : 'jpeg';
}

/** The kept map (a damaged or foreign entry gives {}). Pure. */
export function parseCards (raw: string | null): Record<string, string> {
	if (!raw) return {};
	try {
		const v = JSON.parse(raw);
		const out: Record<string, string> = {};
		if (v && typeof v === 'object' && !Array.isArray(v)) for (const k in v) if (typeof v[k] === 'string' && /^data:image\/(jpeg|png);base64,/.test(v[k])) out[k] = v[k];
		return out;
	} catch (e) { return {}; }
}

/** At start: the kept pictures go to cardart.ts. Reads nothing when no theme is loaded. */
export function restoreThemeCards (): void {
	try {
		if (!localStorage.getItem('hearth-theme-active-v1')) return;
		const map = parseCards(localStorage.getItem(THEME_CARDS_KEY));
		const n = Object.keys(map).length;
		if (n) { setThemeCards(map); log(`theme cards: ${n} in storage`); }
	} catch (e) { /* nothing */ }
}

// Given up first when the cards do not fit: the TV-icon copies, the mono conversions and the made card pictures (all made again later).
// The theme's square icons stay.
const GIVE_UP_FIRST = ['hearth-ssap-icondata-v1', 'hearth-mono-v3', 'hearth-cardart-v3', 'hearth-cardart-v2', 'hearth-cardart-v1'];

/** Keeps the pictures (null = none) and shows them. False when they could not be kept in the storage (they still show this session). */
export function keepThemeCards (map: Record<string, string> | null): boolean {
	setThemeCards(map);
	if (!map || !Object.keys(map).length) { try { localStorage.removeItem(THEME_CARDS_KEY); } catch (e) { /* nothing */ } return true; }
	const text = JSON.stringify(map);
	for (let i = 0; i <= GIVE_UP_FIRST.length; i++) {
		try { localStorage.setItem(THEME_CARDS_KEY, text); if (i) log(`theme cards: stored after freeing ${i} other ${i === 1 ? 'copy' : 'copies'}`); return true; } catch (e) { /* full */ }
		if (i < GIVE_UP_FIRST.length) { try { localStorage.removeItem(GIVE_UP_FIRST[i]); } catch (e) { /* nothing */ } }
	}
	try { localStorage.removeItem(THEME_CARDS_KEY); } catch (e) { /* nothing */ }
	return false;
}

/** The theme is removed: the pictures go from memory and storage. */
export function clearThemeCards (): void { keepThemeCards(null); }

/** One file, centre-cropped to 16:10 and scaled to 400x250, as a data URI. */
function cardFromFile (file: string): Promise<string> {
	const path = `${THEME_STORE}/current/${file}`;
	if (!isSafePath(path)) return Promise.reject(new Error("That file name can't be used"));
	return readFileChunks(path).then((parts) => new Promise<string>((resolve, reject) => {
		const url = URL.createObjectURL(new Blob(parts as unknown as BlobPart[], {type: mimeType(path)}));
		const img = new Image();
		img.onload = () => {
			URL.revokeObjectURL(url);
			try {
				if (!img.naturalWidth || !img.naturalHeight) throw new Error('empty');
				const r = cropRect(img.naturalWidth, img.naturalHeight);
				const canvas = document.createElement('canvas');
				canvas.width = CARD_W; canvas.height = CARD_H;
				const ctx = canvas.getContext('2d');
				if (!ctx) throw new Error('no canvas');
				ctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, CARD_W, CARD_H);
				const png = /\.png$/i.test(file) ? canvas.toDataURL('image/png') : null;
				let data: string;
				if (cardFormat(file, png ? png.length : null) === 'png') data = png as string;
				else {
					if (png) { ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, CARD_W, CARD_H); }   // JPEG has no transparency
					data = canvas.toDataURL('image/jpeg', 0.85);
				}
				if (data.length > MAX_CARD_CHARS) throw new Error('too detailed');
				resolve(data);
			} catch (e) { reject(e); }
		};
		img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not a picture the TV can show')); };
		img.src = url;
	}));
}

/** Reads the theme's card files (two at a time) and shows and keeps them. Returns how many could not be read or kept. */
export function buildThemeCards (theme: ThemeData, wanted: string[]): Promise<number> {
	const list = wantedCards(theme, wanted);
	if (!list.length) { clearThemeCards(); return Promise.resolve(0); }
	const map: Record<string, string> = {};
	let failed = 0;
	const step = (from: number): Promise<number> => {
		if (from >= list.length) {
			if (!keepThemeCards(map)) { log('theme: the card pictures did not fit into the storage'); return Promise.resolve(failed); }
			return Promise.resolve(failed);
		}
		return Promise.all(list.slice(from, from + 2).map((c) => cardFromFile(c.file).then((d) => { map[c.app] = d; }, (e: Error) => { failed++; log(`theme: card ${c.file} not read: ${e && e.message ? e.message : 'failed'}`); }))).then(() => step(from + 2));
	};
	return step(0);
}
