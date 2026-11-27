// P8d: reading an app's own artwork file (appinfo bgImage) for the card tiles. Same route as the icons and wallpapers: the
// Homebrew Channel's shell, so it needs root. The big picture (up to a few MB) is read in pieces, decoded once by lib/cardart.ts
// and only its 400x250 result is kept; nothing here runs until an app has been given the artwork choice.

import type {ArtSource} from './cardart';
import {exec, shellQuote} from './apps';
import {parseStamps, stampCommand} from './iconstamps';
import {mimeType, readFileChunks} from './wallpaper';

export const appArtSource: ArtSource = {
	load: (path) => readFileChunks(path).then((parts) => URL.createObjectURL(new Blob(parts as unknown as BlobPart[], {type: mimeType(path)}))),
	// size and change time of every artwork file, in one command (paths were checked when the app list was read)
	stamps: (paths) => exec(stampCommand(paths.map(shellQuote)), 8000).then(parseStamps, () => ({}))
};
