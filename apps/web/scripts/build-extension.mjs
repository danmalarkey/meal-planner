import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const targets = {
  local: 'http://localhost:4300',
  dev: 'https://meal-planner-dev.meal-planner-app.workers.dev',
  production: 'https://meal-planner.meal-planner-app.workers.dev'
};
const developmentApi = 'https://ixhcuoibzzchvbokxonf.supabase.co';
const productionApi = 'https://ugslkmbxnxtaukbwbdng.supabase.co';

const target = process.argv[2] ?? 'local';
const origin = Object.hasOwn(targets, target) ? targets[target] : null;
if (!origin) throw new Error('Choose local, dev, or production.');
const browser = process.argv[3] ?? 'chrome';
if (browser !== 'chrome' && browser !== 'safari') throw new Error('Choose chrome or safari.');
const sidePanel = browser === 'chrome';
const apiOrigin = target === 'production' ? productionApi : developmentApi;
const match = new URL(origin).hostname === 'localhost' ? 'http://localhost/*' : `${origin}/*`;

const root = new URL('../', import.meta.url);
const output = new URL(`dist/recipe-extension/${target}${sidePanel ? '' : '-safari'}/`, root);
const { version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
await mkdir(output, { recursive: true });

await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: sidePanel
    ? ['extension/worker.ts', 'extension/review.ts', 'extension/connect.ts', 'extension/session-relay.ts']
    : ['extension/popup.ts', 'extension/safari-drawer.ts', 'extension/safari-worker.ts', 'extension/safari-site.ts', 'extension/session-relay.ts'],
  outdir: fileURLToPath(output),
  bundle: true,
  format: 'iife',
  target: sidePanel ? 'chrome116' : 'safari17',
  loader: { '.html': 'text', '.css': 'text', '.scss': 'text' },
  alias: { 'npm:parse5@7.3.0': 'parse5-recipe' },
  define: {
    MEAL_PLANNER_ORIGIN: JSON.stringify(origin),
    MEAL_PLANNER_API_ORIGIN: JSON.stringify(apiOrigin),
    MEAL_PLANNER_MATCH: JSON.stringify(match)
  }
});

const name = target === 'production' ? 'Save to Meal Planner' : `Save to Meal Planner (${target})`;
const manifest = {
  manifest_version: 3,
  name,
  version,
  description: 'Review and save recipes from your current tab to Meal Planner.',
  permissions: sidePanel ? ['activeTab', 'scripting', 'storage', 'sidePanel'] : ['activeTab', 'scripting', 'storage'],
  icons: { 192: 'icon.png' },
  action: { default_title: name, default_icon: { 192: 'icon.png' }, ...(!sidePanel && { default_popup: 'popup.html' }) },
  content_scripts: [{
    matches: [match.replace(/\/\*$/, '/extension/session*')],
    js: ['session-relay.js'],
    all_frames: true,
    run_at: 'document_start'
  }],
  content_security_policy: {
    extension_pages: `script-src 'self'; object-src 'none'; base-uri 'none'; frame-src ${origin}; img-src 'self' data:;`
  },
  ...(sidePanel ? {
    minimum_chrome_version: '116',
    host_permissions: [match],
    background: { service_worker: 'worker.js' },
    side_panel: { default_path: 'review.html' }
  } : {
    optional_host_permissions: [match],
    background: { scripts: ['safari-worker.js'], preferred_environment: 'document' }
  })
};

const assets = sidePanel ? ['review.html', 'review.css', 'connect.html'] : ['popup.html', 'popup.css'];
await Promise.all([
  ...assets.map((asset) => copyFile(new URL(`extension/${asset}`, root), new URL(asset, output))),
  ...(sidePanel ? [copyFile(new URL('../../packages/design-system/_foundations.scss', root), new URL('foundations.css', output))] : []),
  copyFile(new URL('public/icon-192.png', root), new URL('icon.png', output)),
  writeFile(new URL('manifest.json', output), `${JSON.stringify(manifest, null, 2)}\n`)
]);

console.log(`Built ${name} for ${browser} at ${fileURLToPath(output)}`);
