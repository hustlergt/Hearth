// Tests for the tvOS launch zoom's geometry (P4, src/lib/zoommath.ts): where the tile copy starts, the one transform that takes it
// to the screen's centre, and the scale that covers the 1920x1080 screen with no rounded corner showing.   Run: npm test
import {build} from 'esbuild';

const out = new URL('../node_modules/.cache-launchzoom-test.mjs', import.meta.url).pathname;
await build({entryPoints: [new URL('../src/lib/zoommath.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, platform: 'node', logLevel: 'error'});
const z = await import(out);
let fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', m); };
const near = (a, b, m, tol = 1e-6) => { const ok = Math.abs(a - b) <= tol; if (!ok) { fail++; console.log('FAIL', m, a, '!=', b); } else console.log('ok  ', m); };
const W = 1920, H = 1080;

// Does the scaled, centred rounded box cover a point (independent check: sample the screen's edge)?
function inside (px, py, s, w, h, c) {
  const hw = s * w / 2, hh = s * h / 2, rx = s * c.rx, ry = s * c.ry;
  const x = Math.abs(px - W / 2), y = Math.abs(py - H / 2);
  if (x > hw || y > hh) return false;
  if (x <= hw - rx || y <= hh - ry) return true;
  const dx = (x - (hw - rx)) / rx, dy = (y - (hh - ry)) / ry;
  return dx * dx + dy * dy <= 1 + 1e-9;
}
function coversScreen (s, w, h, c) {
  for (let i = 0; i <= 200; i++) {
    const t = i / 200;
    if (!inside(t * W, 0, s, w, h, c) || !inside(t * W, H, s, w, h, c) || !inside(0, t * H, s, w, h, c) || !inside(W, t * H, s, w, h, c)) return false;
  }
  return true;
}

// ---- corner radii from getComputedStyle ----
eq(z.cornerPx('22px', 250, 156), {rx: 22, ry: 22}, 'a plain px radius');
eq(z.cornerPx('50%', 250, 156), {rx: 125, ry: 78}, 'a single percentage is of the width and of the height');
eq(z.cornerPx('125px 78px', 250, 156), {rx: 125, ry: 78}, 'two radii (elliptical corner)');
eq(z.cornerPx('', 250, 156), {rx: 0, ry: 0}, 'no radius');
eq(z.cornerPx('nonsense', 250, 156), {rx: 0, ry: 0}, 'an unreadable radius counts as square');
eq(z.largestCorner([{rx: 4, ry: 4}, {rx: 125, ry: 10}, {rx: 2, ry: 78}, {rx: 0, ry: 0}]), {rx: 125, ry: 78}, 'the largest radius of the four corners, per axis');

// ---- cover scale ----
near(z.coverScale(250, 156, {rx: 0, ry: 0}, W, H), Math.max(W / 250, H / 156), 'a square-cornered card needs only the larger of the two ratios');
const shapes = [
  ['16:10 card, radius 22', 250, 156, {rx: 22, ry: 22}],
  ['square tile, radius 32', 180, 180, {rx: 32, ry: 32}],
  ['circle', 180, 180, {rx: 90, ry: 90}],
  ['card with 50% corners (ellipse)', 250, 156, {rx: 125, ry: 78}],
  ['radius larger than the tile (clamped)', 200, 100, {rx: 400, ry: 400}]
];
for (const [name, w, h, c] of shapes) {
  const s = z.coverScale(w, h, c, W, H);
  const cc = {rx: Math.min(c.rx, w / 2), ry: Math.min(c.ry, h / 2)};
  eq(coversScreen(s, w, h, cc), true, `${name}: the scale covers the whole screen (x${s.toFixed(3)})`);
  eq(coversScreen(s * 0.995, w, h, cc), false, `${name}: and is the smallest that does`);
}
const card = z.coverScale(250, 156, {rx: 22, ry: 22}, W, H);
eq(card > W / 250, true, 'the card\'s rounded corners push the scale past the plain width ratio');
eq(z.coverScale(0, 156, {rx: 22, ry: 22}, W, H), 1, 'a tile with no size gives 1 (no zoom maths on garbage)');
eq(z.coverScale(250, 156, {rx: 22, ry: 22}, 0, H), 1, 'no screen size gives 1');

// ---- the plan ----
// The focused card drawn at 1.12 (280 x 174.72), its centre at (400, 900)
const p = z.zoomPlan({left: 260, top: 812.64, width: 280, height: 174.72}, 250, 156, {rx: 22, ry: 22}, W, H);
near(p.from, 1.12, 'the copy starts at the scale the tile is drawn at');
near(p.left, 275, 'the untransformed copy is centred on the tile (left)');
near(p.top, 822, 'the untransformed copy is centred on the tile (top)');
eq([p.width, p.height], [250, 156], 'the copy keeps the tile\'s own size (only the transform changes)');
near(p.x, 560, 'the end move takes the tile\'s centre to the screen\'s centre (x)');
near(p.y, -360, 'the end move takes the tile\'s centre to the screen\'s centre (y)');
near(p.scale, card, 'the end scale is the cover scale');
eq(z.zoomTransform(560, -360, 9.31234567), 'translate(560px, -360px) scale(9.3123)', 'one transform: translate, then scale');
eq(z.zoomTransform(0, 0, 1.12), 'translate(0px, 0px) scale(1.12)', 'the start transform (also the shrink back)');

if (fail) { console.log(`\n${fail} failed`); process.exit(1); }
console.log('\nall passed');
