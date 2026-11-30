// Quick Panel: Ember's quick settings as a small overlay app, drawn over whatever is playing. Open it from a remote button
// (Ember → Settings → System → Remote control → additional buttons → open an app). Opening it again, or Back, closes it.
// The TV calls are Ember's own (src/lib). Rooted TVs only.

import {pictureChoices, soundChoices} from '../src/lib/quicksettings';
import {readPicture, readSound, screenOff, setPicture, setSound} from '../src/lib/quicksettingstv';
import {nextSleepStep, sleepLeft, type SleepState} from '../src/lib/controlcenter';
import {checkSleep, readSleep, setSleep, turnOffTv} from '../src/lib/tvpower';

/** The panel goes by itself after this long without a button, so it is never left over a film. */
const IDLE_MS = 30000;

const MODES: Record<string, string> = {standard: 'Standard', cinema: 'Cinema', game: 'Game', vivid: 'Vivid', sports: 'Sports', eco: 'Eco', expert1: 'Expert (bright room)', expert2: 'Expert (dark room)',
	hdrStandard: 'HDR Standard', hdrCinema: 'HDR Cinema', hdrGame: 'HDR Game', hdrVivid: 'HDR Vivid', hdrFilmMaker: 'HDR Filmmaker',
	hdrCinemaBright: 'HDR Cinema Bright', hdrEco: 'HDR Eco', hdrPersonalized: 'HDR Personalised', personalized: 'Personalised', normal: 'Standard', filmMaker: 'Filmmaker', dolbyHdrStandard: 'Dolby Standard',
	dolbyHdrCinema: 'Dolby Cinema', dolbyHdrCinemaBright: 'Dolby Cinema Bright', dolbyHdrGame: 'Dolby Game', dolbyHdrVivid: 'Dolby Vivid'};
const OUTPUTS: Record<string, string> = {tv_speaker: 'TV speakers', external_arc: 'HDMI ARC', external_optical: 'Optical', bt_soundbar: 'Bluetooth', headphone: 'Headphones', tv_external_speaker: 'TV + external speaker'};

type View = 'main' | 'picture' | 'sound';
interface Row {label: string; value?: string; pick: () => void}

let view: View = 'main';
let at = 0;
let picture = '';
let sound = '';
let pictureRead = false;   // "Choose" only once the TV has answered without a value, so it does not flash on open
let soundRead = false;
let modes: string[] = [];
let outputs: string[] = [];
let sleep: SleepState | null = readSleep();
let note = '';
let confirm = false;
let busy = false;          // a change is on its way: the panel must not close under it
let idle = 0;

const close = (): void => window.close();

function arm (): void {
	window.clearTimeout(idle);
	idle = window.setTimeout(() => { if (busy) arm(); else close(); }, IDLE_MS);
}

/** Runs one change on the TV and says so when it did not work. */
function change (work: Promise<boolean>, failed: string | (() => string), then?: () => void): void {
	busy = true;
	note = 'Working…';
	draw();
	work.then((ok) => {
		busy = false;
		note = ok ? '' : typeof failed === 'string' ? failed : failed();
		if (ok && then) then();
		draw();
	});
}

function open (list: View, current: number): void { view = list; at = Math.max(0, current); note = ''; }

function rows (): Row[] {
	if (view === 'picture') {
		return pictureChoices(picture, modes).map((id) => ({label: MODES[id] || id, value: id === picture ? '•' : '',
			pick: () => { open('main', 1); let why = 'The picture mode could not be changed.';
				change(setPicture(id).then((r) => { if (r === 'gallery') why = 'The TV locks the picture mode while in Gallery.'; return r === 'ok'; }), () => why, () => { picture = id; }); }}));
	}
	if (view === 'sound') {
		return soundChoices(sound, outputs).map((id) => ({label: OUTPUTS[id] || id, value: id === sound ? '•' : '',
			pick: () => { open('main', 2); change(setSound(id).then((r) => { if (r.current) sound = r.current; return r.ok; }), 'The TV did not switch. Check that the device is connected and switched on.'); }}));
	}
	const left = sleepLeft(sleep, Date.now());
	return [
		{label: 'Screen off', pick: () => change(screenOff(), 'The screen did not turn off (root needed).', close)},
		{label: 'Picture', value: MODES[picture] || picture || (pictureRead ? 'Choose' : ''), pick: () => open('picture', pictureChoices(picture, modes).indexOf(picture))},
		{label: 'Sound', value: OUTPUTS[sound] || sound || (soundRead ? 'Choose' : ''), pick: () => open('sound', soundChoices(sound, outputs).indexOf(sound))},
		{label: 'Sleep timer', value: left ? `${left} min` : 'Off',
			pick: () => change(setSleep(nextSleepStep(sleep ? sleep.step : 0)).then((r) => { sleep = r.state; return r.ok; }), 'The sleep timer could not be changed (root needed).')},
		{label: 'Turn off TV', value: confirm ? 'Press OK again' : '',
			pick: () => { if (!confirm) { confirm = true; return; } confirm = false; change(turnOffTv().then((r) => r.ok), 'The TV did not turn off.'); }}
	];
}

const text = (tag: string, className: string, content: string): HTMLElement => {
	const el = document.createElement(tag);
	el.className = className;
	el.textContent = content;
	return el;
};

function draw (): void {
	const panel = text('div', 'panel', '');
	panel.appendChild(text('div', 'title', view === 'picture' ? 'Picture' : view === 'sound' ? 'Sound' : 'Quick settings'));
	rows().forEach((row, i) => {
		const el = text('div', i === at ? 'row on' : 'row', '');
		el.appendChild(text('span', '', row.label));
		el.appendChild(text('span', 'value', row.value || ''));
		el.onmousemove = () => { arm(); if (at !== i) { at = i; confirm = false; draw(); } };
		el.onclick = () => { arm(); press(i); };
		panel.appendChild(el);
	});
	panel.appendChild(text('div', 'note', note || (view === 'main' ? 'Back closes.' : 'OK chooses. Back returns.')));
	const root = document.getElementById('root')!;
	root.textContent = '';
	root.appendChild(panel);
}

function press (i: number): void {
	if (busy) return;          // one change at a time
	at = i;
	note = '';
	rows()[i].pick();
	draw();
}

document.addEventListener('keydown', (e) => {
	const k = e.keyCode;
	if (k !== 38 && k !== 40 && k !== 13 && k !== 461) return;
	e.preventDefault();
	arm();
	if (k === 461) {
		if (view === 'main') { if (!busy) close(); return; }
		open('main', view === 'picture' ? 1 : 2);
	} else if (k === 13) {
		if (!e.repeat) press(at);
		return;
	} else {
		at = Math.max(0, Math.min(rows().length - 1, at + (k === 38 ? -1 : 1)));
		confirm = false;
	}
	draw();
});

function refresh (): void {
	readPicture().then((s) => { pictureRead = true; if (s) { picture = s.mode; modes = s.modes; } draw(); });
	readSound().then((s) => { soundRead = true; sound = s.current; outputs = s.offered; draw(); });
	checkSleep().then((s) => { sleep = s; draw(); });
}

// The button pressed again: closes a panel that is showing; one the TV kept hidden in memory comes back up fresh instead
document.addEventListener('webOSRelaunch', () => {
	if (!document.hidden) { if (!busy) close(); return; }
	view = 'main'; at = 0; note = ''; confirm = false;
	arm();
	draw();
	refresh();
	const system = (window as unknown as {PalmSystem?: {activate?: () => void}}).PalmSystem;
	if (system && system.activate) system.activate();
});

draw();
arm();
refresh();
