// At the start (rooted TV only): installed helper scripts from an older build are written again. See scriptsynccmd.ts.

import keepSh from '../keepready/keepready.sh?raw';
import poweronSh from '../poweron/guard.sh?raw';
import bootguardSh from '../bootguard/guard.sh?raw';
import homeappSh from '../homeapp/guard.sh?raw';
import {exec} from './apps';
import {log} from './log';
import {isWebOS} from './luna';
import {SYNC_TARGETS, staleCommand, syncSteps} from './scriptsynccmd';

const lf = (text: string): string => text.replace(/\r\n?/g, '\n');     // plain line ends even from a Windows checkout
const TEXTS: {[name: string]: string} = {keepready: keepSh, poweron: poweronSh, bootguard: bootguardSh, homeapp: homeappSh};

/** One target after the other (never two at once). Never throws; a failure is logged and the old copy stays. */
export function syncInstalledScripts (): Promise<void> {
	if (!isWebOS()) return Promise.resolve();
	return SYNC_TARGETS.reduce((chain, t) => chain.then(() => exec(staleCommand(t), 6000).then((out) => {
		if (!/stale/.test(out)) return undefined;
		const steps = syncSteps(t, lf(TEXTS[t.name]));
		const run = (i: number): Promise<string> => exec(steps[i].command, 8000).then((o) => (i === steps.length - 1 ? o : run(i + 1)));
		return run(0).then((o) => { log(`scripts: ${t.name} rewritten with this build's copy: ${/synced/.test(o) ? 'done' : 'not done, the old copy stays'}`); });
	}).catch(() => undefined)), Promise.resolve());
}
