// Control Center (tvOS look P5, docs/tvos/PLAN.md): the panel's pure parts, testable on their own. What opens it, the 2 x 2
// grid's movement, the sleep timer's steps, and the shell text of the sleep timer job. See tvpower.ts for the calls and
// screens/ControlCenter.tsx for the panel.

import {writeFileCommands} from './homehookcmd';
import {timeParts, type TimeFormat} from './clock';

/** What opens the panel on the home screen (Settings → System → Open Control Center with). 'up': Up from the top row (from
 *  the transit board when it is shown, since Up from the top row goes there); the colours: that button on the remote. */
export type ControlTrigger = 'off' | 'up' | 'red' | 'green' | 'yellow' | 'blue';
export const CONTROL_TRIGGERS: readonly ControlTrigger[] = ['off', 'up', 'red', 'green', 'yellow', 'blue'];

/** The colour buttons' key codes in the TV's browser (webOS: red 403, green 404, yellow 405, blue 406). */
export const COLOR_CODES: Record<string, number> = {red: 403, green: 404, yellow: 405, blue: 406};

/** Does this key code open the panel for this trigger? (Up is handled in Home's own key handler, not here.) */
export function colorOpens (trigger: ControlTrigger, keyCode: number): boolean {
	return trigger in COLOR_CODES && COLOR_CODES[trigger] === keyCode;
}

// ----- the grid -----

export type GridKey = 'left' | 'right' | 'up' | 'down';

/** The tiles in reading order, three to a row: 0 1 2 / 3 4 5 / 6. */
export const TILES = ['sleep', 'screenoff', 'inputs', 'picture', 'sound', 'settings', 'power'] as const;
const COLUMNS = 3;
export type TileId = typeof TILES[number];

/** The next tile in the grid; the edges stop (no wrapping). Down into a shorter last row lands on its last tile. */
export function gridMove (index: number, key: GridKey): number {
	const col = index % COLUMNS;
	const row = Math.floor(index / COLUMNS);
	const last = TILES.length - 1;
	if (key === 'left') return col > 0 ? index - 1 : index;
	if (key === 'right') return col < COLUMNS - 1 && index < last ? index + 1 : index;
	if (key === 'up') return row > 0 ? index - COLUMNS : index;
	return row < Math.floor(last / COLUMNS) ? Math.min(index + COLUMNS, last) : index;
}

/** A list (the inputs): the next row, stopping at both ends. */
export function listMove (index: number, count: number, key: GridKey): number {
	if (count <= 0) return 0;
	if (key === 'up') return Math.max(0, index - 1);
	if (key === 'down') return Math.min(count - 1, index + 1);
	return Math.max(0, Math.min(count - 1, index));
}

// ----- sleep timer -----

/** Minutes; 0 = off. OK on the tile steps through them and back to off. */
export const SLEEP_STEPS: readonly number[] = [0, 30, 60, 90, 120];

/** The step after `current` (a running timer counts from the step it was set with). */
export function nextSleepStep (current: number): number {
	const i = SLEEP_STEPS.indexOf(current);
	return SLEEP_STEPS[(i + 1) % SLEEP_STEPS.length];
}

/** The running timer, as Ember remembers it: the id of the job on the TV, the step chosen and when the TV turns off. */
export interface SleepState {id: string; step: number; end: number}

/** Whole minutes left (rounded up); 0 when there is no timer or its time is up. */
export function sleepLeft (s: SleepState | null, now: number): number {
	if (!s || s.end <= now) return 0;
	return Math.ceil((s.end - now) / 60000);
}

/** The clock time a timer ends, in the user's 12 or 24 hour format ("23:40", "11:40 PM"). */
export function sleepEndText (end: number, format: TimeFormat): string {
	const p = timeParts(new Date(end), format);
	return p.period ? `${p.time} ${p.period}` : p.time;
}

/** A saved state, checked; null when unusable or over. */
export function cleanSleep (raw: unknown, now: number): SleepState | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;
	if (typeof r.id !== 'string' || !/^[0-9a-z-]{1,40}$/.test(r.id)) return null;
	if (typeof r.step !== 'number' || SLEEP_STEPS.indexOf(r.step) <= 0) return null;
	if (typeof r.end !== 'number' || r.end <= now || r.end > now + 121 * 60000) return null;
	return {id: r.id, step: r.step, end: r.end};
}

// The job on the TV (root, through the Homebrew Channel): a small script started with nohup, so it keeps counting when Ember is in
// the background or closed. It gives up when the id file names another timer (changed or cancelled) or when the TV reports
// standby, suspend or off (switched off meanwhile); any other state (on, screen saver, picture off for music, an empty or
// unknown reply) keeps it counting, so the timer is never dropped by a state it does not know. It checks every 15 s; the power-state reply is the same
// getPowerState the screen saver's power-off watcher reads, and the switch-off is the same powerOff call it makes.

export const SLEEP_DIR = '/tmp';
export const SLEEP_ID = `${SLEEP_DIR}/ember-sleep.id`;
export const SLEEP_SH = `${SLEEP_DIR}/ember-sleep.sh`;
const POWER = 'luna://com.webos.service.tvpower/power';

/** The command that switches the TV off (standby), as the screen saver's watcher does it: remoteKey first, then localKey. */
export const POWER_OFF_SH = `out=$(luna-send -n 1 ${POWER}/powerOff '{"reason":"remoteKey"}' 2>&1); case "$out" in *'"returnValue":true'*|*'"returnValue": true'*) echo off ;; `
	+ `*) out=$(luna-send -n 1 ${POWER}/powerOff '{"reason":"localKey"}' 2>&1); case "$out" in *'"returnValue":true'*|*'"returnValue": true'*) echo off ;; *) echo "failed: $out" ;; esac ;; esac`;

export const SLEEP_SCRIPT = `#!/bin/sh
# Ember sleep timer: $1 = timer id, $2 = seconds
F=${SLEEP_ID}
end=$(( $(date +%s) + $2 ))
while [ "$(date +%s)" -lt "$end" ]; do
  sleep 15
  [ "$(cat $F 2>/dev/null)" = "$1" ] || exit 0
  st=$(luna-send -n 1 ${POWER}/getPowerState '{}' 2>/dev/null | tr -d '\\n')
  case "$st" in
    *[Ss]tandby*|*[Ss]uspend*|*'Power Off'*|*'"state":"Off"'*|*'"state": "Off"'*) rm -f $F; exit 0 ;;
    *) ;;
  esac
done
[ "$(cat $F 2>/dev/null)" = "$1" ] || exit 0
rm -f $F
${POWER_OFF_SH}
`;

/** Writes the script and starts the job for `seconds`; any earlier timer stops (its id no longer matches). Prints "started". */
export function sleepStartCommand (id: string, seconds: number): string {
	const secs = Math.max(1, Math.round(seconds));
	return writeFileCommands(SLEEP_SH, SLEEP_SCRIPT)
		.concat(`echo '${id}' > ${SLEEP_ID}`, `(nohup sh ${SLEEP_SH} '${id}' ${secs} >/dev/null 2>&1 </dev/null &)`, 'echo started')
		.join('; ');
}

/** Stops any timer (the job sees its id gone and ends). */
export const SLEEP_STOP_COMMAND = `rm -f ${SLEEP_ID}; echo stopped`;

/** Prints the running timer's id, or nothing. */
export const SLEEP_READ_COMMAND = `cat ${SLEEP_ID} 2>/dev/null; true`;
