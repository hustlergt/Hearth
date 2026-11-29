// The Ember splash at power-on. When the TV is switched on, webOS (bootd, through LG's start-up cover) opens Ember with
// {"reason":"remoteKey"} (or localKey / micomPower; seen in /var/log/bootd.log on webOS 11). LG's cover stays on top until about
// 2.2 s after Ember's window is up, so a splash that ends with Ember's first frame is never seen. This holds the splash over the home
// screen until about a second after the cover lifts, then fades it (opacity only). Any key fades it at once.
// Ember's own launches (Home button, SAM stand-in, Keep ready) pass empty params, so an ordinary Home press never shows it.
// Plain DOM, not a Preact component: showing and hiding it must not redraw the app.

import {log} from './log';

export const POWER_ON_REASONS: readonly string[] = ['remoteKey', 'localKey', 'micomPower'];

/** How long the splash stays after it is shown, before it fades. A fresh page start runs about 1 s after the launch; a relaunch
 *  (Ember kept in memory) fires at the launch itself, about 4 s before the cover lifts. Both aim at about 1 s past the cover. */
export const HOLD_START_MS = 3500;
export const HOLD_RELAUNCH_MS = 5000;
export const FADE_MS = 450;

/** The power-on reason in launch params (a JSON string or an object), or null when this launch is not a power-on. */
export function powerOnReason (params: unknown): string | null {
	let p: unknown = params;
	if (typeof p === 'string') {
		if (!p || p === '{}') return null;
		try { p = JSON.parse(p); } catch { return null; }
	}
	if (!p || typeof p !== 'object') return null;
	const r = (p as {reason?: unknown}).reason;
	return typeof r === 'string' && POWER_ON_REASONS.indexOf(r) !== -1 ? r : null;
}

/** The params of the launch that started this page. */
export function startParams (): unknown {
	try {
		const ps = (window as unknown as {PalmSystem?: {launchParams?: string}}).PalmSystem;
		return ps && ps.launchParams ? ps.launchParams : null;
	} catch { return null; }
}

let el: HTMLElement | null = null;
let holdTimer = 0;
let endTimer = 0;
let shownAt = 0;

function onKey (): void { fade('key'); }

function fade (why: string): void {
	if (!el || el.classList.contains('poweron-splash--out')) return;
	window.clearTimeout(holdTimer);
	window.removeEventListener('keydown', onKey, true);
	el.classList.add('poweron-splash--out');
	log(`power-on splash: fading (${why}) after ${Math.round(performance.now() - shownAt)} ms`);
	const gone = el;
	endTimer = window.setTimeout(() => { if (gone.parentNode) gone.parentNode.removeChild(gone); if (el === gone) el = null; }, FADE_MS + 50);
}

/** Shows the splash (or starts its time again if it is already up). `relaunch`: Ember was already running. */
export function showPowerOnSplash (reason: string, relaunch: boolean): void {
	if (typeof document === 'undefined' || !document.body) return;
	window.clearTimeout(holdTimer);
	window.clearTimeout(endTimer);
	if (!el) {
		el = document.createElement('div');
		el.className = 'poweron-splash';
		document.body.appendChild(el);
	} else el.classList.remove('poweron-splash--out');
	shownAt = performance.now();
	window.removeEventListener('keydown', onKey, true);
	window.addEventListener('keydown', onKey, true);          // a key fades it at once (the key still reaches the app)
	const hold = relaunch ? HOLD_RELAUNCH_MS : HOLD_START_MS;
	holdTimer = window.setTimeout(() => fade('time'), hold);
	log(`power-on splash: shown (${reason}, ${relaunch ? 'relaunch' : 'page start'}), fading in ${hold} ms`);
}

/** Whether the splash is up (for tests and logs). */
export function powerOnSplashOn (): boolean { return el !== null; }
