// Control Center (tvOS look P5): switching the TV off and the sleep timer. Every call resolves to an outcome and never throws,
// so a refusal becomes a toast. Not tried on a TV yet: see the notes in controlcenter.ts.

import {exec} from './apps';
import {isWebOS, lunaCall} from './luna';
import {log} from './log';
import {cleanSleep, sleepStartCommand, POWER_OFF_SH, SLEEP_READ_COMMAND, SLEEP_STOP_COMMAND, type SleepState} from './controlcenter';

export interface PowerOutcome {ok: boolean; detail: string}

const why = (e: unknown): string => String(e && (e as Error).message ? (e as Error).message : e || 'unknown').slice(0, 80);

/** Switches the TV off (standby). Root first (the same powerOff the screen saver's watcher sends), then the call straight from
 *  the page (may be refused to an app that is not LG's). A root call that fails or times out always goes on to the page call:
 *  a timeout alone does not prove the TV went off (a busy Homebrew service times out too), and if it did go off, the page
 *  call's failure message is never seen. */
export function turnOffTv (): Promise<PowerOutcome> {
	if (!isWebOS()) return Promise.resolve({ok: false, detail: 'not a TV'});
	log('control center: turning the TV off');
	const direct = (first: string): Promise<PowerOutcome> => lunaCall('luna://com.webos.service.tvpower/power/powerOff', {reason: 'remoteKey'}, 5000).then(
		(): PowerOutcome => ({ok: true, detail: ''}),
		(e): PowerOutcome => { log(`control center: powerOff refused (${first}; page: ${why(e)})`); return {ok: false, detail: why(e)}; });
	return exec(POWER_OFF_SH, 8000).then(
		(out) => (/^off/.test(out.trim()) ? {ok: true, detail: ''} : direct(out.trim().slice(0, 80))),
		(e) => direct(why(e)));
}

const STORE = 'hearth-sleep-v1';

/** The timer Hearth set, if its time is not up. */
export function readSleep (now = Date.now()): SleepState | null {
	try { return cleanSleep(JSON.parse(localStorage.getItem(STORE) || 'null'), now); } catch { return null; }
}

function writeSleep (s: SleepState | null): void {
	try { if (s) localStorage.setItem(STORE, JSON.stringify(s)); else localStorage.removeItem(STORE); } catch { /* the timer still runs, Hearth only forgets it */ }
}

/** Sets the timer to `minutes` (0 = off). Needs root: the job runs on the TV, so it keeps going while Hearth is in the background.
 *  Resolves with the state now in force (null = off) and whether the change worked. */
export function setSleep (minutes: number): Promise<{ok: boolean; state: SleepState | null; detail: string}> {
	if (!isWebOS()) return Promise.resolve({ok: false, state: readSleep(), detail: 'not a TV'});
	if (minutes <= 0) {
		return exec(SLEEP_STOP_COMMAND, 6000).then(
			() => { writeSleep(null); log('control center: sleep timer off'); return {ok: true, state: null, detail: ''}; },
			(e) => ({ok: false, state: readSleep(), detail: why(e)}));
	}
	const id = `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
	const state: SleepState = {id, step: minutes, end: Date.now() + minutes * 60000};
	return exec(sleepStartCommand(id, minutes * 60), 8000).then(
		(out) => {
			if (!/started/.test(out)) return {ok: false, state: readSleep(), detail: out.trim().slice(0, 80)};
			writeSleep(state);
			log(`control center: sleep timer ${minutes} min`);
			return {ok: true, state, detail: ''};
		},
		(e) => ({ok: false, state: readSleep(), detail: why(e)}));
}

/** The remembered timer, checked against the TV: a job that ended (the TV was switched off meanwhile, or restarted) is forgotten. */
export function checkSleep (): Promise<SleepState | null> {
	const s = readSleep();
	if (!s || !isWebOS()) return Promise.resolve(s);
	return exec(SLEEP_READ_COMMAND, 5000).then((out) => {
		if (out.trim() === s.id) return s;
		writeSleep(null);
		return null;
	}, () => s);
}
