// Bundles the Quick Panel into build/panel/app/app.js (scripts/package-panel.sh).
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
await build({
	entryPoints: [here('./main.ts')], bundle: true, format: 'iife', target: 'chrome68', outfile: here('../build/panel/app/app.js'), logLevel: 'warning',
	plugins: [{name: 'small-exec', setup (b) { b.onResolve({filter: /^\.\/apps$/}, () => ({path: here('./exec.ts')})); }}]
});
