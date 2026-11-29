// Tests for src/lib/drawer.ts (the app drawer's grid navigation).   Run: npm test
import {build} from 'esbuild';
const out = new URL('../node_modules/.cache-drawer-test.mjs', import.meta.url).pathname;
await build({entryPoints: [new URL('../src/lib/drawer.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error'});
const d = await import(out);
let fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', m); };

// 25 tiles, 11 per line: lines 0-10, 11-21, 22-24
eq(d.drawerStep(0, 'left', 25, 11), 0, 'left on the first tile stays (no looping)');
eq(d.drawerStep(24, 'right', 25, 11), 24, 'right on the last tile stays');
eq(d.drawerStep(10, 'right', 25, 11), 11, 'right at the end of a line goes on to the next line');
eq(d.drawerStep(3, 'up', 25, 11), 'close', 'up on the top line closes the drawer');
eq(d.drawerStep(14, 'up', 25, 11), 3, 'up goes one line up, same column');
eq(d.drawerStep(3, 'down', 25, 11), 14, 'down goes one line down, same column');
eq(d.drawerStep(19, 'down', 25, 11), 24, 'down onto a shorter last line lands on its last tile');
eq(d.drawerStep(23, 'down', 25, 11), 23, 'down on the last line stays');
eq(d.drawerStep(40, 'left', 25, 11), 23, 'an index past the end (an app was uninstalled) is clamped first');
eq(d.drawerStep(0, 'down', 0, 11), 0, 'an empty drawer does not break');
eq(d.drawerStep(0, 'up', 0, 11), 'close', 'up in an empty drawer closes it');
console.log(fail ? `${fail} FAILED` : 'all ok');
process.exit(fail ? 1 : 0);
