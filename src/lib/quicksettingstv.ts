// The quick settings' calls (root, through the Homebrew Channel). Each resolves and never throws.

import {exec} from './apps';
import {log} from './log';
import {pictureChoices, READ_MODES, READ_OUTPUTS, READ_PICTURE, READ_ROUTE, READ_ROUTE_OLD, READ_SOUND, SCREEN_OFF_COMMAND, readValuesReply, readPictureReply, readRouteReply, readSoundReply, reply, setPictureCommand, setSoundCommands, type PictureState} from './quicksettings';

const run = (command: string): Promise<string> => exec(command, 6000).then((out) => out, () => '');

const done = (what: string) => (out: string): boolean => {
	const ok = !!reply(out);
	log(`quick settings: ${what} ${ok ? 'ok' : 'failed'}`);
	return ok;
};

export const readPicture = (): Promise<PictureState | null> => run(READ_PICTURE).then(readPictureReply).then(
	(state) => (state ? run(READ_MODES).then((out): PictureState => ({...state, modes: readValuesReply(out)})) : state));
export const readSound = (): Promise<{current: string; offered: string[]}> => run(READ_SOUND).then(readSoundReply).then(
	(current) => run(READ_OUTPUTS).then((out) => ({current, offered: readValuesReply(out)})));
export const screenOff = (): Promise<boolean> => run(SCREEN_OFF_COMMAND).then(done('screenoff'));

/** Reads first, so the mode is written for the input and video format playing now. */
export type PictureResult = 'ok' | 'gallery' | 'failed';

export function setPicture (mode: string): Promise<PictureResult> {
	return readPicture().then((now) => {
		if (now && now.dimension && now.dimension.input === 'gallery') return 'gallery';          // locked by the TV while in Gallery
		// a list opened before the TV had answered may offer another signal's modes: those are not written
		const command = now && pictureChoices(now.mode, now.modes).indexOf(mode) !== -1 ? setPictureCommand(mode, now.dimension) : null;
		return command ? run(command).then(done(`picture:${mode}`)).then((ok): PictureResult => (ok ? 'ok' : 'failed')) : 'failed';
	});
}

// Switching the sound, as Glasshouse does it: note the routing, set, then watch until it moves (about 1 to 3 s on the TVs they
// measured; given up after 4 s, where nothing answers on the new output). A TV can also fall back a little after that, so the
// setting is read once more before saying it worked.
export interface SoundTiming {poll: number; limit: number; settle: number}
const TIMING: SoundTiming = {poll: 400, limit: 4000, settle: 2000};

export interface SoundResult {ok: boolean; /** the output the TV ended up with ('' when it was refused) */ current: string}

const wait = (ms: number): Promise<void> => new Promise<void>((resolve) => { window.setTimeout(resolve, ms); });

const readRoute = (): Promise<string> => run(READ_ROUTE).then(readRouteReply).then((route) => route || run(READ_ROUTE_OLD).then(readRouteReply));

function moved (before: string, until: number, timing: SoundTiming): Promise<void> {
	return readRoute().then((now) => (now !== before || Date.now() >= until ? undefined : wait(timing.poll).then(() => moved(before, until, timing))));
}

export function setSound (id: string, timing: SoundTiming = TIMING): Promise<SoundResult> {
	const next = (commands: string[]): Promise<boolean> => (commands.length
		? run(commands[0]).then(done(`sound:${id}`)).then((ok) => ok || next(commands.slice(1)))
		: Promise.resolve(false));
	return readRoute().then((before) => next(setSoundCommands(id)).then((accepted) => {
		if (!accepted) return {ok: false, current: ''};
		return moved(before, Date.now() + timing.limit, timing)
			.then(() => wait(timing.settle))
			.then(() => run(READ_SOUND)).then(readSoundReply)
			.then((current) => {
				if (current && current !== id) log(`quick settings: sound:${id} fell back to ${current}`);
				return {ok: !current || current === id, current: current || id};
			});
	}));
}
