import chromeZip from './downloads/save-to-meal-planner-chrome-0.1.2.zip';
import devChromeZip from './downloads/save-to-meal-planner-chrome-dev-0.1.2.zip';
import safariZip from './downloads/save-to-meal-planner-safari-0.1.2.zip';
import devSafariZip from './downloads/save-to-meal-planner-safari-dev-0.1.2.zip';

const downloadPrefix = '/api/extension-downloads/';
const downloadsByProject = new Map([
  ['https://ugslkmbxnxtaukbwbdng.supabase.co', {
    chrome: { filename: 'save-to-meal-planner-chrome-0.1.2.zip', zip: chromeZip },
    safari: { filename: 'save-to-meal-planner-safari-0.1.2.zip', zip: safariZip }
  }],
  ['https://ixhcuoibzzchvbokxonf.supabase.co', {
    chrome: { filename: 'save-to-meal-planner-chrome-dev-0.1.2.zip', zip: devChromeZip },
    safari: { filename: 'save-to-meal-planner-safari-dev-0.1.2.zip', zip: devSafariZip }
  }]
]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(downloadPrefix)) {
      return env.ASSETS.fetch(request);
    }

    const browser = url.pathname.slice(downloadPrefix.length);
    if (browser !== 'chrome' && browser !== 'safari') return new Response(null, { status: 404 });
    if (request.method !== 'GET') {
      return new Response(null, { status: 405, headers: { Allow: 'GET' } });
    }

    const authorization = request.headers.get('Authorization');
    if (!authorization?.match(/^Bearer \S+$/i)) return new Response(null, { status: 401 });

    try {
      // Use the same Supabase project as the app served by this Worker.
      const runtime = await env.ASSETS.fetch(new URL('/env.js', url));
      const config = await runtime.text();
      const supabaseUrl = config.match(/supabaseUrl:\s*"(https:\/\/[a-z0-9-]+\.supabase\.co)"/)?.[1];
      const apikey = config.match(/supabaseAnonKey:\s*"([A-Za-z0-9_.-]+)"/)?.[1];
      const download = downloadsByProject.get(supabaseUrl)?.[browser];
      if (!runtime.ok || !download || !apikey) return new Response(null, { status: 503 });

      const response = await fetch(new URL('/auth/v1/user', supabaseUrl), {
        headers: { Authorization: authorization, apikey },
        redirect: 'manual',
        signal: AbortSignal.timeout(5_000)
      });
      if (response.status === 401 || response.status === 403) return new Response(null, { status: 401 });
      if (!response.ok) return new Response(null, { status: 503 });

      const user = await response.json();
      if (!user?.id || user.is_anonymous) return new Response(null, { status: 401 });

      return new Response(download.zip, {
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="${download.filename}"`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff'
        }
      });
    } catch {
      return new Response(null, { status: 503 });
    }
  }
};
