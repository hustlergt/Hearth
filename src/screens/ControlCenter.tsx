import {useCallback, useEffect, useRef, useState} from 'preact/hooks';
import {useKeys, type NavKey} from '../hooks/useKeys';
import {useOkPress} from '../hooks/useOkPress';
import {useClock} from '../hooks/useClock';
import {fullDate, timeParts, type TimeFormat} from '../lib/clock';
import type {WeatherView} from '../lib/weather';
import type {InputSource} from '../lib/inputs';
import type {SourceEdits} from '../lib/sourceicons';
import {inputTile} from '../lib/tiles';
import {gridMove, listMove, nextSleepStep, sleepEndText, sleepLeft, TILES, type SleepState, type TileId} from '../lib/controlcenter';
import {checkSleep, readSleep, setSleep, turnOffTv} from '../lib/tvpower';
import {WeatherGlyph} from '../components/Glyph';
import {t as tt} from '../i18n';

interface Props {
	format: TimeFormat;
	weather: WeatherView | null;
	/** the TV inputs (Ember itself left out) and the user's names for them */
	inputs: InputSource[];
	sourceEdits: SourceEdits;
	/** the app or input Ember opened last: shown on the Inputs tile when it is an input */
	lastOpened: string | null;
	onInput: (input: InputSource) => void;
	onSettings: () => void;
	onClose: () => void;
	onToast: (text: string, kind?: 'error') => void;
}

/** A sleep-timer change waits this long for the next OK, so stepping to 120 min starts one job on the TV, not four. */
const SLEEP_SETTLE_MS = 900;
/** "Press OK again" on Turn off TV lasts this long. */
const CONFIRM_MS = 5000;
/** Input rows that fit in the panel under the clock. */
const LIST_ROWS = 7;
/** Back slides the panel out first; this is the CSS transition's length (.cc__panel) */
const SLIDE_OUT_MS = 200;

// Inline stroke icons (currentColor: dark on the focused tile, light on the others).
const ICONS: Record<TileId, preact.JSX.Element> = {
	sleep: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
	inputs: <g><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M8 21h8M12 17v4M9 11h6M13 9l2 2-2 2" /></g>,
	power: <g><path d="M12 3v9" /><path d="M6.3 6.8a8 8 0 1 0 11.4 0" /></g>,
	settings: <g><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></g>
};

/** Control Center (tvOS look P5): a panel from the right with the time, and four tiles: Sleep timer, Inputs, Turn off TV and
 *  Ember Settings. ← → ↑ ↓ move, OK acts, Back closes (from the input list: back to the tiles). */
export function ControlCenter ({format, weather, inputs, sourceEdits, lastOpened, onInput, onSettings, onClose, onToast}: Props) {
	const now = useClock();
	const [shown, setShown] = useState(false);          // the slide-in: the panel is drawn off-screen first, then moved in
	const [index, setIndex] = useState(0);
	const [view, setView] = useState<'grid' | 'inputs'>('grid');
	const [row, setRow] = useState(0);
	const [sleep, setSleepState] = useState<SleepState | null>(() => readSleep());
	const [pending, setPending] = useState<number | null>(null);          // a step chosen but not sent yet
	const [confirm, setConfirm] = useState(false);
	const live = useRef(true);
	const settle = useRef(0);
	const confirmTimer = useRef(0);
	const closeTimer = useRef(0);
	const closing = useRef(false);
	const pendingRef = useRef<number | null>(null);
	pendingRef.current = pending;

	useEffect(() => {
		live.current = true;
		const frame = window.requestAnimationFrame(() => window.requestAnimationFrame(() => setShown(true)));
		checkSleep().then((s) => { if (live.current) setSleepState(s); });
		return () => {
			live.current = false;
			window.cancelAnimationFrame(frame);
			window.clearTimeout(confirmTimer.current);
			window.clearTimeout(closeTimer.current);
			// a step still waiting when the panel closes is sent now
			if (settle.current) { window.clearTimeout(settle.current); if (pendingRef.current !== null) applySleep(pendingRef.current); }
		};
	}, []);

	const applySleep = (step: number) => {
		settle.current = 0;
		setSleep(step).then((r) => {
			if (r.ok) onToast(step ? tt('cc.sleepSet', {time: sleepEndText(r.state ? r.state.end : Date.now() + step * 60000, format)}) : tt('cc.sleepOff'));
			else onToast(tt('cc.sleepFailed'), 'error');
			if (!live.current) return;
			setSleepState(r.state);
			setPending(null);
		});
	};

	// Back: the panel slides out (transform) and only then goes
	const slideOut = () => {
		if (closing.current) return;
		closing.current = true;
		setShown(false);
		closeTimer.current = window.setTimeout(onClose, SLIDE_OUT_MS);
	};

	const disarm = () => { window.clearTimeout(confirmTimer.current); setConfirm(false); };

	const act = (id: TileId) => {
		if (id !== 'power') disarm();
		if (id === 'sleep') {
			const from = pendingRef.current !== null ? pendingRef.current : sleep ? sleep.step : 0;
			const next = nextSleepStep(from);
			setPending(next);
			window.clearTimeout(settle.current);
			settle.current = window.setTimeout(() => applySleep(next), SLEEP_SETTLE_MS);
		} else if (id === 'inputs') {
			setRow(Math.max(0, inputs.map((i) => i.appId).indexOf(lastOpened || '')));
			setView('inputs');
		} else if (id === 'power') {
			if (!confirm) {
				setConfirm(true);
				window.clearTimeout(confirmTimer.current);
				confirmTimer.current = window.setTimeout(() => { if (live.current) setConfirm(false); }, CONFIRM_MS);
				return;
			}
			disarm();
			turnOffTv().then((r) => { if (!r.ok) onToast(tt('cc.powerFailed'), 'error'); });
		} else onSettings();
	};

	// Magic Remote. Moves, not enters: a pointer left lying on the panel must not take the highlight from the arrow keys. A list
	// longer than the panel scrolls with the highlight, so there the pointer only presses (hovering would slide the rows under it).
	const hoverTile = (i: number) => { if (closing.current || i === index) return; disarm(); setIndex(i); };
	const pressTile = (i: number) => { if (closing.current) return; setIndex(i); act(TILES[i]); };
	const hoverRow = (i: number) => { if (inputs.length <= LIST_ROWS && i !== row) setRow(i); };

	const handleKey = useCallback((key: NavKey): boolean => {
		if (closing.current || key === 'enter') return true;              // sliding out, or OK: useOkPress below (acts on release)
		if (view === 'inputs') {
			if (key === 'back') setView('grid');
			else if (key === 'up' || key === 'down') setRow((r) => listMove(r, inputs.length, key));
			return true;
		}
		if (key === 'back') { slideOut(); return true; }
		setIndex((i) => { const n = gridMove(i, key); if (n !== i) disarm(); return n; });
		return true;
	}, [view, inputs.length, onClose]);   // eslint-disable-line react-hooks/exhaustive-deps

	useKeys(handleKey);
	useOkPress({
		onPress: () => {
			if (closing.current) return;
			if (view === 'inputs') { const input = inputs[listMove(row, inputs.length, 'left')]; if (input) onInput(input); return; }
			act(TILES[index]);
		},
		onLongPress: () => undefined
	});

	const left = sleepLeft(sleep, Date.now());          // the clock's minute redraws the panel, which keeps this current
	const sleepValue = pending !== null ? (pending ? tt('cc.minutes', {n: pending}) : tt('cc.off')) : left ? tt('cc.minutes', {n: left}) : tt('cc.off');
	const current = inputs.filter((i) => i.appId === lastOpened)[0];
	const values: Record<TileId, string> = {
		sleep: sleepValue,
		inputs: current ? inputTile(current, sourceEdits).label : tt('cc.choose'),
		power: confirm ? tt('cc.pressAgain') : '',
		settings: tt('cc.settingsValue')
	};
	const {time, period} = timeParts(now, format);
	const first = Math.max(0, row - (LIST_ROWS - 1));          // a long input list scrolls with the highlight

	return (
		<div class="cc">
			<div class={`cc__dim${shown ? ' cc__dim--in' : ''}`} />
			<div class={`cc__panel${shown ? ' cc__panel--in' : ''}`} role="dialog" aria-label={tt('cc.title')}>
				<div class="cc__head">
					<div class="cc__time">{time}{period && <span class="cc__period">{period}</span>}</div>
					<div class="cc__date">{fullDate(now)}</div>
					{weather && <div class="cc__weather"><WeatherGlyph icon={weather.icon} /><span>{weather.main}</span></div>}
				</div>
				{view === 'grid' ? (
					<div class="cc__grid">
						{TILES.map((id, i) => (
							<div key={id} class={`cc__tile${i === index ? ' cc__tile--focused' : ''}${id === 'power' && confirm ? ' cc__tile--confirm' : ''}`}
								onMouseMove={() => hoverTile(i)} onClick={() => pressTile(i)}>
								<svg class="cc__icon" viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICONS[id]}</svg>
								<div class="cc__text">
									<div class="cc__label">{tt(`cc.${id}` as 'cc.sleep')}</div>
									{values[id] && <div class="cc__value">{values[id]}</div>}
								</div>
							</div>
						))}
					</div>
				) : (
					<div class="cc__list">
						{inputs.length === 0 && <div class="cc__empty">{tt('cc.noInputs')}</div>}
						{inputs.slice(first, first + LIST_ROWS).map((input, n) => { const i = first + n; return (
							<div key={input.appId} class={`cc__row${i === row ? ' cc__row--focused' : ''}${input.appId === lastOpened ? ' cc__row--current' : ''}`}
								onMouseMove={() => hoverRow(i)} onClick={() => { if (!closing.current) onInput(input); }}>
								<span class="cc__rowname">{inputTile(input, sourceEdits).label}</span>
								{!input.connected && <span class="cc__rownote">{tt('cc.notConnected')}</span>}
							</div>
						); })}
					</div>
				)}
				<div class="cc__foot">{view === 'grid' ? tt('cc.footer') : tt('cc.inputsFooter')}</div>
			</div>
		</div>
	);
}
