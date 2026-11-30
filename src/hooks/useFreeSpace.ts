import {useEffect, useState} from 'preact/hooks';
import {layoutSize, layoutX} from '../lib/fitscale';

/** the preview column of the tvOS look (px) */
export const TVOS_PREVIEW_W = 640;
/** clear space between the option list and a preview */
export const PREVIEW_GAP = 20;
/** clear space at the right of the screen: the Settings area's edge share (60 px at 1920) */
export const PREVIEW_EDGE_PCT = 0.03125;
/** narrower than this: no preview */
export const PREVIEW_MIN_W = 160;

/** The free space right of the Settings option list (layout px), where a live preview is drawn (Widget, Transit). Measured
 *  from the list itself, so a preview never overlaps the rows; `fallbackRight` is used when the list is not found. */
export function useFreeSpace (fallbackRight: number): {left: number; width: number} | null {
	const [free, setFree] = useState<{left: number; width: number} | null>(null);
	useEffect(() => {
		const measure = () => {
			// tvOS look: the preview sits in a column on the left, under the tab title, and the list is on the right
			if (document.documentElement.classList.contains('look-tvos')) {
				const area = document.querySelector('.settings');
				// the Settings area spans the screen; its side padding is where its content (the tab title) starts
				const at = area ? Math.round(layoutX(area.getBoundingClientRect().left) + (parseFloat(window.getComputedStyle(area).paddingLeft) || 0)) : 60;
				setFree((was) => (was && was.left === at && was.width === TVOS_PREVIEW_W ? was : {left: at, width: TVOS_PREVIEW_W}));
				return;
			}
			const list = document.querySelector('.options');
			const right = list ? layoutX(list.getBoundingClientRect().right) : fallbackRight;
			const left = Math.round(right + PREVIEW_GAP);
			const width = Math.floor(layoutSize().w - Math.round(layoutSize().w * PREVIEW_EDGE_PCT) - left);
			setFree((was) => (was && was.left === left && was.width === width ? was : {left, width}));
		};
		measure();
		const timer = window.setTimeout(measure, 150);      // the list may still be drawing when the tab opens
		window.addEventListener('resize', measure);
		return () => { window.clearTimeout(timer); window.removeEventListener('resize', measure); };
	}, [fallbackRight]);
	return free && free.width >= PREVIEW_MIN_W ? free : null;
}
