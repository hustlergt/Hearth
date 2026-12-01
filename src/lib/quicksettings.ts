// Quick Panel's settings: picture off, picture mode and sound output. The pure parts (choices, shell text, reply
// reading). The approach to picture mode (write back the TV's `dimension`) and to the sound output's other names follows
// Glasshouse (github.com/rorygallagher2024/glasshouse, MIT). Quick Panel was tried on one TV (webOS 11).

const SETTINGS = 'luna://com.webos.settingsservice';
const SCREEN_OFF = 'luna://com.webos.service.tvpower/power/turnOffScreen';

/** The picture modes offered: the TV keeps separate ones for SDR, HDR and Dolby Vision signals. */
const SDR = ['standard', 'cinema', 'game', 'vivid', 'sports', 'eco', 'expert1', 'expert2'];
const HDR = ['hdrStandard', 'hdrCinema', 'hdrGame', 'hdrVivid', 'hdrFilmMaker'];
const DOLBY = ['dolbyHdrStandard', 'dolbyHdrCinema', 'dolbyHdrCinemaBright', 'dolbyHdrGame', 'dolbyHdrVivid'];

export const SOUND_OUTPUTS: readonly string[] = ['tv_speaker', 'external_arc', 'external_optical', 'bt_soundbar', 'headphone', 'tv_external_speaker'];
/** Further names a TV may list. Not offered (its list is not limited to what is plugged in), but one in use can be set again. */
const OTHER_OUTPUTS = ['tv_speakerbar', 'wisa_speaker', 'mobile_phone', 'lineout', 'builtin_soundbar', 'bt_audio', 'tv_speaker_headphone',
	'tv_speaker_bluetooth', 'tv_speakerbar_headphone', 'tv_speaker_external_arc', 'usb_speaker', 'wow_cast', 'tv_speaker_wow_cast', 'flex_connector'];

/** The common outputs the TV names (all of them when it names none), and the one in use. */
export function soundChoices (current: string, offered: readonly string[] = []): string[] {
	const named = offered.map(soundOutputId);
	const list = SOUND_OUTPUTS.filter((id) => !named.length || named.indexOf(id) !== -1);
	return !current || list.indexOf(current) !== -1 ? list : [current].concat(list);
}

/** Some TV software names an output differently: tried when the first name is refused. */
const ALIAS: Record<string, string> = {tv_speaker: 'internal', external_optical: 'optical'};

/** The offered name of an output the TV reports. */
export function soundOutputId (reported: string): string {
	return Object.keys(ALIAS).filter((k) => ALIAS[k] === reported)[0] || reported;
}

/** The choices: what the TV says it offers now, else a guess from the current mode (the lists above). The current mode stays in. */
export function pictureChoices (current: string, offered: readonly string[] = []): string[] {
	const list = offered.length ? offered : /^dolby/i.test(current) ? DOLBY : /^hdr/i.test(current) ? HDR : SDR;
	return !current || list.indexOf(current) !== -1 ? list.slice() : [current].concat(list);
}

export interface PictureState {mode: string; dimension: Record<string, string> | null; modes: string[]}

const SAFE = /^[A-Za-z0-9_.-]*$/;

/** The reply object in luna-send's output, or null when there is none or the TV refused. */
export function reply (out: string): any {
	try {
		const r = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
		return r && r.returnValue === true ? r : null;
	} catch { return null; }
}

export function readPictureReply (out: string): PictureState | null {
	const r = reply(out);
	const mode = r && r.settings ? r.settings.pictureMode : '';
	if (typeof mode !== 'string' || !mode || !SAFE.test(mode)) return null;
	const d = r.dimension;
	const safe = d && typeof d === 'object' && Object.keys(d).every((k) => SAFE.test(k) && typeof d[k] === 'string' && SAFE.test(d[k]));
	return {mode, dimension: safe ? d : null, modes: []};
}

/** The values the TV marks as offered (for the picture: the modes for the signal now playing). */
export function readValuesReply (out: string): string[] {
	const r = reply(out);
	const list = r && r.values && r.values.arrayExt;
	if (!Array.isArray(list)) return [];
	return list.filter((v: any) => !!v && v.visible === true && v.active !== false && typeof v.value === 'string' && !!v.value && SAFE.test(v.value)).map((v: any) => v.value as string);
}

export function readSoundReply (out: string): string {
	const r = reply(out);
	const id = r && r.settings ? r.settings.soundOutput : '';
	return typeof id === 'string' && SAFE.test(id) ? soundOutputId(id) : '';
}

const send = (uri: string, params: object): string => `luna-send -n 1 -f ${uri} '${JSON.stringify(params)}'`;

export const READ_PICTURE = send(`${SETTINGS}/getSystemSettings`, {category: 'picture', keys: ['pictureMode']});
export const READ_MODES = send(`${SETTINGS}/getSystemSettingValues`, {category: 'picture', key: 'pictureMode'});
export const READ_OUTPUTS = send(`${SETTINGS}/getSystemSettingValues`, {category: 'sound', key: 'soundOutput'});
export const READ_SOUND = send(`${SETTINGS}/getSystemSettings`, {category: 'sound', keys: ['soundOutput']});
/** Where the audio really goes (the setting changes at once, the sound a little later): newer TVs, then older ones. */
export const READ_ROUTE = send('luna://com.webos.service.audio/master/getVolume', {});
export const READ_ROUTE_OLD = send('luna://com.webos.audio/getVolume', {});

/** The routing as one comparable text, '' when the reply says nothing about it. */
export function readRouteReply (out: string): string {
	const r = reply(out);
	if (!r) return '';
	const v = r.volumeStatus;
	if (v) return [v.soundOutput, v.adjustVolume, v.externalDeviceControl].join();
	return r.scenario ? String(r.scenario) : '';
}

export const SCREEN_OFF_COMMAND = send(SCREEN_OFF, {});

export function setPictureCommand (mode: string, dimension: PictureState['dimension']): string | null {
	if (!mode || !SAFE.test(mode)) return null;
	const params: Record<string, unknown> = {category: 'picture', settings: {pictureMode: mode}};
	if (dimension) params.dimension = dimension;
	return send(`${SETTINGS}/setSystemSettings`, params);
}

/** The commands to try in order for an output (its name, then the other one). */
export function setSoundCommands (id: string): string[] {
	if (SOUND_OUTPUTS.indexOf(id) === -1 && OTHER_OUTPUTS.indexOf(id) === -1) return [];
	return (ALIAS[id] ? [id, ALIAS[id]] : [id]).map((soundOutput) => send(`${SETTINGS}/setSystemSettings`, {category: 'sound', settings: {soundOutput}}));
}
