import { base } from '$app/paths';
import { getSiteOrigin } from '$lib/server/config.js';

export function GET() {
  const origin = getSiteOrigin();
  const rootPath = base || '/';
  const routes = [
    { path: rootPath, changefreq: 'always', priority: '1.0' },
    { path: `${base}/blocks`, changefreq: 'always', priority: '0.9' },
    { path: `${base}/mempool`, changefreq: 'always', priority: '0.8' },
    { path: `${base}/analytics`, changefreq: 'hourly', priority: '0.8' },
    { path: `${base}/ecosystem`, changefreq: 'hourly', priority: '0.8' },
    { path: `${base}/about`, changefreq: 'monthly', priority: '0.6' }
  ];

  const urls = routes
    .map(
      (r) =>
        `  <url>\n    <loc>${origin}${r.path}</loc>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    }
  });
}
