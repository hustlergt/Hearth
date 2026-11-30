// Four helper scripts the app writes to a rooted TV have no version file of their own: the Keep ready watcher, the power-on
// check, the boot guard and the Home app check. Each carries SCRIPT_MARK in its second line. At the start the app looks, for each
// one that is installed (its start-up link exists), whether the installed copy has the mark of this build; when it has not,
// the copy is written again: aside, checked, then moved into place in one step, so the old copy works until the new one is
// complete (the power-on check runs at boot and must never be missing or half-written). A feature that is off (no link) is never touched.
// Pure (no bundled files), so a node test can run it. The part that runs it is scriptsync.ts.

import {writeFileCommands, type InstallStep} from './homehookcmd';
import {KEEP_DIR, KEEP_LINK} from './keepreadycmd';
import {POWER_ON_DIR, POWER_ON_LINK} from './poweroncmd';
import {GUARD_LINK, GUARD_SCRIPT} from './bootguardsh';
import {HOME_APP_DIR, HOME_APP_LINK} from './homeappcmd';

/** Bump this (here and in the second line of the four scripts) when any of them changes; test-scriptsync.mjs checks they agree. */
export const SCRIPT_MARK = 'launcher-script-v3';
const TEMP = '.ember-new';

export interface SyncTarget {name: string; path: string; link: string}
export const SYNC_TARGETS: SyncTarget[] = [
	{name: 'keepready', path: `${KEEP_DIR}/keepready.sh`, link: KEEP_LINK},
	{name: 'poweron', path: `${POWER_ON_DIR}/guard.sh`, link: POWER_ON_LINK},
	{name: 'bootguard', path: GUARD_SCRIPT, link: GUARD_LINK},
	{name: 'homeapp', path: `${HOME_APP_DIR}/guard.sh`, link: HOME_APP_LINK}
];

/** Prints `stale` when the feature is installed (link and script there, no change of the feature half done) and the copy lacks the mark, else `ok`. */
export const staleCommand = (t: SyncTarget): string =>
	`if [ -f '${t.path}' ] && [ -e '${t.link}' ] && [ ! -e '${t.path}.hearth-new' ] && ! grep -q '${SCRIPT_MARK}' '${t.path}' 2>/dev/null; then echo stale; else echo ok; fi`;

/** Writes the new text next to the copy, checks it (not empty, has the mark, the shell accepts it) and moves it into place.
 *  The last command prints `synced`; on any failure it removes the temporary file, leaves the old copy and prints `failed`. */
export function syncSteps (t: SyncTarget, text: string): InstallStep[] {
	const tmp = t.path + TEMP;
	const write = writeFileCommands(tmp, text);
	return [
		{name: `clear ${t.name}`, command: `rm -f '${tmp}'`},
		...write.map((command, i) => ({name: write.length > 1 ? `write ${t.name} (${i + 1}/${write.length})` : `write ${t.name}`, command})),
		{name: `move ${t.name} into place`, command: `if [ -s '${tmp}' ] && grep -q '${SCRIPT_MARK}' '${tmp}' && sh -n '${tmp}' && chmod +x '${tmp}' && mv -f '${tmp}' '${t.path}'; then sync; echo synced; else rm -f '${tmp}'; echo failed; fi`}
	];
}
