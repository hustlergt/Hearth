// Runs every test script, even after one fails, and lists the failures at the end (exit 1 if any failed).   Run: npm test
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readlinkSync, rmSync, symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
// The shell scripts under test run on the TV with BusyBox, whose tools take GNU-style options (date -d, stat -c, touch -d, od -w).
// macOS's BSD tools do not, so on a Mac the tests use GNU coreutils when it is installed (brew install coreutils), for the test
// scripts only. Without it those tests fail on macOS; on Linux nothing changes.
const GNU_BIN = ['/opt/homebrew/opt/coreutils/libexec/gnubin', '/usr/local/opt/coreutils/libexec/gnubin'].find((d) => existsSync(d));
// macOS's /bin/sh is bash, which keeps `VAR=x func` assignments after the function returns (BusyBox ash and dash do not), so a
// test's one-off setting leaked into the next test. macOS also ships /bin/dash: on a Mac the tests get it as their `sh`.
let SH_BIN = '';
if (process.platform === 'darwin' && existsSync('/bin/dash')) {
  SH_BIN = join(tmpdir(), 'ember-test-sh');
  mkdirSync(SH_BIN, {recursive: true});
  try { if (readlinkSync(join(SH_BIN, 'sh')) !== '/bin/dash') throw new Error('other'); } catch { rmSync(join(SH_BIN, 'sh'), {force: true}); symlinkSync('/bin/dash', join(SH_BIN, 'sh')); }
}
const extra = [SH_BIN, GNU_BIN].filter(Boolean).join(':');
const env = extra ? {...process.env, PATH: `${extra}:${process.env.PATH}`} : process.env;
if (process.platform === 'darwin' && !GNU_BIN) console.log('note: GNU coreutils not found (brew install coreutils); the tests of the TV shell scripts will fail on macOS');
const TESTS = [
  "node scripts/test-quicksettings.mjs",
  "node scripts/test-panel.mjs",
  "node scripts/test-legacyids.mjs",
  "node scripts/test-noupdate.mjs",
  "node scripts/test-widgetsize.mjs",
  "node scripts/test-fitscale.mjs",
  "node scripts/test-storeguard.mjs",
  "node scripts/test-migrate.mjs",
  "node scripts/test-scriptsync.mjs",
  "node scripts/test-probestorage.mjs",
  "node scripts/test-probeguard.mjs",
  "node scripts/test-bootguard.mjs",
  "node scripts/test-probestandin.mjs",
  "node scripts/test-rawkeys.mjs",
  "sh scripts/test-bootguard.sh",
  "node scripts/test-monoicon.mjs",
  "node scripts/test-cardart.mjs",
  "node scripts/test-owncards.mjs",
  "node scripts/test-ssapreg.mjs",
  "node scripts/test-inputs.mjs",
  "node scripts/test-logfile.mjs",
  "node scripts/test-wallpaper.mjs",
  "node scripts/test-settings.mjs",
  "node scripts/test-lookpreset.mjs",
  "node scripts/test-launchzoom.mjs",
  "node scripts/test-controlcenter.mjs",
  "node scripts/test-appcache.mjs",
  "node scripts/test-closehome.mjs",
  "node scripts/test-preload.mjs",
  "node scripts/test-keepreadycmd.mjs",
  "sh scripts/test-keepready.sh",
  "sh scripts/test-fdclean.sh",
  "node scripts/test-homehookcmd.mjs",
  "sh scripts/test-homehook.sh",
  "node scripts/test-takeovercmd.mjs",
  "node scripts/test-samhomecmd.mjs",
  "sh scripts/test-takeover.sh",
  "node scripts/test-probesam.mjs",
  "node scripts/test-probehome.mjs",
  "node scripts/test-poweron.mjs",
  "sh scripts/test-poweron.sh",
  "node scripts/test-homeapp.mjs",
  "sh scripts/test-homeapp.sh",
  "node scripts/test-homefocus.mjs",
  "node scripts/test-coldstart.mjs",
  "node scripts/test-homekeyauto.mjs",
  "node scripts/test-recency.mjs",
  "node scripts/test-remap.mjs",
  "sh scripts/test-remap.sh",
  "node scripts/test-iconstamps.mjs",
  "sh scripts/test-screensaver.sh",
  "node scripts/test-screensavercmd.mjs",
  "node scripts/test-uninstall.mjs",
  "node scripts/test-rows.mjs",
  "node scripts/test-homepreview.mjs",
  "node scripts/test-drawer.mjs",
  "node scripts/test-apporder.mjs",
  "node scripts/test-tileorder.mjs",
  "node scripts/test-pointerguard.mjs",
  "node scripts/test-pointerhover.mjs",
  "node scripts/test-tileslot.mjs",
  "node scripts/test-inputidle.mjs",
  "node scripts/test-scrollspeed.mjs",
  "node scripts/test-tvinput.mjs",
  "node scripts/test-launch.mjs",
  "node scripts/test-lghome.mjs",
  "node scripts/test-weather.mjs",
  "node scripts/test-cities.mjs",
  "node scripts/test-quietoff.mjs",
  "node scripts/test-netfoldercmd.mjs",
  "sh scripts/test-netfolder.sh",
  "node scripts/test-transit.mjs",
  "node scripts/test-failure.mjs",
  "node scripts/test-about.mjs",
  "node scripts/test-p10g.mjs",
  "node scripts/test-p10h.mjs",
  "node scripts/test-p10k.mjs",
  "node scripts/test-themefile.mjs",
  "node scripts/test-themecards.mjs",
  "node scripts/test-themecmd.mjs",
  "node scripts/test-themeapply.mjs",
  "node scripts/test-themebase.mjs",
  "node scripts/test-i18n.mjs",
  "node scripts/test-langpack.mjs",
  "node scripts/test-langscan.mjs",
  "node scripts/test-updates.mjs",
  "node scripts/test-autoupdate.mjs",
  "node scripts/test-installprogress.mjs",
  "node scripts/test-probeinstall.mjs",
  "node scripts/test-probemapper.mjs",
  "node scripts/test-keyact.mjs",
  "node scripts/test-undoall.mjs",
  "sh scripts/test-repairlines.sh"
];
const failed = [];
for (const cmd of TESTS) {
  const [bin, ...args] = cmd.split(' ');
  const r = spawnSync(bin, args, {stdio: 'inherit', env});
  if (r.status !== 0) failed.push(cmd);
}
console.log(failed.length ? `\n${failed.length} of ${TESTS.length} test scripts FAILED:\n  ` + failed.join('\n  ') : `\nall ${TESTS.length} test scripts ok`);
process.exit(failed.length ? 1 : 0);
