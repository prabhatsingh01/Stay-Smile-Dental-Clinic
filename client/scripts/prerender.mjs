// Build step (runs after `vite build`): writes one HTML file per public page with that page's own <title>,
// meta description, canonical URL, Open Graph / Twitter tags and schema.org structured data, plus a small
// static summary (heading, text, links, phone numbers) inside #root for crawlers that do not run JavaScript.
// Also writes sitemap.xml and robots.txt. React takes over as soon as the page loads.
//
//   dist/index.html            home page
//   dist/<path>.html           other pages (served at /<path> by Vercel cleanUrls and by the Node server)
//   dist/app.html              plain app shell for every other URL (admin, 404)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_PATHS, SITE_URL, NAP, pageMeta } from '../src/seo/meta.js';
import { TREATMENTS } from '../src/data/content.js';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const shell = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

const NAV = [
  ['/', 'Home'], ['/about', 'About Us'], ['/treatments', 'Treatments'], ['/doctor', 'Doctor'], ['/gallery', 'Gallery'],
  ['/testimonials', 'Testimonials'], ['/contact', 'Contact'], ['/appointment', 'Book an Appointment'],
];

function render(p) {
  const m = pageMeta(p, null);
  const head = [
    `<link data-pre rel="canonical" href="${esc(m.canonical)}" />`,
    `<meta data-pre name="robots" content="index, follow, max-image-preview:large" />`,
    `<meta data-pre property="og:type" content="${p === '/' ? 'website' : 'article'}" />`,
    `<meta data-pre property="og:site_name" content="Stay Smile Dental Care" />`,
    `<meta data-pre property="og:locale" content="en_IN" />`,
    `<meta data-pre property="og:title" content="${esc(m.title)}" />`,
    `<meta data-pre property="og:description" content="${esc(m.description)}" />`,
    `<meta data-pre property="og:url" content="${esc(m.canonical)}" />`,
    `<meta data-pre property="og:image" content="${esc(m.image)}" />`,
    `<meta data-pre name="twitter:card" content="summary_large_image" />`,
    `<meta data-pre name="twitter:title" content="${esc(m.title)}" />`,
    `<meta data-pre name="twitter:description" content="${esc(m.description)}" />`,
    `<meta data-pre name="twitter:image" content="${esc(m.image)}" />`,
    ...m.schema.map((s) => `<script data-pre type="application/ld+json">${json(s)}</script>`),
  ].join('\n    ');
  const links = (p.startsWith('/treatments') ? [...NAV, ...TREATMENTS.map((t) => [`/treatments/${t.slug}`, t.name])] : NAV)
    .map(([href, label]) => `<li><a href="${href}">${esc(label)}</a></li>`)
    .join('');
  const body = `<noscript><main style="font-family:system-ui,sans-serif;max-width:860px;margin:0 auto;padding:24px">
      <h1>${esc(m.h1)}</h1>
      <p>${esc(m.description)}</p>
      <p>${esc(NAP.name)}, ${esc(NAP.street)}, ${esc(NAP.locality)} ${esc(NAP.postalCode)}. Phone: ${NAP.phones.map((t) => `<a href="tel:${t.replace(/[^\d+]/g, '')}">${esc(t)}</a>`).join(' / ')}</p>
      <nav aria-label="Site"><ul>${links}</ul></nav>
    </main></noscript>`;
  return shell
    .replace(/<title data-pre>[^<]*<\/title>/, `<title data-pre>${esc(m.title)}</title>`)
    .replace(/<meta data-pre name="description" content="[^"]*" \/>/, `<meta data-pre name="description" content="${esc(m.description)}" />`)
    .replace('<!--prerender-head-->', head)
    .replace('<!--prerender-body-->', body);
}

// The plain shell first (before index.html is overwritten by the home page).
fs.writeFileSync(path.join(dist, 'app.html'), shell.replace('<!--prerender-head-->', '').replace('<!--prerender-body-->', ''));
for (const p of PUBLIC_PATHS) {
  const file = p === '/' ? path.join(dist, 'index.html') : path.join(dist, `${p.slice(1)}.html`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, render(p));
}

const today = new Date().toISOString().slice(0, 10);
const prio = (p) => (p === '/' ? '1.0' : p === '/treatments' || p === '/appointment' || p === '/contact' ? '0.9' : p.startsWith('/treatments/') ? '0.8' : '0.7');
fs.writeFileSync(
  path.join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PUBLIC_PATHS.map((p) => `  <url><loc>${SITE_URL}${p === '/' ? '/' : p}</loc><lastmod>${today}</lastmod><priority>${prio(p)}</priority></url>`).join('\n')}\n</urlset>\n`,
);
fs.writeFileSync(
  path.join(dist, 'robots.txt'),
  `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /staff\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`,
);
console.log(`[prerender] ${PUBLIC_PATHS.length} pages, sitemap.xml and robots.txt for ${SITE_URL}`);
