import {LAYOUT} from '../theme/tokens';
import {varScope} from '../lib/cssvars';
import {clamp} from '../hooks/useKeys';
import {Tile, type TileModel} from './Tile';

interface Props {
	items: TileModel[];
	/** tiles shown with a tick (the rest greyed out); leave out for a plain grid (the app drawer) */
	checkedKeys?: string[];
	/** px; the default matches .grid__viewport in global.css */
	viewportHeight?: number;
	focused: boolean;
	selected: number;
	onSelect: (index: number) => void;
	onActivate: (index: number) => void;
	/** another tile size (the tvOS drawer's 16:10 cards); unset = the square tiles of the Settings grid */
	metrics?: GridMetrics;
	/** home rows' card art: the tile colour a card is made on (see Tile); unset = no card art */
	card?: string;
}

/** What the scroll maths needs when the tiles are not the square Settings tiles; the CSS of that grid must match these. */
export interface GridMetrics {
	tileWidth: number;
	tileHeight: number;
	tileGap: number;
	tileRadius: number;
	columns: number;
	/** the name under a tile plus its top margin */
	label: number;
	/** the viewport's padding, top and bottom together */
	pad: number;
}

const VIEWPORT_HEIGHT = 650;          // matches .grid__viewport height in global.css
const LABEL_HEIGHT = 60;              // two-line tile label + its top margin (see .tile__label)
const GRID_ROW_GAP = 40;              // matches .grid__track grid-row-gap
const ROW_STEP = LAYOUT.gridTileSize + LABEL_HEIGHT + GRID_ROW_GAP;
const VIEWPORT_PADDING = 32;          // .grid__viewport's padding, top and bottom (border-box): the tiles see this much less height

/** Full grid of tiles; scrolls vertically to keep the focused row in view. */
export function Grid ({items, checkedKeys, viewportHeight = VIEWPORT_HEIGHT, focused, selected, onSelect, onActivate, metrics, card}: Props) {
	const columns = metrics ? metrics.columns : LAYOUT.gridColumns;
	const step = metrics ? metrics.tileHeight + metrics.label + GRID_ROW_GAP : ROW_STEP;
	const rows = Math.ceil(items.length / columns);
	const total = rows * step - GRID_ROW_GAP;
	const rowIndex = Math.floor(selected / columns);
	const visible = viewportHeight - (metrics ? metrics.pad : VIEWPORT_PADDING);
	const offset = total <= visible ? 0
		: clamp(rowIndex * step - (visible - step) / 2, 0, total - visible);

	const vars = varScope(metrics ? 'drawergrid' : 'grid', metrics
		? {'--layout-tile-size': `${metrics.tileWidth}px`, '--layout-tile-height': `${metrics.tileHeight}px`, '--layout-tile-gap': `${metrics.tileGap}px`, '--layout-tile-radius': `${metrics.tileRadius}px`, '--layout-grid-columns': String(metrics.columns)}
		: {'--layout-tile-size': `${LAYOUT.gridTileSize}px`, '--layout-tile-radius': '18px'});

	return (
		<div class={`grid__viewport${vars.cls ? ' ' + vars.cls : ''}`} style={[vars.css, viewportHeight !== VIEWPORT_HEIGHT && `height:${viewportHeight}px`].filter(Boolean).join(';') || undefined}>
			<div class="grid__track" style={{transform: `translateY(${-offset}px)`}}>
				{items.map((item, i) => {
					const checked = !!checkedKeys && checkedKeys.indexOf(item.key) !== -1;
					return (
						<Tile
							key={item.key}
							model={item}
							focused={focused && i === selected}
							checked={checked}
							dimmed={!!checkedKeys && !checked}
							card={card}
							onHover={() => onSelect(i)}
							onActivate={() => onActivate(i)}
						/>
					);
				})}
			</div>
		</div>
	);
}
