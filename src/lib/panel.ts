// Reading, installing and removing Quick Panel. Success is what the TV then has, not what the service said.

import {exec} from './apps';
import {log} from './log';
import {INSTALL_PANEL, READ_PANEL, REMOVE_PANEL, panelState, type PanelState} from './panelcmd';

export function readPanel (): Promise<PanelState | null> {
	return exec(READ_PANEL, 8000).then(panelState, () => null);
}

function run (command: string, wanted: PanelState): Promise<{ok: boolean; state: PanelState | null}> {
	return exec(command, 45000).catch((e: Error) => String(e && e.message ? e.message : e)).then((out) => readPanel().then((state) => {
		const ok = state === wanted;
		if (!ok) log(`panel: not ${wanted}: ${out.slice(0, 200)}`);
		return {ok, state};
	}));
}

export const installPanel = () => run(INSTALL_PANEL, 'current');
export const removePanel = () => run(REMOVE_PANEL, 'absent');
