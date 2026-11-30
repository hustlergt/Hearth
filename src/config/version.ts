/** This launcher's version. Keep in step with package.json and public/appinfo.json (scripts/test-about.mjs checks that). */
export const EMBER_VERSION = '2.2.2';

/** This build is Ember, an unofficial fork of Hearth 2.2.0 (not a release of the original project): the label names it wherever
 *  people read the version. The version number itself stays plain x.y.z (webOS and the update check need that). */
export const EMBER_LABEL = 'Ember ' + EMBER_VERSION;       // "Ember 2.2.2": for display only, never compared
