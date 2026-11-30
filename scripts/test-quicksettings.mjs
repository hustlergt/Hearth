// Tests for the Control Center quick settings' pure parts (src/lib/quicksettings.ts).   Run: npm test
import {build} from 'esbuild';
const out = new URL('../node_modules/.cache-quicksettings-test.mjs', import.meta.url).pathname;
await build({entryPoints: [new URL('../src/lib/quicksettings.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error'});
const q = await import(out);
let fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', m); };

eq(q.pictureChoices('cinema')[0], 'standard', 'an SDR mode gets the SDR list');
eq(q.pictureChoices('hdrCinema').every((m) => /^hdr/.test(m)), true, 'an HDR mode gets HDR choices only');
eq(q.pictureChoices('dolbyHdrCinema').every((m) => /^dolby/.test(m)), true, 'a Dolby Vision mode gets Dolby choices only');
eq(q.pictureChoices('filmMaker')[0], 'filmMaker', 'a mode of the TV that is not listed stays in');

const dim = {input: 'hdmi1', _3dStatus: '2d', dynamicRange: 'hdr'};
const read = q.readPictureReply(JSON.stringify({returnValue: true, dimension: dim, settings: {pictureMode: 'hdrGame'}}));
eq(read, {mode: 'hdrGame', dimension: dim, modes: []}, 'the picture reply gives mode and dimension');
eq(q.readPictureReply('{"returnValue":false}'), null, 'a refusal reads as nothing');
eq(q.readPictureReply('luna-send: not found'), null, 'so does text that is no reply');
eq(q.readPictureReply(JSON.stringify({returnValue: true, dimension: {input: "a'; reboot"}, settings: {pictureMode: 'game'}})).dimension, null, 'an odd dimension is never put into a command');
eq(q.setPictureCommand("x'; reboot", null), null, 'nor an odd mode');
eq(q.setPictureCommand('hdrCinema', dim).indexOf('"dimension":{"input":"hdmi1"') > 0, true, 'the dimension is written back');
eq(q.readSoundReply('{"returnValue":true,"settings":{"soundOutput":"internal"}}'), 'tv_speaker', 'another name of an output reads as ours');
eq(q.setSoundCommands('external_optical').length, 2, 'an output with two names tries both');
eq(q.setSoundCommands('nonsense'), [], 'an unknown output sends nothing');
const values = q.readValuesReply(JSON.stringify({returnValue: true, values: {arrayExt: [{visible: true, active: true, value: 'hdrCinemaBright'}, {visible: false, active: true, value: 'hdrCinema'}, {visible: true, active: true, value: 'hdrGame'}]}}));
eq(values, ['hdrCinemaBright', 'hdrGame'], 'only the modes the TV shows are offered');
eq(q.pictureChoices('hdrGame', values), values, 'and they replace the guessed list');
eq(q.soundChoices('tv_speaker', ['tv_speaker', 'external_arc', 'usb_speaker']), ['tv_speaker', 'external_arc'], 'only common outputs the TV names');
eq(q.soundChoices('tv_speaker_bluetooth', ['tv_speaker'])[0], 'tv_speaker_bluetooth', 'the output in use stays in');
eq(q.setSoundCommands('tv_speaker_bluetooth').length, 1, 'and can be set again');
process.exit(fail ? 1 : 0);
