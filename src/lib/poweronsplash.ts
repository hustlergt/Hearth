// The Ember splash at power-on. When the TV is switched on, LG's start-up cover (com.webos.app.cpcover) opens Ember and stays on top,
// drawing only the app's name and "Loading", until about 2.2 s after Ember's window is up (webOS 11, /var/log/messages). A splash
// that ends with Ember's first frame is therefore never seen. This one holds over the home screen until about a second after the
// cover lifts, then fades (opacity only). Any key fades it at once.
//
// How a power-on is told apart: the cover opens Ember with no launch params, and a web app may not ask the boot or power services
// (both answer "Denied"). On a rooted TV the system log says who opened Ember: SAM logs NL_APP_LAUNCH_BEGIN with caller_id. When the
// newest launch of Ember by another app came from the cover, a few seconds ago, the TV was just switched on (a full start or a wake
// from Quick Start+). Ember's own relaunches (the Keep ready request) are skipped. Launch params with a power-on reason, should a
// future firmware pass them, count too.
// Plain DOM, not a Preact component: showing and hiding it must not redraw the app.

import {log} from './log';

export const POWER_ON_REASONS: readonly string[] = ['remoteKey', 'localKey', 'micomPower'];
export const COVER_ID = 'com.webos.app.cpcover';
const SELF_ID = 'tld.my.customlauncher';

/** The cover lifts about 2.2 s after Ember's window shows; the splash fades this long after Ember's first frame (page start) or
 *  after the relaunch (Ember kept in memory, its window shows at once), about 1 s past the cover. */
export const AFTER_FRAME_MS = 3300;
export const FADE_MS = 450;
/** A launch by the cover counts only this soon (system uptime, s): at a full start the page asks about 5 s after the launch. */
export const RECENT_S = 25;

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

/** Root shell: the system uptime and the newest SAM launch of Ember by another app (its own relaunches left out). */
export const COVER_CHECK_COMMAND = `echo "up=$(cut -d' ' -f1 /proc/uptime)"; tail -n 800 /var/log/messages 2>/dev/null | grep -a NL_APP_LAUNCH_BEGIN | grep -a '"app_id":"${SELF_ID}"' | grep -a -v '"caller_id":"${SELF_ID}"' | tail -n 1`;

/** From the command's output: was Ember just opened by the start-up cover? */
export function coverLaunchedRecently (out: string): boolean {
	const up = /up=([0-9.]+)/.exec(out);
	const line = out.split('\n').filter((l) => l.indexOf('NL_APP_LAUNCH_BEGIN') !== -1).pop();
	if (!up || !line) return false;
	const at = /\[([0-9]+\.[0-9]+)\]/.exec(line);
	const caller = /"caller_id":"([^"]+)"/.exec(line);
	if (!at || !caller || caller[1] !== COVER_ID) return false;
	const age = parseFloat(up[1]) - parseFloat(at[1]);
	return age >= 0 && age <= RECENT_S;
}

let el: HTMLElement | null = null;
let holdTimer = 0;
let endTimer = 0;
let shownAt = 0;
let firstFrameAt = 0;

/** main.tsx notes when Ember drew its first frame (performance.now). */
export function noteFirstFrame (): void { if (!firstFrameAt) firstFrameAt = performance.now(); }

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

/** Shows the splash until AFTER_FRAME_MS past `anchor` (performance.now of Ember's first frame or of the relaunch), at least 600 ms. */
export function showPowerOnSplash (why: string, anchor: number): void {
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
	const hold = Math.max(600, anchor + AFTER_FRAME_MS - shownAt);
	holdTimer = window.setTimeout(() => fade('time'), hold);
	log(`power-on splash: shown (${why}), fading in ${Math.round(hold)} ms`);
}

/** Asks the root shell whether the cover just opened Ember and shows the splash if so. `exec` runs a root command (lib/apps). */
export function checkPowerOn (exec: (command: string, timeoutMs?: number) => Promise<string>, relaunch: boolean): void {
	const asked = performance.now();
	exec(COVER_CHECK_COMMAND, 4000).then((out) => {
		if (!coverLaunchedRecently(out)) return;
		showPowerOnSplash(relaunch ? 'cover, relaunch' : 'cover, page start', relaunch ? asked : (firstFrameAt || performance.now()));
	}, () => undefined);
}

/** Whether the splash is up (for tests and logs). */
export function powerOnSplashOn (): boolean { return el !== null; }
