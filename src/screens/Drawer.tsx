import {useCallback, useEffect, useRef, useState} from 'preact/hooks';
import {Grid, type GridMetrics} from '../components/Grid';
import type {TileModel} from '../components/Tile';
import {useKeys, clamp, type NavKey} from '../hooks/useKeys';
import {useOkPress} from '../hooks/useOkPress';
import {LAYOUT} from '../theme/tokens';
import {drawerStep} from '../lib/drawer';
import {t as tt} from '../i18n';

interface Props {
	/** every app, hidden ones too, A-Z, then LG Home and Settings */
	items: TileModel[];
	/** the app list has not arrived yet (first start): say so above the system tiles */
	loading?: boolean;
	/** the home row's tile shape id (lib/tileshape.ts), so the drawer's tiles match the row; the wide tvOS card is left out (the grid is square) */
	shape: string;
	/** false while a dialog is drawn over the drawer */
	active: boolean;
	onActivate: (item: TileModel) => void;
	/** OK held on a tile: the app's menu (Show on the home screen for a hidden app, Uninstall, ...) */
	onLongPress: (item: TileModel) => void;
	onClose: () => void;
	/** tvOS look with the card shape: the card tile colour (see Tile). The drawer then shows 16:10 cards like the home rows. */
	card?: string;
}

/** tvOS cards: the home rows' size and gap (LAYOUT.card*), six to a line (6 x 250 + 5 x 48 = 1740, the panel's inner width). The name
 *  under each card is one line (CSS: .look-tvos .drawer .tile__label); `label` and `pad` must match that CSS. */
const CARD_METRICS: GridMetrics = {tileWidth: LAYOUT.cardWidth, tileHeight: LAYOUT.cardHeight, tileGap: LAYOUT.cardGap, tileRadius: LAYOUT.cardRadius, columns: 6, label: 46, pad: 56};

/** Grid height at 1080p: the screen less the sheet's top gap, its header and the padding under it. */
const GRID_HEIGHT = 840;

/** The app drawer (Down on the bottom row of the home screen): every installed app in a grid, hidden ones too.
 *  The arrows move, OK opens, holding OK opens the app's menu, Up on the top line or Back closes it. */
export function Drawer ({items, loading, active, shape, onActivate, onLongPress, onClose, card}: Props) {
	const [index, setIndex] = useState(0);
	const count = items.length;
	const metrics = card !== undefined ? CARD_METRICS : undefined;
	const cols = metrics ? metrics.columns : LAYOUT.gridColumns;
	const at = clamp(index, 0, Math.max(0, count - 1));
	// Built in two steps: the first frame gets only the lines that fit on screen, the rest two frames later. Building every card at
	// once made opening the drawer one 65 ms frame of style and layout on the TV (measured); the sheet now starts moving at once.
	const firstLines = cols * 4;
	const [all, setAll] = useState(count <= firstLines);
	useEffect(() => {
		if (all) return undefined;
		let f2 = 0;
		const f1 = window.requestAnimationFrame(() => { f2 = window.requestAnimationFrame(() => setAll(true)); });
		return () => { window.cancelAnimationFrame(f1); window.cancelAnimationFrame(f2); };
	}, []);          // eslint-disable-line react-hooks/exhaustive-deps
	const shownItems = all ? items : items.slice(0, firstLines);

	// the handler reads the position from a ref and moves with functional updates, so quick presses never act on a stale one
	const atRef = useRef(at);
	atRef.current = at;
	const closeRef = useRef(onClose);
	closeRef.current = onClose;
	const handleKey = useCallback((key: NavKey): boolean => {
		if (key === 'back') { closeRef.current(); return true; }
		if (key === 'enter') return true;            // OK is handled by useOkPress below (press vs hold)
		if (drawerStep(atRef.current, key, count, cols) === 'close') { closeRef.current(); return true; }
		setIndex((i) => { const n = drawerStep(i, key, count, cols); const to = n === 'close' ? i : n; atRef.current = to; return to; });
		return true;
	}, [count, cols]);
	useKeys(handleKey, active);
	useOkPress({onPress: () => { if (items[at]) onActivate(items[at]); }, onLongPress: () => { if (items[at]) onLongPress(items[at]); }}, active);

	return (
		<div class="screen screen--drawer">
			<div class={`drawer${metrics ? ' drawer--cards rows--shape-card' : shape !== 'rounded' && shape !== 'card' ? ' rows--shape-' + shape : ''}`}>
				<div class="drawer__head">
					<h1 class="drawer__title">{tt('drawer.allApps')}</h1>
					<p class="drawer__hint">{loading ? tt('picker.loading') : tt('drawer.hint')}</p>
				</div>
				<Grid
					items={shownItems}
					focused={active}
					selected={at}
					viewportHeight={GRID_HEIGHT}
					metrics={metrics}
					card={card}
					onSelect={setIndex}
					onActivate={(i) => { if (items[i]) onActivate(items[i]); }}
					onHold={(i) => { if (items[i]) onLongPress(items[i]); }}
				/>
			</div>
		</div>
	);
}
