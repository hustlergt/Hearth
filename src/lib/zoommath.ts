// tvOS look (P4): the launch zoom's geometry. Pure functions, no DOM (tested in scripts/test-launchzoom.mjs).
// The overlay is a copy of the focused tile drawn at its untransformed size, centred where the tile is drawn; one transform takes it
// from the tile's drawn size to a scale that covers the whole screen, centred. Only that transform (and opacity) animates.

export interface Rect {left: number; top: number; width: number; height: number}

export interface ZoomPlan {
	/** where the copy is placed (layout px, untransformed size) */
	left: number;
	top: number;
	width: number;
	height: number;
	/** the scale that matches the tile as drawn (the focus lift, a press) */
	from: number;
	/** the end: move the copy's centre to the screen's centre, then scale it to cover the screen */
	x: number;
	y: number;
	scale: number;
}

/** A corner's two radii in px (equal for a round corner). */
export interface Corner {rx: number; ry: number}

/** Whether a w x h box with elliptical corners (rx, ry), scaled by s about its centre and centred on the screen, covers all of a
 *  W x H screen. By symmetry only one screen corner needs checking; inside the box's rounded corner it must also be inside the arc. */
function covers (s: number, w: number, h: number, c: Corner, W: number, H: number): boolean {
	const X = W / 2;
	const Y = H / 2;
	const hw = (s * w) / 2;
	const hh = (s * h) / 2;
	if (X > hw || Y > hh) return false;
	const rx = s * c.rx;
	const ry = s * c.ry;
	const ax = hw - rx;
	const ay = hh - ry;
	if (X <= ax || Y <= ay) return true;
	const dx = (X - ax) / rx;
	const dy = (Y - ay) / ry;
	return dx * dx + dy * dy <= 1;
}

/** The smallest scale at which the rounded tile covers the screen with no corner showing (a 16:10 card is wider than the 16:9
 *  screen, and its rounded corners must leave the screen too). Radii are clamped to half the side. Bad sizes give 1. */
export function coverScale (w: number, h: number, corner: Corner, W: number, H: number): number {
	if (!(w > 0) || !(h > 0) || !(W > 0) || !(H > 0)) return 1;
	const c = {rx: Math.max(0, Math.min(corner.rx || 0, w / 2)), ry: Math.max(0, Math.min(corner.ry || 0, h / 2))};
	let lo = Math.max(W / w, H / h);
	if (covers(lo, w, h, c, W, H)) return lo;
	let hi = lo * 2;
	for (let i = 0; i < 30 && !covers(hi, w, h, c, W, H); i++) hi *= 2;
	for (let i = 0; i < 40; i++) {
		const mid = (lo + hi) / 2;
		if (covers(mid, w, h, c, W, H)) hi = mid; else lo = mid;
	}
	return hi;
}

/** The plan for one zoom: `drawn` is the tile's rect as drawn (layout px, focus scale included), w x h its untransformed size,
 *  corner its largest corner radii (px, untransformed; see cornerPx), W x H the screen. */
export function zoomPlan (drawn: Rect, w: number, h: number, corner: Corner, W: number, H: number): ZoomPlan {
	const cx = drawn.left + drawn.width / 2;
	const cy = drawn.top + drawn.height / 2;
	const from = w > 0 && drawn.width > 0 ? drawn.width / w : 1;
	return {left: cx - w / 2, top: cy - h / 2, width: w, height: h, from, x: W / 2 - cx, y: H / 2 - cy, scale: coverScale(w, h, corner, W, H)};
}

/** A transform value for the copy (transform-origin is its centre). */
export function zoomTransform (x: number, y: number, s: number): string {
	return `translate(${round(x)}px, ${round(y)}px) scale(${Math.round(s * 10000) / 10000})`;
}

function round (n: number): number { return Math.round(n * 100) / 100; }

/** One computed corner radius ("22px", "50%", "125px 78px") in px for a w x h box: a single value is both radii; a percentage
 *  is of the width (first) or the height (second). */
export function cornerPx (value: string, w: number, h: number): Corner {
	const parts = String(value || '').trim().split(/\s+/);
	const px = (part: string | undefined, side: number): number => {
		const n = parseFloat(part || '');
		if (!isFinite(n) || n < 0) return 0;
		return /%$/.test(part || '') ? (n / 100) * side : n;
	};
	return {rx: px(parts[0], w), ry: px(parts.length > 1 ? parts[1] : parts[0], h)};
}

/** The largest radii of the four corners (a leaf or drop shape has a different one per corner): the copy is scaled until even
 *  that corner is off the screen. */
export function largestCorner (corners: Corner[]): Corner {
	let rx = 0;
	let ry = 0;
	for (const c of corners) { if (c.rx > rx) rx = c.rx; if (c.ry > ry) ry = c.ry; }
	return {rx, ry};
}
