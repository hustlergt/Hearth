// Check and notify: with the switch on, Ember reads its update list about once a day while it is on screen and says so once
// for each newer version. It never installs: that stays a press in the Check for updates screen.

import {checkUpdates} from './updates';
import {newerThan} from './updatecore';
import {EMBER_VERSION} from '../config/version';

const KEY = 'ember-update-notice';
const DAY_MS = 24 * 60 * 60 * 1000;

interface Seen {
	/** when the list was last read */
	at: number;
	/** the newest version already announced */
	version: string;
}

function read (): Seen {
	try {
		const s = JSON.parse(localStorage.getItem(KEY) || '');
		return {at: typeof s.at === 'number' ? s.at : 0, version: typeof s.version === 'string' ? s.version : ''};
	} catch { return {at: 0, version: ''}; }
}

/** A day has passed since the list was last read (or the TV's clock went back). */
export function checkDue (now: number): boolean {
	const {at} = read();
	return now - at >= DAY_MS || now < at;
}

/** Reads the list; resolves to a newer version not yet announced, else ''. When Ember left the screen meanwhile, nothing is
 *  noted, so the next look asks again; so does a failed read. */
export function findNewVersion (onScreen: () => boolean, current: string = EMBER_VERSION): Promise<string> {
	return checkUpdates().then((result) => {
		if (!result.ok || !onScreen()) return '';
		const newest = newerThan(current, result.entries)[0];
		const seen = read();
		const fresh = newest && newest.version !== seen.version ? newest.version : '';
		try { localStorage.setItem(KEY, JSON.stringify({at: Date.now(), version: fresh || seen.version})); } catch { /* no room: asked again later */ }
		return fresh;
	});
}
