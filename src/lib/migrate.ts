// The app was called Hearth before it was called Ember. Everything it kept in localStorage lived under keys starting
// `hearth-`; they now start with `ember-`. Imported first by main.tsx (before any module reads a key): each old key is
// copied to its new name when the new one is missing, then removed, so this happens once. A copy that does not fit
// (storage full) leaves the old key in place for the next start. `customlauncher-config-v1` names the app id, not the brand: untouched.

const OLD_PREFIX = 'hearth-';
const NEW_PREFIX = 'ember-';
/** the bundled language copy is a cache made by the build: it is kept only to show something until the new build's texts are copied again (its version is cleared, so it counts as stale) */
const LANG_CACHE = 'langbundled-v1';

function staleCache (value: string): string {
	try {
		const data = JSON.parse(value);
		if (data && typeof data === 'object') { data.v = ''; return JSON.stringify(data); }
	} catch (e) { /* not JSON: copied as it is */ }
	return value;
}

/** Moves every `hearth-*` key to `ember-*`. Returns how many keys were moved. Never throws. */
export function migrateStorage (storage?: Storage): number {
	let moved = 0;
	try {
		const store = storage || window.localStorage;
		const old: string[] = [];
		for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && k.indexOf(OLD_PREFIX) === 0) old.push(k); }
		old.forEach((key) => {
			try {
				const name = key.slice(OLD_PREFIX.length);
				const target = NEW_PREFIX + name;
				if (store.getItem(target) === null) {
					const value = store.getItem(key);
					if (value !== null) store.setItem(target, name === LANG_CACHE ? staleCache(value) : value);
				}
				store.removeItem(key);
				moved++;
			} catch (e) { /* did not fit or refused: the old key stays, tried again at the next start */ }
		});
	} catch (e) { /* no storage */ }
	return moved;
}

migrateStorage();
