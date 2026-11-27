// A picture file as a source's icon: read through the Homebrew Channel (so it needs root, like wallpapers), shrunk to a
// small square and kept in the settings as a data URI. Nothing is read again afterwards.

import {CARD_H, CARD_W, chooseCardEncoding, cropRect, hasTransparency} from './cardart';
import {isSafePath, mimeType, readFileChunks} from './wallpaper';

export const ICON_PIXELS = 160;
const MAX_CHARS = 150000;

export function iconFromFile (path: string): Promise<string> {
	if (!isSafePath(path)) return Promise.reject(new Error("That file name can't be used"));
	return readFileChunks(path).then((parts) => new Promise<string>((resolve, reject) => {
		const url = URL.createObjectURL(new Blob(parts as unknown as BlobPart[], {type: mimeType(path)}));
		const img = new Image();
		img.onload = () => {
			URL.revokeObjectURL(url);
			try {
				const side = Math.min(img.naturalWidth, img.naturalHeight);
				if (!side) throw new Error('empty');
				const canvas = document.createElement('canvas');
				canvas.width = canvas.height = ICON_PIXELS;
				const ctx = canvas.getContext('2d');
				if (!ctx) throw new Error('no canvas');
				ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, ICON_PIXELS, ICON_PIXELS);
				const data = canvas.toDataURL('image/png');
				if (data.length > MAX_CHARS) throw new Error('too detailed');
				resolve(data);
			} catch (e) { reject(e); }
		};
		img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not a picture the TV can show')); };
		img.src = url;
	}));
}

/** P8b: a picture file as a tile's own card picture: centre-cropped to 16:10, 400x250, a JPEG (a PNG only when the picture has
 *  see-through parts and the PNG still fits the settings). Same file route as the icon, so it needs root too. */
export function cardFromFile (path: string): Promise<string> {
	if (!isSafePath(path)) return Promise.reject(new Error("That file name can't be used"));
	return readFileChunks(path).then((parts) => new Promise<string>((resolve, reject) => {
		const url = URL.createObjectURL(new Blob(parts as unknown as BlobPart[], {type: mimeType(path)}));
		const img = new Image();
		img.onload = () => {
			URL.revokeObjectURL(url);
			try {
				const from = cropRect(img.naturalWidth, img.naturalHeight);
				if (!from.w || !from.h) throw new Error('empty');
				const canvas = document.createElement('canvas');
				canvas.width = CARD_W;
				canvas.height = CARD_H;
				const ctx = canvas.getContext('2d');
				if (!ctx) throw new Error('no canvas');
				ctx.drawImage(img, from.x, from.y, from.w, from.h, 0, 0, CARD_W, CARD_H);
				const alpha = hasTransparency(ctx.getImageData(0, 0, CARD_W, CARD_H).data);
				// a JPEG has no see-through: paint black behind a transparent picture first (so the PNG stays as drawn)
				const png = alpha ? canvas.toDataURL('image/png') : null;
				if (alpha) { ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, CARD_W, CARD_H); }
				// the JPEG at 0.85, then lower while it is too big for the settings
				let chosen: string | null = null;
				for (let q = 0.85; !chosen && q > 0.5; q -= 0.15) chosen = chooseCardEncoding(canvas.toDataURL('image/jpeg', q), png, alpha);
				if (!chosen) throw new Error('too detailed');
				resolve(chosen);
			} catch (e) { reject(e); }
		};
		img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not a picture the TV can show')); };
		img.src = url;
	}));
}
