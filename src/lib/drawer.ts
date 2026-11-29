// The app drawer's grid navigation (src/screens/Drawer.tsx), kept apart so it can be tested.

export type DrawerKey = 'left' | 'right' | 'up' | 'down';

/** Where the highlight goes in a grid of `count` tiles, `cols` per line, or 'close' (Up on the top line).
 *  Left/Right walk the list without looping; Down from a line with a shorter line under it lands on that line's last tile;
 *  Down on the last line stays put. */
export function drawerStep (index: number, key: DrawerKey, count: number, cols: number): number | 'close' {
	const last = Math.max(0, count - 1);
	const i = Math.max(0, Math.min(last, index));
	if (key === 'left') return Math.max(0, i - 1);
	if (key === 'right') return Math.min(last, i + 1);
	if (key === 'up') return i < cols ? 'close' : i - cols;
	return Math.floor(i / cols) < Math.floor(last / cols) ? Math.min(last, i + cols) : i;
}
