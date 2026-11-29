// The look presets (Settings → Look → Preset): Classic, or the tvOS look built from existing settings (docs/tvos/PLAN.md).
// Pure functions (no UI), so they can be tested on their own. Code that must know the look reads `config.look === 'tvos'`;
// CSS reads the `look-tvos` class on <html> (set in app.tsx).

import type {ClockConfig, LookBackup, LookPreset, UserConfig} from './storage';

export const LOOK_PRESETS: readonly LookPreset[] = ['classic', 'tvos'];

/** What choosing tvOS sets: existing settings at the design values. Each stays editable on its own afterwards. */
export const TVOS_PRESET: {values: Partial<UserConfig>; clock: Partial<ClockConfig>} = {
	values: {
		tileShape: 'card',
		iconStyle: 'tinted',
		minimal: false,
		iconScale: 100,           // the card's base size: 250 x 156 with a 48 px gap
		iconGap: 100,
		rows: 2,
		labelMode: 'focused',
		labelSize: 140,           // about 26 px at 100% icon size
		labelWeight: 500,
		quietSec: 20,
		sideMargin: 90,
		fadeStrength: 45,
		fadeHeight: 60,
		controlCenter: 'up'       // P5: Up from the top row opens the Control Center (Classic keeps it off unless chosen)
	},
	clock: {
		top: 8,
		left: 6,
		align: 'left',
		font: 'inter',
		weight: 300,              // Light (a saved Thin 200 reads back as Regular, see loadConfig)
		size: 110,                // about 112 px (the size row steps by 10)
		dateSize: 115             // a 30 px date at that size (the date size row steps by 5)
	}
};

/** The fields a preset sets (and the backup may hold). */
export const PRESET_KEYS: readonly string[] = Object.keys(TVOS_PRESET.values);
export const PRESET_CLOCK_KEYS: readonly string[] = Object.keys(TVOS_PRESET.clock);

type Loose = Record<string, unknown>;

function pick (from: object, keys: readonly string[]): Loose {
	const src = from as Loose;
	const out: Loose = {};
	keys.forEach((k) => { out[k] = src[k]; });
	return out;
}

/** Puts back the backed-up values of the fields that still hold the preset's value (one the user changed since is kept). */
function restore (now: Loose, preset: Loose, backup: Loose | undefined): void {
	if (!backup) return;
	Object.keys(backup).forEach((k) => { if (k in preset && now[k] === preset[k]) now[k] = backup[k]; });
}

/** The config after choosing a preset. tvOS keeps the values it replaces (lookBackup) and sets the tvOS values; Classic puts
 *  the kept values back where the tvOS value is still in place, then forgets them. The same preset again changes nothing. */
export function applyLookPreset (c: UserConfig, preset: LookPreset): UserConfig {
	if (preset === c.look) return c;
	if (preset === 'tvos') {
		const backup: LookBackup = {values: pick(c, PRESET_KEYS) as LookBackup['values'], clock: pick(c.clock, PRESET_CLOCK_KEYS) as LookBackup['clock']};
		return {...c, ...TVOS_PRESET.values, clock: {...c.clock, ...TVOS_PRESET.clock}, look: 'tvos', lookBackup: backup};
	}
	const out = {...c, look: 'classic', lookBackup: null} as unknown as Loose;
	const clock = {...c.clock} as unknown as Loose;
	const b = c.lookBackup;
	if (b) {
		restore(out, TVOS_PRESET.values as Loose, b.values as Loose);
		restore(clock, TVOS_PRESET.clock as Loose, b.clock as Loose);
	}
	out.clock = clock;
	return out as unknown as UserConfig;
}
