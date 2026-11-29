// C1: the user's own card pictures (`cardData` of appEdits / sourceEdits, up to 90 000 characters each) live in their own store key,
// not in the settings JSON: the settings are rewritten on every change, the pictures only when one changes. In memory the edits
// still carry `cardData` (ownCardsFrom, the editor and the tiles read it there); only the saved copies are split. Pure functions,
// the store is handled by storage.ts.

import {cardDataOk} from './cardart';
import type {SourceEdits} from './sourceicons';

export const OWN_CARDS_KEY = 'hearth-own-cards-v1';

/** What the key holds: "app:<id>" or "input:<id>" -> the picture (a data URI). */
export type OwnCardStore = {[key: string]: string};

const APP = 'app:';
const INPUT = 'input:';

/** The edits without their pictures (an edit left with nothing else is dropped), and the pictures on their own. */
export function splitCards (appEdits: SourceEdits, sourceEdits: SourceEdits): {appEdits: SourceEdits; sourceEdits: SourceEdits; cards: OwnCardStore} {
	const cards: OwnCardStore = {};
	const strip = (edits: SourceEdits, prefix: string): SourceEdits => {
		const out: SourceEdits = {};
		for (const id in edits) {
			const e = edits[id];
			if (e && e.cardData) cards[prefix + id] = e.cardData;
			if (!e || !('cardData' in e)) { out[id] = e; continue; }
			const rest = {...e};
			delete rest.cardData;
			if (Object.keys(rest).length) out[id] = rest;
		}
		return out;
	};
	const a = strip(appEdits, APP);
	const s = strip(sourceEdits, INPUT);
	return {appEdits: a, sourceEdits: s, cards};
}

/** The stored pictures from their text; anything that is not a valid picture under a sensible key is dropped. */
export function parseCards (raw: string | null): OwnCardStore {
	const out: OwnCardStore = {};
	if (!raw) return out;
	try {
		const src = JSON.parse(raw) as unknown;
		if (!src || typeof src !== 'object') return out;
		for (const k in src as Record<string, unknown>) {
			const v = (src as Record<string, unknown>)[k];
			if ((k.indexOf(APP) === 0 || k.indexOf(INPUT) === 0) && k.length <= 90 && cardDataOk(v)) out[k] = v as string;
		}
	} catch { /* unreadable: no pictures */ }
	return out;
}

/** The edits with the stored pictures put back. A picture still inside an edit (a config saved before this store existed) stays
 *  unless the store has one for the same tile; `legacy` says some did, so the caller moves them out by saving once. */
export function mergeCards (appEdits: SourceEdits, sourceEdits: SourceEdits, cards: OwnCardStore): {appEdits: SourceEdits; sourceEdits: SourceEdits; legacy: boolean} {
	let legacy = false;
	const put = (edits: SourceEdits, prefix: string): SourceEdits => {
		const out: SourceEdits = {...edits};
		for (const id in edits) if (edits[id] && edits[id].cardData) legacy = true;
		for (const k in cards) if (k.indexOf(prefix) === 0) { const id = k.slice(prefix.length); out[id] = {...out[id], cardData: cards[k]}; }
		return out;
	};
	return {appEdits: put(appEdits, APP), sourceEdits: put(sourceEdits, INPUT), legacy};
}

/** Same pictures? (cheap: the strings are usually the very same ones) */
export function sameCards (a: OwnCardStore | null, b: OwnCardStore | null): boolean {
	if (!a || !b) return a === b;
	const ka = Object.keys(a);
	if (ka.length !== Object.keys(b).length) return false;
	for (let i = 0; i < ka.length; i++) if (a[ka[i]] !== b[ka[i]]) return false;
	return true;
}
