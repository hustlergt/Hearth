// The commands behind the "Quick Panel" row: Ember carries the panel's package (overlay/, scripts/package.sh puts it in
// panel/) and installs or removes it through the TV's developer install service, in the Homebrew Channel's root shell.

import {APP_ID} from '../config/constants';

export const PANEL_ID = 'tld.my.quickpanel';
/** The version this build of Ember carries: keep in step with overlay/appinfo.json (scripts/test-panel.mjs checks that). */
export const PANEL_VERSION = '0.2.0';

const APPS = '/media/developer/apps/usr/palm/applications';
export const PANEL_IPK = `${APPS}/${APP_ID}/panel/quickpanel.bin`;
const SERVICE = 'luna://com.webos.appInstallService/dev';

export type PanelState = 'absent' | 'old' | 'current';

export const READ_PANEL = `cat '${APPS}/${PANEL_ID}/appinfo.json' 2>/dev/null; true`;

export function panelState (output: string): PanelState {
	if (!output.trim()) return 'absent';
	try { return JSON.parse(output).version === PANEL_VERSION ? 'current' : 'old'; } catch (e) { return 'old'; }
}

/** The service reports as a subscription: it runs beside the shell until `done` holds (30 s at most). */
function serviceCall (method: 'install' | 'remove', params: object, done: string): string {
	const log = '/tmp/ember-panel.log';
	return `luna-send -i -w 40000 ${SERVICE}/${method} '${JSON.stringify(params)}' > ${log} 2>&1 < /dev/null & p=$!; `
		+ `n=0; while [ $n -lt 30 ]; do { ${done}; } && break; grep -qE 'errorText|failed' ${log} && break; sleep 1; n=$((n+1)); done; `
		+ `kill $p 2>/dev/null; tail -n 3 ${log}; rm -f ${log}`;
}

const COPY = '/tmp/ember-panel.ipk';

export const INSTALL_PANEL = `cp '${PANEL_IPK}' ${COPY} || exit 1; `
	+ serviceCall('install', {id: PANEL_ID, ipkUrl: COPY, subscribe: true}, `grep -q '"state":"installed"' /tmp/ember-panel.log`)
	+ `; rm -f ${COPY}`;

export const REMOVE_PANEL = `if [ -d '${APPS}/${PANEL_ID}' ]; then `
	+ `luna-send -n 1 -w 5000 luna://com.webos.applicationManager/closeByAppId '{"id":"${PANEL_ID}"}' > /dev/null 2>&1; `
	+ serviceCall('remove', {id: PANEL_ID, subscribe: true}, `[ ! -d '${APPS}/${PANEL_ID}' ]`)
	+ '; fi';
