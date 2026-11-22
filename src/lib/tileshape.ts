import {td} from '../i18n';
import {LAYOUT} from '../theme/tokens';
/** Shapes of the home-row icons. Most are only a border-radius (see `.rows--shape-*` in global.css), so they cost nothing.
 *  'card' (tvOS look, P1) is a 16:10 tile with its own base size (LAYOUT.card*); the art sits centred on it. */
export const TILE_SHAPES: {id: string}[] = [
	{id: 'rounded'},
	{id: 'square'},
	{id: 'squircle'},
	{id: 'circle'},
	{id: 'leaf'},
	{id: 'arch'},
	{id: 'drop'},
	{id: 'card'}
];
export const TILE_SHAPE_IDS: string[] = TILE_SHAPES.map((s) => s.id);

export function tileShapeText (id: string): string {
	const s = TILE_SHAPES.filter((x) => x.id === id)[0];
	return td('shape.' + (s ? s.id : TILE_SHAPES[0].id));
}

/** The size of one home-row tile in px at 1080p: width (with the gap, the step along the row), height, gap and corner radius. */
export interface TileBox {
	width: number;
	height: number;
	gap: number;
	radius: number;
}

/** A tile's box for a shape, icon size (% of the standard) and icon gap (% of the standard gap). Every shape but the card is square. */
export function tileBox (shape: string, iconScale: number, iconGap: number): TileBox {
	const scale = iconScale / 100;
	const card = shape === 'card';
	const width = Math.round((card ? LAYOUT.cardWidth : LAYOUT.tileSize) * scale);
	return {
		width,
		height: card ? Math.round(LAYOUT.cardHeight * scale) : width,
		gap: Math.round((card ? LAYOUT.cardGap : LAYOUT.tileGap) * scale * iconGap / 100),
		radius: Math.round((card ? LAYOUT.cardRadius : LAYOUT.tileRadius) * scale)
	};
}
