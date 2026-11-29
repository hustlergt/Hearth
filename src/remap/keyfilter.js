// Ember: reassignable remote buttons. A key filter for the TV's own window manager (surface-manager).
//
// The TV decides what a remote button does in a chain of small JavaScript "key filters" that run inside
// surface-manager (LG's Netflix / Prime Video / Disney+ buttons are handled there, for the IR remote and the
// Magic Remote alike). Ember's apply.sh adds this file to the front of that chain, in memory only
// (configd setConfigs with "volatile": true), so a reboot without the boot link, or "Off" in Ember,
// gives back the TV's own behaviour.
//
// Cost: one object lookup per key press. No timers, no polling, no extra process. The button map comes
// from configd (tld.my.customlauncher.remap), pushed to this filter by a subscription, so a change in
// Ember applies at once.
//
// Runs in the Qt JS engine of webOS 4 (ES5 only). Each filter file has its own scope; init() is called
// when the chain is loaded. Every handler returns KeyPolicy.NextPolicy for anything it does not own,
// so the rest of the chain (LG's filters) behaves exactly as before.

var EMBER_ID = 'tld.my.customlauncher';
var CONFIG_NAME = 'tld.my.customlauncher.remap';
var CAPTURE_MS = 60000;

// Buttons known by name. The name (not the number) is what Ember stores, so a map keeps working if a
// firmware numbers its keys differently. Any other button is stored as "#<code>".
var KNOWN = ['Key_webOS_Netflix', 'Key_webOS_Amazon', 'Key_webOS_Disneyplus', 'Key_webOS_RakutenTV', 'Key_webOS_LGChannels',
	'Key_webOS_USP', 'Key_webOS_New', 'Key_webOS_IVI', 'Key_webOS_Hotstar', 'Key_webOS_Globoplay', 'Key_webOS_Okko',
	'Key_webOS_Kinopoisk', 'Key_webOS_Watchaplay', 'Key_webOS_UNext', 'Key_webOS_TVGuide', 'Key_webOS_InputTV',
	'Key_webOS_Red', 'Key_webOS_Green', 'Key_webOS_Yellow', 'Key_webOS_Blue', 'Key_webOS_ScreenRemote',
	'Key_webOS_Voice', 'Key_webOS_Settings', 'Key_webOS_InputSource', 'Key_webOS_3DMode', 'Key_webOS_RecordList',
	'Key_webOS_LiveTVMenu', 'Key_webOS_ProgramList', 'Key_webOS_AspectRatio', 'Key_webOS_MagicLink', 'Key_webOS_LiveZoom'];

// One button, different key names on different remotes: the Rakuten TV / Movies button is Key_webOS_USP on 2019
// remotes (MR19, "KEY_MOVIES") and Key_webOS_RakutenTV on later ones. Ember stores the name on the right.
var ALIASES = {'Key_webOS_USP': 'Key_webOS_RakutenTV'};

// Never taken over, so the remote can always be used to get out of a bad map: arrows, OK, Back, Exit,
// Home, power, volume, mute, channels and the number keys (hold a number = LG's Quick Access).
var PROTECTED_QT = ['Key_Left', 'Key_Right', 'Key_Up', 'Key_Down', 'Key_Return', 'Key_Enter', 'Key_Select', 'Key_Escape',
	'Key_Super_L', 'Key_Menu', 'Key_Home', 'Key_PowerOff', 'Key_Sleep', 'Key_VolumeUp', 'Key_VolumeDown', 'Key_VolumeMute',
	'Key_ChannelUp', 'Key_ChannelDown', 'Key_0', 'Key_1', 'Key_2', 'Key_3', 'Key_4', 'Key_5', 'Key_6', 'Key_7', 'Key_8', 'Key_9'];
var PROTECTED_WEBOS = ['Key_webOS_Back', 'Key_webOS_Exit', 'Key_webOS_Recent', 'Key_webOS_ChannelUp', 'Key_webOS_ChannelDown',
	'Key_webOS_Power', 'Key_webOS_LocalLeft', 'Key_webOS_LocalRight', 'Key_webOS_LocalUp', 'Key_webOS_LocalDown',
	'Key_webOS_LocalEnter', 'Key_webOS_LocalPower', 'Key_webOS_VoiceBack', 'Key_webOS_VoiceExit'];

var emberNames = {};       // key code -> name
var emberProtected = {};   // key code -> true
var emberMap = {};         // name -> action
var emberCapture = 0;      // when Ember asked for "press a button" (0: not waiting)
var emberHeld = {};        // key code -> true while a press this filter took is down (its release is taken too)

function emberLog (msgId, info) {
	try { pmLog.info(msgId, info || {}); } catch (e) { /* logging is best effort */ }
	try { console.log(msgId + ' ' + JSON.stringify(info || {})); } catch (e2) { /* the second route (P61b): pmLog may not exist here */ }
}

function init () {
	try {
	emberNames = {};
	emberProtected = {};
	emberHeld = {};
	var i, code;
	for (i = 0; i < KNOWN.length; i++) {
		code = WebOS[KNOWN[i]];
		if (typeof code === 'number' && !emberNames[code]) emberNames[code] = KNOWN[i];
	}
	for (i = 0; i < PROTECTED_QT.length; i++) {
		code = Qt[PROTECTED_QT[i]];
		if (typeof code === 'number') emberProtected[code] = true;
	}
	for (i = 0; i < PROTECTED_WEBOS.length; i++) {
		code = WebOS[PROTECTED_WEBOS[i]];
		if (typeof code === 'number') emberProtected[code] = true;
	}
	lunaCall.subscribe('com.webos.service.config', '/getConfigs',
		JSON.stringify({'configNames': [CONFIG_NAME], 'subscribe': true}), emberOnConfig);
	emberLog('EMBER_REMAP_LOADED', {});
	} catch (e) {
		// a TV whose key filter objects differ: stay out of the way, every key goes on to the TV's own filters
		emberMap = {};
		emberLog('EMBER_REMAP_INIT_ERROR', {'error': String(e)});
	}
}

function emberOnConfig (payload) {
	try {
		var ret = JSON.parse(payload);
		var c = ret && ret.configs ? ret.configs[CONFIG_NAME] : null;
		emberMap = c && c.on && c.keys ? c.keys : {};
		emberCapture = c && c.on && c.capture ? Date.now() : 0;
		emberLog('EMBER_REMAP_MAP', {'buttons': Object.keys(emberMap).length, 'capture': !!emberCapture});
	} catch (e) {
		emberMap = {};
		emberCapture = 0;
	}
}

function emberNameOf (key) {
	var name = emberNames[key] || ('#' + key);
	return ALIASES[name] || name;
}

function emberLaunch (id, params) {
	applicationManager.launch(id, JSON.stringify(params || {}));
}

function emberRun (action) {
	if (action.t === 'app' && action.id) emberLaunch(action.id, action.p);
	else if (action.t === 'mute') volume.mute();
	// 't: none' does nothing: the button is switched off
}

// The handler keeps its old name on purpose: the TV's key filter list (and apply.sh, which removes it again) refer to it by name.
function hearthRemap (key, pressed, autoRepeat) {
	try {
		// the release (and repeats) of a press this filter took belong to it too; a new press starts over
		// (in case a release was ever lost)
		if (pressed && !autoRepeat) delete emberHeld[key];
		if (emberHeld[key]) {
			if (!pressed) delete emberHeld[key];
			return KeyPolicy.Accepted;
		}
		if (!pressed || emberProtected[key]) return KeyPolicy.NextPolicy;

		var name = emberNameOf(key);

		// "Press the button to reassign": only while Ember is in front and asked for it, for one minute
		if (emberCapture) {
			if (Date.now() - emberCapture > CAPTURE_MS) emberCapture = 0;
			else {
				// (P61b: no check of the app in front: that property may not exist on every firmware; the wait lasts
				// one minute at most and Ember cancels it when its screen closes)
				emberCapture = 0;
				emberHeld[key] = true;
				emberLog('EMBER_REMAP_CAPTURED', {'button': name});
				emberLaunch(EMBER_ID, {'emberRemapKey': name});
				return KeyPolicy.Accepted;
			}
		}

		var action = emberMap[name] || emberMap[emberNames[key] || ''];
		if (!action || !action.t) return KeyPolicy.NextPolicy;
		// the TV is not taking app launches just now (first-time setup, an alert on screen): leave it to the TV
		if (action.t === 'app' && !access.keyAction.launchApp) return KeyPolicy.NextPolicy;

		emberHeld[key] = true;
		if (!autoRepeat) {
			emberLog('EMBER_REMAP_PRESS', {'button': name, 'action': action.t, 'id': action.id || ''});
			emberRun(action);
		}
		return KeyPolicy.Accepted;
	} catch (e) {
		emberLog('EMBER_REMAP_ERROR', {'error': String(e)});
		return KeyPolicy.NextPolicy;
	}
}
