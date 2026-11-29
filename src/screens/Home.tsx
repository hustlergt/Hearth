import {log} from '../lib/log';
import {useCallback, useEffect, useMemo, useRef, useState} from 'preact/hooks';
import {Clock} from '../components/Clock';
import {Row} from '../components/Row';
import type {TileModel} from '../components/Tile';
import {useKeys, type NavKey} from '../hooks/useKeys';
import {useOkPress} from '../hooks/useOkPress';
import {useClock} from '../hooks/useClock';
import type {TimeFormat} from '../lib/clock';
import {clampPosition, favouriteSizes, favouriteSplit, initialPosition, movePosition, positionOf, rowOffsets, splitRows, type RowsPosition} from '../lib/rows';
import {labelColorValue} from '../lib/clockcolor';
import {fontFamily, type ClockFont} from '../lib/clockfont';
import {initialStepState, stepDecision, type ScrollSpeed} from '../lib/scrollspeed';
import {isMonoStyle, type ClockConfig, type LabelMode, type LookPreset} from '../lib/storage';
import {tileBox} from '../lib/tileshape';
import type {WeatherView} from '../lib/weather';
import {FONT, LAYOUT, THEMES, TVOS} from '../theme/tokens';
import {varScope} from '../lib/cssvars';
import {moveGroup, movesFor} from '../lib/tileorder';
import {createPointerGuard} from '../lib/pointerguard';
import {t as tt} from '../i18n';
import {TransitWidget, transitSwitchable} from '../components/TransitWidget';
import {TRANSIT_ENABLED} from '../config/features';
import type {TransitConfig, TransitStation} from '../lib/transitconfig';
import type {ThemeName} from '../theme/tokens';

export interface Appearance {
	/** icon size, % of the standard size */
	iconScale: number;
	/** icon opacity, % */
	iconOpacity: number;
	/** colour of the names under the icons ('theme' = the theme's own) */
	labelColor: string;
	labelFont: string;
	labelSize: number;
	labelWeight: number;
	scrollSpeed: ScrollSpeed;
	/** space between the icons, % of the standard */
	iconGap: number;
	/** icon shape id (see lib/tileshape.ts) */
	tileShape: string;
	iconStyle: string;
	/** quiet mode: seconds without a key before the apps hide (0 = off) */
	quietSec: number;
	/** quiet mode: seconds after the apps hide before the screen dims (0 = off) */
	quietDimSec: number;
	/** quiet mode dim strength, % darkness (10-80) */
	quietDimLevel: number;
	/** OLED shift on */
	oledShift: boolean;
	/** px at 1080p */
	sideMargin: number;
	bottomMargin: number;
	/** margins of the favourites row (used while favourites exist) */
	favSideMargin: number;
	favBottomMargin: number;
	/** app names: all, the focused tile's only (the others keep their space), or none */
	labelMode: LabelMode;
	/** the look preset (tvOS: the OK press-down on the focused tile, see pressTile) */
	look: LookPreset;
	/** 1 or 2 rows of apps */
	rows: number;
	clock: ClockConfig;
}

interface Props {
	/** the tiles: apps, then any chosen inputs, then LG Home and Settings (in one row, or split over two) */
	items: TileModel[];
	/** tile keys marked as favourites: when any is on the row, only they show until Down opens the row of all the others */
	favourites?: string[];
	timeFormat: TimeFormat;
	appearance: Appearance;
	active: boolean;
	/** tvOS look: hide the home screen (set) or keep it visible, dimmed by an overlay (unset: hidden whenever not `active`, as in Classic) */
	away?: boolean;
	/** another screen (Settings) is drawn over the home screen: the transit board stops moving but keeps its data fresh */
	covered?: boolean;
	/** the launcher is in the background: stop the clock ticking */
	paused?: boolean;
	onActivate: (item: TileModel) => void;
	/** OK held on a tile */
	onLongPress?: (item: TileModel) => void;
	/** Down pressed on the bottom row (opens the app drawer) */
	onDrawer?: () => void;
	/** Back pressed on the home screen (opens the Recent apps panel) */
	onBack: () => void;
	/** counts up each time the launcher is brought to the front (Home pressed): the highlight goes back to the first tile */
	wake?: number;
	/** the tile to highlight on a wake instead of the first (Settings -> Look -> When Home is pressed: the last app opened) */
	homeKey?: string | null;
	/** put the highlight on the tile with this key (after it was moved); `seq` changes for each request */
	focus?: {key: string; seq: number};
	/** the weather line under the date, when it is on and known */
	weather?: WeatherView | null;
	/** 2.0.3 T2 move mode (on while set): `picked` is the key of the tile picked up, or null when none is */
	moveMode?: {picked: string | null} | null;
	/** keys of the apps and inputs in their saved order (the tiles that can be moved) */
	tileKeys?: string[];
	onMovePick?: (key: string | null) => void;
	onMoveStep?: (key: string, dir: 'left' | 'right') => void;
	onMoveExit?: () => void;
	/** the transit departure board, when it is on (null: off) */
	transit?: TransitConfig | null;
	/** the colour theme ('Follow theme' colours of the board) */
	theme?: ThemeName;
	/** a default stop's id was looked up */
	onTransitStation?: (which: 1 | 2, station: TransitStation) => void;
	/** tvOS look P5: set when Up opens the Control Center (Up from the top row, or from the transit board when it can take the highlight) */
	onControl?: () => void;
}

/** OLED shift: the offset (px at 1080p) of the clock and the apps, changed once a minute through a small cycle. null = off. */
const SHIFT_STEPS = [{x: 0, y: 0}, {x: 4, y: 2}, {x: 8, y: 0}, {x: 4, y: -2}, {x: 0, y: -4}, {x: -4, y: -2}, {x: -8, y: 0}, {x: -4, y: 2}];
export const SHIFT_EVERY_MS = 60000;
function useShift (on: boolean): {x: number; y: number} | null {
	const [i, setI] = useState(0);
	useEffect(() => {
		if (!on) return undefined;
		const timer = window.setInterval(() => setI((n) => (n + 1) % SHIFT_STEPS.length), SHIFT_EVERY_MS);
		return () => window.clearInterval(timer);
	}, [on]);
	return on ? SHIFT_STEPS[i] : null;
}

/** The home screen: a clock and the tiles along the bottom, in one row or two.
 *  Left/Right move along a row, Up/Down change row (two rows), OK opens, holding OK opens the app's menu.
 *  Back opens the Recent apps panel. */
export function Home ({items: allItems, favourites, timeFormat, appearance, active, away, covered, paused, onActivate, onLongPress, onDrawer, onBack, wake, homeKey, focus, weather, moveMode, tileKeys, onMovePick, onMoveStep, onMoveExit, transit, theme, onTransitStation, onControl}: Props) {
	const now = useClock(paused);
	const controlRef = useRef(onControl);
	controlRef.current = onControl;
	const [position, setPosition] = useState<RowsPosition>(initialPosition);
	// Favourites: with any chosen, the first row holds them alone; Down brings up a second row with everything else, Up hides it again.
	const favList = favourites || [];
	const favSig = favList.join('|');
	const split = useMemo(() => favouriteSplit(allItems, (item) => item.key, favList), [allItems, favSig]);       // eslint-disable-line react-hooks/exhaustive-deps
	const items = split.list;
	const favN = split.favourites;
	const [open, setOpen] = useState(false);
	const everOpen = useRef(false);
	const sizes = favN ? favouriteSizes(favN, items.length, open) : splitRows(items.length, appearance.rows);
	const offsets = rowOffsets(sizes);
	const at = clampPosition(sizes, position);
	const selectedItem = items[offsets[at.row] + at.cols[at.row]];
	const sizeKey = sizes.join(',') + ':' + favN + ':' + items.length;
	const openRef = useRef(false);
	const rowRef = useRef(0);
	openRef.current = open;
	if (open) everOpen.current = true;
	rowRef.current = at.row;
	const posRef = useRef(position);
	posRef.current = position;
	const drawerCall = useRef(onDrawer);
	drawerCall.current = onDrawer;
	const quietRef = useRef(false);                       // true while the apps are hidden and for the key press that woke them
	const [quiet, setQuiet] = useState(false);
	const [dimmed, setDimmed] = useState(false);
	const stepRef = useRef(initialStepState());
	const speedRef = useRef(appearance.scrollSpeed);
	speedRef.current = appearance.scrollSpeed;
	const shift = useShift(appearance.oledShift && !paused);
	// The transit board can take the highlight (↑ from the top row of apps) when it has two locations taking turns: OK then
	// switches location and starts the wait again; ↓ or Back gives the highlight back to the apps.
	const switchable = TRANSIT_ENABLED && transitSwitchable(transit);
	const [boardFocus, setBoardFocus] = useState(false);
	const [boardToggle, setBoardToggle] = useState(0);
	const boardRef = useRef(false);
	boardRef.current = boardFocus && switchable;
	const switchRef = useRef(switchable);
	switchRef.current = switchable;
	useEffect(() => { if (!switchable && boardFocus) setBoardFocus(false); }, [switchable]);          // eslint-disable-line react-hooks/exhaustive-deps
	// OK on the board switches location. Pointing at it and pressing OK may arrive as a click and as an OK key both:
	// presses closer together than this count once.
	const lastBoardSwitch = useRef(0);
	const switchBoard = () => {
		const now = Date.now();
		if (now - lastBoardSwitch.current < 400) return;
		lastBoardSwitch.current = now;
		setBoardToggle((n) => n + 1);
	};
	// the Magic Remote pointer on the board gives it the highlight, as ↑ from the top row does
	const boardPointerOver = () => { if (switchRef.current && !moveRef.current && !quietRef.current) setBoardFocus(true); };
	const boardPointerPress = () => {
		if (!switchRef.current || moveRef.current || quietRef.current) return;
		setBoardFocus(true);
		switchBoard();
	};
	const moveRef = useRef(moveMode);                     // move mode: the key handler is registered once, so it reads refs
	moveRef.current = moveMode;
	const moveCb = useRef({onMovePick, onMoveStep, onMoveExit});
	moveCb.current = {onMovePick, onMoveStep, onMoveExit};
	const movable = (key: string | undefined): boolean => !!key && !!tileKeys && tileKeys.indexOf(key) !== -1;
	const tileKeysRef = useRef(tileKeys);
	tileKeysRef.current = tileKeys;

	// Quiet mode: hide the apps after quietSec without a key; the first key (or pointer move) brings them back and is used up.
	useEffect(() => {
		const secs = appearance.quietSec;
		const dimSecs = appearance.quietDimSec;
		quietRef.current = false;
		setQuiet(false);
		setDimmed(false);
		if (!secs || !active || paused) return undefined;       // while another app is in front nothing is armed; coming back starts fresh with the apps shown
		let timer = 0;
		let hidden = false;
		let swallow = false;
		let dimTimer = 0;
		const arm = () => {
			window.clearTimeout(timer);
			window.clearTimeout(dimTimer);
			timer = window.setTimeout(() => {
				hidden = true; quietRef.current = true; setQuiet(true);
				if (moveRef.current && moveCb.current.onMoveExit) moveCb.current.onMoveExit();       // U2: quiet mode puts the picked-up tile down, saves the order and leaves the move mode
				// the screen dims a set time after the apps hide
				if (dimSecs) dimTimer = window.setTimeout(() => setDimmed(true), dimSecs * 1000);
			}, secs * 1000);
		};
		const wake = () => { hidden = false; setQuiet(false); setDimmed(false); window.clearTimeout(dimTimer); };
		const onDown = () => { if (hidden) { swallow = true; wake(); } arm(); };
		const onUp = () => { if (swallow) window.setTimeout(() => { swallow = false; quietRef.current = false; }, 0); };
		// Pointer: the waking move or press only wakes (it hovers and clicks nothing until the pointer rests); repeated moves at one spot are ignored.
		const guard = createPointerGuard();
		const onPointer = (e: Event) => {
			const m = e as MouseEvent;
			if (e.type === 'mouseover' || e.type === 'mouseenter' || e.type === 'mouseup') { if (guard.blocks(e.type)) e.stopImmediatePropagation(); return; }   // never wake or keep awake, only guarded
			if (e.type === 'mousemove' && guard.sameSpot(m.screenX, m.screenY)) return;
			if (hidden) { guard.wake(e.type); wake(); quietRef.current = false; }
			else if (e.type === 'mousemove') guard.move();
			if (guard.blocks(e.type)) e.stopImmediatePropagation();
			arm();
		};
		const PTR = ['mousemove', 'mouseover', 'mouseenter', 'mousedown', 'mouseup', 'click', 'wheel'];
		window.addEventListener('keydown', onDown, true);
		window.addEventListener('keyup', onUp, true);
		for (const type of PTR) window.addEventListener(type, onPointer, true);
		arm();
		return () => {
			window.clearTimeout(timer);
			window.clearTimeout(dimTimer);
			window.removeEventListener('keydown', onDown, true);
			window.removeEventListener('keyup', onUp, true);
			for (const type of PTR) window.removeEventListener(type, onPointer, true);
			guard.stop();
			quietRef.current = false;
		};
	}, [appearance.quietSec, appearance.quietDimSec, active, paused, wake]);

	// Quiet mode also hides the wallpaper's bottom fade (CSS: `.ember-quiet .wallpaper__fade`).
	useEffect(() => {
		document.body.classList.toggle('ember-quiet', quiet);
		return () => document.body.classList.remove('ember-quiet');
	}, [quiet]);

	// The dimmed screen: a dark layer over everything (CSS: `body.ember-dim::after`, only exists while dimmed).
	useEffect(() => {
		const cls = `ember-dim-${appearance.quietDimLevel}`;
		document.body.classList.toggle('ember-dim', dimmed);
		document.body.classList.toggle(cls, dimmed);
		return () => { document.body.classList.remove('ember-dim'); document.body.classList.remove(cls); };
	}, [dimmed, appearance.quietDimLevel]);

	// Home pressed (the launcher comes to the front): start again at the first tile.
	// With "When Home is pressed" = the last app opened (PR #20): the highlight starts on that tile when it is in the row that shows
	// (with favourites: only when it is a favourite), else on the first. Right after a start the app list may still be loading:
	// the tile is then placed once it appears, unless a key was pressed first.
	const pendingKey = useRef<string | null>(null);
	const homePosition = (key: string | null | undefined): RowsPosition | null => {
		if (!key) return null;
		const closed = favN ? favouriteSizes(favN, items.length, false) : sizes;
		return positionOf(closed, items.findIndex((item) => item.key === key), initialPosition());
	};
	useEffect(() => {
		const found = homePosition(homeKey);
		if (wake && wake > 0) log(`home: shown, wanted tile ${homeKey || 'none (first)'}, ${found ? 'placed' : homeKey ? 'not in the visible row yet' : 'first'}`);   // P64: why the last-app highlight may not apply
		pendingKey.current = found ? null : homeKey || null;
		setPosition(found || initialPosition());
		setOpen(false);
		setBoardFocus(false);
		if (moveRef.current && moveCb.current.onMoveExit) moveCb.current.onMoveExit();       // Ember came back to the front: the move mode ends
	}, [wake]);
	useEffect(() => {
		if (!pendingKey.current) return;
		const found = homePosition(pendingKey.current);
		if (found) { pendingKey.current = null; setPosition(found); }
	}, [allItems]);

	// A tile was moved: the highlight follows it to its new place.
	useEffect(() => {
		if (!focus) return;
		const index = items.findIndex((item) => item.key === focus.key);
		if (index === -1) return;
		const wantOpen = favN > 0 && (open || index >= favN);
		if (wantOpen !== open) setOpen(wantOpen);
		const sz = favN ? favouriteSizes(favN, items.length, wantOpen) : sizes;
		const off = rowOffsets(sz);
		let row = 0;
		while (row < sz.length - 1 && index >= off[row] + sz[row]) row++;
		setPosition((p) => ({row, cols: clampPosition(sz, p).cols.map((c, r) => (r === row ? index - off[row] : c))}));
	}, [focus && focus.seq]);

	const handleKey = useCallback((key: NavKey, event?: KeyboardEvent): boolean => {
		pendingKey.current = null;                            // the person is moving: a late app list no longer moves the highlight
		if (quietRef.current) return true;                    // the key that wakes the apps does nothing else
		if (boardRef.current && !moveRef.current) {           // the transit board has the highlight: ↓ or Back return to the apps, OK switches (below)
			if (key === 'down' || key === 'back') setBoardFocus(false);
			else if (key === 'up' && controlRef.current && !(event && event.repeat)) controlRef.current();       // P5: ↑ from the board opens the Control Center
			return true;
		}
		const mv = moveRef.current;
		if (mv) {
			const cb = moveCb.current;
			if (key === 'back') {                              // first Back puts the picked-up tile down, the next one leaves the mode
				if (mv.picked) { if (cb.onMovePick) cb.onMovePick(null); } else if (cb.onMoveExit) cb.onMoveExit();
				return true;
			}
			if (key === 'left' || key === 'right') {
				const d = stepDecision(stepRef.current, Date.now(), !!(event && event.repeat), mv.picked ? 'slow' : speedRef.current);       // U2: a picked-up tile moves at the calm pace, whatever the scroll speed
				stepRef.current = d.state;
				if (!d.move) return true;
				if (mv.picked) { if (cb.onMoveStep) cb.onMoveStep(mv.picked, key); return true; }
				const cur = clampPosition(sizes, posRef.current);          // nothing picked up: the highlight walks the row, no looping
				const col = cur.cols[cur.row] + (key === 'left' ? -1 : 1);
				if (col >= 0 && col < sizes[cur.row]) setPosition((p) => movePosition(sizes, p, key));
				return true;
			}
			if ((key === 'up' || key === 'down') && mv.picked && cb.onMovePick) cb.onMovePick(null);       // changing row puts the tile down where it is
		}
		if (key === 'left' || key === 'right') {
			// a held key repeats faster than the row can glide: thin the repeats out, gently at first
			const d = stepDecision(stepRef.current, Date.now(), !!(event && event.repeat), speedRef.current);
			stepRef.current = d.state;
			if (!d.move) return true;
		}
		if (favN > 0 && key === 'down' && !openRef.current && items.length > favN) {       // bring up the row of all the other apps
			setOpen(true);
			setPosition((p) => movePosition(favouriteSizes(favN, items.length, true), p, 'down'));
			return true;
		}
		if (favN > 0 && key === 'up' && openRef.current && rowRef.current === 1) {          // back to the favourites alone
			setOpen(false);
			setPosition((p) => movePosition(favouriteSizes(favN, items.length, true), p, 'up'));
			return true;
		}
		// Down on the bottom row: the app drawer (a held Down does not open it). It also ends with Ember Settings, so a hidden
		// Settings tile is always one Down away (this replaced R10's "press Down five times").
		if (key === 'down' && drawerCall.current && !moveRef.current && !(event && event.repeat)) {
			const cur = clampPosition(sizes, posRef.current);
			if (movePosition(sizes, cur, 'down').row === cur.row) { drawerCall.current(); return true; }
		}
		if (key === 'up' && switchRef.current && !moveRef.current && clampPosition(sizes, posRef.current).row === 0) { setBoardFocus(true); return true; }       // ↑ from the top row: the transit board
		// P5: ↑ from the top row (no board to go to) opens the Control Center; a held ↑ that walked up the rows does not
		if (key === 'up' && controlRef.current && !moveRef.current && !(event && event.repeat) && clampPosition(sizes, posRef.current).row === 0) { controlRef.current(); return true; }
		// functional updates, so quick repeated presses never act on a stale position
		if (key === 'left' || key === 'right' || key === 'up' || key === 'down') setPosition((p) => movePosition(sizes, p, key));
		else if (key === 'back') onBack();        // Back opens the Recent apps panel
		return true;            // OK is handled by useOkPress below (press vs hold)
	}, [sizeKey, onBack]);

	// tvOS look: OK presses the focused tile down for a moment (`.tile--pressed`, CSS under `.look-tvos`). Set on the element
	// directly: a press must not redraw the rows.
	const rowsRef = useRef<HTMLDivElement>(null);
	const pressTimer = useRef(0);
	const lookRef = useRef(appearance.look);
	lookRef.current = appearance.look;
	const pressTile = () => {
		const box = rowsRef.current;
		if (lookRef.current !== 'tvos' || !box) return;
		const old = box.querySelector('.tile--pressed');
		if (old) old.classList.remove('tile--pressed');
		const el = box.querySelector('.row--focused .tile--focused');
		if (!el) return;
		el.classList.add('tile--pressed');
		window.clearTimeout(pressTimer.current);
		pressTimer.current = window.setTimeout(() => el.classList.remove('tile--pressed'), TVOS.pressMs);
	};
	useEffect(() => () => window.clearTimeout(pressTimer.current), []);

	useKeys(handleKey, active);
	useOkPress({
		onPress: () => {
			if (boardRef.current && !quietRef.current && !moveRef.current) { switchBoard(); return; }       // the other location, at once
			if (!selectedItem || quietRef.current) return;
			const mv = moveRef.current;
			if (mv) {                                          // move mode: OK picks the tile up or puts it down
				const cb = moveCb.current;
				if (!cb.onMovePick) return;
				if (mv.picked) cb.onMovePick(null);
				else if (tileKeysRef.current && tileKeysRef.current.indexOf(selectedItem.key) !== -1) cb.onMovePick(selectedItem.key);
				return;
			}
			pressTile();
			onActivate(selectedItem);
		},
		onLongPress: () => { if (selectedItem && onLongPress && !quietRef.current && !moveRef.current && !boardRef.current) onLongPress(selectedItem); }
	}, active);

	// The row's sizes are set on the row itself (not on :root), so the Settings grid keeps its own.
	// --layout-tile-size is the tile's width, --layout-tile-height its height (they differ only for the 16:10 card)
	const scale = appearance.iconScale / 100;
	const box = tileBox(appearance.tileShape, appearance.iconScale, appearance.iconGap);
	const tileSize = box.width;
	const tileGap = box.gap;
	const rowVars = varScope('rows', {
		'--icon-opacity': String(appearance.iconOpacity / 100),
		'--label-color': labelColorValue(appearance.labelColor) || undefined,
		'--layout-tile-size': `${tileSize}px`,
		'--layout-tile-height': `${box.height}px`,
		'--layout-tile-gap': `${tileGap}px`,
		'--layout-tile-radius': `${box.radius}px`,
		'--font-tile-label': `${Math.min(30, Math.max(13, Math.round(FONT.tileLabel * scale * appearance.labelSize / 100)))}px`,
		'--label-font': appearance.labelFont === 'default' ? undefined : fontFamily(appearance.labelFont as ClockFont),
		'--label-weight': appearance.labelWeight === 400 ? undefined : String(appearance.labelWeight)
	});
	// favourites: the container spans the screen, each row takes its own side margin; the favourites row alone sits at its own bottom margin, the open pair at the usual one
	const bottom = favN > 0 && !open ? appearance.favBottomMargin : appearance.bottomMargin;
	const sideOf = (r: number) => (favN > 0 && r === 0 ? appearance.favSideMargin : appearance.sideMargin);
	const rowStyle = [`left:${favN > 0 ? 0 : appearance.sideMargin}px`, `right:${favN > 0 ? 0 : appearance.sideMargin}px`, `bottom:${bottom}px`, rowVars.css].filter(Boolean).join(';');
	// move mode: arrows on the picked-up tile dim where it cannot go on (the ends of its own row, no looping)
	const picked = moveMode && moveMode.picked && movable(moveMode.picked) ? moveMode.picked : null;
	const pickedMoves = picked && tileKeys ? movesFor(moveGroup(tileKeys, favList, picked), picked) : null;
	const pickedArrows = pickedMoves ? {left: pickedMoves.left, right: pickedMoves.right} : undefined;
	// tvOS look: the hint names the picked app ("Left and right move <app>. OK puts it down."); before a pick it keeps the general text
	const pickedItem = picked && appearance.look === 'tvos' ? allItems.filter((item) => item.key === picked)[0] : undefined;
	const moveText = pickedItem ? tt('move.hintTvos', {name: pickedItem.label}) : tt('move.hint');
	// P8a card art: card shape with the Original or Tinted style (mono and Glyph keep their look); a dark or transparent icon's
	// card is made on the colour its tile has today (Tinted: the icon tile, Original: the tile)
	const colors = THEMES[theme || 'black'] || THEMES.black;
	const card = appearance.tileShape === 'card' && !isMonoStyle(appearance.iconStyle) ? (appearance.iconStyle === 'tinted' ? colors.iconTile : colors.tileBg) : undefined;
	const shiftVars = varScope('shift', shift ? {'--shift-x': `${shift.x}px`, '--shift-y': `${shift.y}px`} : {});
	const classes = [rowVars.cls, 'rows', appearance.labelMode === 'off' && 'rows--no-labels', appearance.labelMode === 'focused' && 'rows--labels-focused', sizes.length > 1 && 'rows--multi', favN > 0 && 'rows--fav', favN > 0 && open && 'rows--fav-open', favN > 0 && !open && everOpen.current && 'rows--fav-shut', appearance.iconOpacity < 100 && 'rows--dim', quiet && 'rows--quiet', labelColorValue(appearance.labelColor) && 'rows--label-color', appearance.labelFont !== 'default' && 'rows--label-font', appearance.labelWeight !== 400 && 'rows--label-weight', appearance.tileShape !== 'rounded' && `rows--shape-${appearance.tileShape}`].filter(Boolean).join(' ');

	return (
		<div class={`screen${(away === undefined ? !active : away) ? ' screen--away' : ''}${shift ? ' screen--shift' : ''}${shiftVars.cls ? ' ' + shiftVars.cls : ''}`} style={shiftVars.css || undefined}>
			{moveMode && <div class="movehint"><div class="movehint__main">{moveText}</div><div class="movehint__sub">{tt('move.hintBack')}</div></div>}
			{appearance.clock.show && !moveMode && <Clock now={now} format={timeFormat} config={appearance.clock} weather={weather} />}
			{TRANSIT_ENABLED && transit && !moveMode && onTransitStation && <TransitWidget config={transit} clock={appearance.clock} theme={theme || 'black'} paused={paused} covered={covered} shift={shift} onStation={onTransitStation} focused={boardFocus && switchable && active} toggle={boardToggle} onPointerOver={switchable && active ? boardPointerOver : undefined} onPointerPress={switchable && active ? boardPointerPress : undefined} />}
			<div ref={rowsRef} class={classes} style={rowStyle}>
				{sizes.map((size, r) => {
					const start = offsets[r];
					return (
						<Row
							key={r}
							items={items.slice(start, start + size)}
							focused={r === at.row && !(boardFocus && switchable)}
							selected={at.cols[r]}
							onSelect={(col) => { pendingKey.current = null; setBoardFocus(false); setPosition({row: r, cols: at.cols.map((c, i) => (i === r ? col : c))}); }}
							onActivate={(col) => { if (!moveRef.current) onActivate(items[start + col]); }}
							tileSize={tileSize}
							tileGap={tileGap}
							viewportWidth={LAYOUT.screenWidth - 2 * sideOf(r)}
							spread={appearance.look === 'tvos'}
							sideMargin={favN > 0 ? sideOf(r) : undefined}
							liftedKey={picked}
							arrows={pickedArrows}
							card={card}
						/>
					);
				})}
			</div>
		</div>
	);
}
