// tvOS look (P4): the launch zoom. OK on a home tile sends the launch at once (app.tsx); this then draws one layer, a copy of the
// focused tile, over it and scales it up to cover the screen (transform only, CSS `.launchzoom` in global.css). The layer stays
// until Hearth goes to the background (app.tsx calls clearLaunchZoom on visibilitychange / webOSRelaunch), so coming back Home
// finds the normal home screen. A refused launch shrinks it back to the tile and removes it.
// Plain DOM, not a Preact component: starting and stopping it must not redraw the whole app (and the copy is a clone of the tile).
import {KEY} from '../config/constants';
import {TVOS, LAYOUT} from '../theme/tokens';
import {layoutX, layoutY} from './fitscale';
import {cornerPx, largestCorner, zoomPlan, zoomTransform, type ZoomPlan} from './zoommath';

/** Safety net: if Hearth is still in front this long after the launch (the app opened over it, or no hidden event came; a cold Netflix or YouTube start can take a while),
 *  the layer fades away rather than covering the home screen for good. */
export const HOLD_MAX_MS = 12000;

interface Zoom {
	token: number;
	el: HTMLElement | null;
	plan: ZoomPlan | null;
	timers: number[];
	listening: boolean;
}

let cur: Zoom | null = null;
let seq = 0;

// Styles the tile gets from classes on its row (shape, card size, mono style); the copy is drawn outside the row, so they are
// copied onto it as inline values. Percent sizes come back from getComputedStyle as px of the untransformed tile.
const COPY = ['position', 'left', 'top', 'width', 'height', 'display', 'align-items', 'justify-content', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
	'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat', 'object-fit', 'color', 'font-family', 'font-size', 'font-weight', 'line-height',
	'stroke', 'stroke-width', 'fill', 'opacity', 'filter', '-webkit-filter', '-webkit-mask-image', '-webkit-mask-size', '-webkit-mask-position', '-webkit-mask-repeat', 'overflow'];
const CORNERS = ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius'];

function copyStyles (from: Element, to: HTMLElement | SVGElement): void {
	const cs = window.getComputedStyle(from);
	for (const p of COPY) {
		const v = cs.getPropertyValue(p);
		if (v) to.style.setProperty(p, v);
	}
	to.style.setProperty('-webkit-transition', 'none');
	to.style.setProperty('transition', 'none');
	const a = from.children;
	const b = to.children;
	for (let i = 0; i < a.length && i < b.length; i++) copyStyles(a[i], b[i] as HTMLElement);
}

function setTransform (el: HTMLElement, value: string): void {
	el.style.setProperty('-webkit-transform', value);
	el.style.setProperty('transform', value);
}

/** Keys while the layer is up: Back takes it away (the app may be slow to come); every other key is held back so nothing moves on
 *  the hidden home screen and a second OK opens nothing else. */
function onKey (e: KeyboardEvent): void {
	if (!cur) return;
	e.preventDefault();
	e.stopImmediatePropagation();
	if (e.type === 'keydown' && (e.keyCode === KEY.back || e.keyCode === KEY.escape)) fadeAway(cur.token);
}

function listen (z: Zoom, on: boolean): void {
	if (z.listening === on) return;
	z.listening = on;
	const f = on ? window.addEventListener : window.removeEventListener;
	f.call(window, 'keydown', onKey as EventListener, true);
	f.call(window, 'keyup', onKey as EventListener, true);
}

/** The focused tile on the home rows (or in the app drawer when it is open), or null when there is none to copy (quiet mode, move
 *  mode, another screen). */
function focusedBox (): HTMLElement | null {
	const body = document.body;
	if (body.classList.contains('hearth-quiet') || body.classList.contains('hearth-move')) return null;
	const drawn = document.querySelector('.drawer .tile--focused .tile__box') as HTMLElement | null;
	return drawn || document.querySelector('.rows .row--focused .tile--focused .tile__box') as HTMLElement | null;
}

/** Draws the copy at the tile and starts it growing. */
function show (z: Zoom, box: HTMLElement): void {
	const root = document.getElementById('root');
	if (cur !== z || !root || !box.parentNode) { clearLaunchZoom(); return; }
	const w = box.offsetWidth;
	const h = box.offsetHeight;
	const r = box.getBoundingClientRect();
	if (!w || !h || !r.width) { clearLaunchZoom(); return; }
	const left = layoutX(r.left);
	const top = layoutY(r.top);
	const drawn = {left, top, width: layoutX(r.right) - left, height: layoutY(r.bottom) - top};
	const cs = window.getComputedStyle(box);
	const corner = largestCorner(CORNERS.map((p) => cornerPx(cs.getPropertyValue(p), w, h)));
	const plan = zoomPlan(drawn, w, h, corner, LAYOUT.screenWidth, LAYOUT.screenHeight);
	const el = box.cloneNode(true) as HTMLElement;
	el.className = 'launchzoom';
	el.removeAttribute('style');          // the tile's own colour is in its computed style, copied below
	copyStyles(box, el);
	el.style.setProperty('opacity', '1');
	el.style.setProperty('position', 'absolute');
	el.style.left = `${plan.left}px`;
	el.style.top = `${plan.top}px`;
	el.style.width = `${plan.width}px`;
	el.style.height = `${plan.height}px`;
	el.style.removeProperty('-webkit-transition');
	el.style.removeProperty('transition');
	setTransform(el, zoomTransform(0, 0, plan.from));
	root.appendChild(el);
	z.el = el;
	z.plan = plan;
	void el.offsetWidth;          // the start is drawn first, so the change below is animated
	setTransform(el, zoomTransform(plan.x, plan.y, plan.scale));
}

/** Removes the layer after its last animation (shrink or fade). */
function endSoon (z: Zoom): void {
	listen(z, false);
	z.timers.push(window.setTimeout(() => { if (cur === z) clearLaunchZoom(); }, TVOS.launchMs + 60));
}

function fadeAway (token: number): void {
	const z = cur;
	if (!z || z.token !== token) return;
	if (!z.el) { clearLaunchZoom(); return; }
	z.el.style.opacity = '0';
	endSoon(z);
}

/** Starts the zoom from the focused home tile; returns a token for launchZoomFailed (0: nothing started). Call it after the launch
 *  request was sent. When OK pressed the tile down (P1, `.tile--pressed`), the copy starts once that press has shown. */
export function startLaunchZoom (): number {
	clearLaunchZoom();
	const box = focusedBox();
	if (!box) return 0;
	const tile = box.parentNode && box.parentNode.parentNode as HTMLElement | null;
	const pressed = !!tile && !!tile.classList && tile.classList.contains('tile--pressed');
	const z: Zoom = {token: ++seq, el: null, plan: null, timers: [], listening: false};
	cur = z;
	listen(z, true);
	if (pressed) z.timers.push(window.setTimeout(() => show(z, box), TVOS.pressMs));
	else show(z, box);
	z.timers.push(window.setTimeout(() => fadeAway(z.token), HOLD_MAX_MS));
	return z.token;
}

/** The launch was refused: the layer shrinks back to the tile, fades and goes (the caller shows its error message). */
export function launchZoomFailed (token: number): void {
	const z = cur;
	if (!token || !z || z.token !== token) return;
	if (!z.el || !z.plan) { clearLaunchZoom(); return; }
	setTransform(z.el, zoomTransform(0, 0, z.plan.from));
	z.el.style.opacity = '0';
	endSoon(z);
}

/** Removes the layer at once (Hearth went to the background or came back to the front). Safe to call any time. */
export function clearLaunchZoom (): void {
	const z = cur;
	if (!z) return;
	cur = null;
	for (const t of z.timers) window.clearTimeout(t);
	listen(z, false);
	if (z.el && z.el.parentNode) z.el.parentNode.removeChild(z.el);
	z.el = null;
}

/** Whether a zoom layer is up (for tests and logs). */
export function launchZoomOn (): boolean { return cur !== null; }
