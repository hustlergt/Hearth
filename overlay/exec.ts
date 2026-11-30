// Stands in for src/lib/apps.ts in the panel's bundle (build.mjs): only the root command, without Ember's app list code.
import {LUNA} from '../src/config/constants';
import {lunaCall} from '../src/lib/luna';

export function exec (command: string, timeoutMs = 8000): Promise<string> {
	return lunaCall<{returnValue: boolean; stdoutString?: string}>(LUNA.homebrewExec, {command}, timeoutMs).then((r) => r.stdoutString || '');
}
