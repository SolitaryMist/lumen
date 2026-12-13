// Copies public/ and every pieces/NNN-slug/ folder into dist/, and writes dist/pieces.json for the gallery.
import { readdirSync, readFileSync, existsSync, rmSync, mkdirSync, cpSync, writeFileSync } from 'node:fs';
const out = 'dist';
rmSync(out, { recursive: true, force: true }); mkdirSync(out);
cpSync('public', out, { recursive: true });
const list = [];
for (const d of readdirSync('pieces', { withFileTypes: true })) {
  if (!d.isDirectory() || !/^\d{3}-/.test(d.name)) continue;
  if (!existsSync(`pieces/${d.name}/index.html`)) continue;
  let meta = {};
  try { meta = JSON.parse(readFileSync(`pieces/${d.name}/meta.json`, 'utf8')); } catch {}
  cpSync(`pieces/${d.name}`, `${out}/${d.name}`, { recursive: true });
  const code = {};
  const pick = (k, dir, re) => { const dd = `pieces/${d.name}${dir}`; if (!existsSync(dd)) return; const f = readdirSync(dd).find(n => re.test(n)); if (f) code[k] = `/${d.name}${dir}/${f}`; };
  pick('web', '', /^index\.html$/); pick('swiftui', '/swiftui', /\.swift$/); pick('compose', '/android', /\.kt$/); pick('react', '/react', /\.jsx$/); pick('vue', '/vue', /\.vue$/);
  const poster = ['card.webp', 'card.png', 'og.png', 'preview.gif'].map(f => existsSync(`pieces/${d.name}/${f}`) ? `/${d.name}/${f}` : '').find(Boolean) || '';
  list.push({ code, slug: d.name, no: d.name.slice(0, 3), title: meta.title || d.name.slice(4).replace(/-/g, ' '), subtitle: meta.subtitle || '', subtitle_zh: meta.subtitle_zh || '', note: meta.note || '', note_zh: meta.note_zh || '', featured: Boolean(meta.featured), date: meta.date || '', tags: meta.tags || [], poster });
}
list.sort((a, b) => b.slug.localeCompare(a.slug));
writeFileSync(`${out}/pieces.json`, JSON.stringify(list, null, 2));

const SITE = 'https://lumen-motion.vercel.app';
const escXml = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rssItems = list.map(p => {
  const pub = p.date ? new Date(`${p.date}T00:00:00Z`).toUTCString() : new Date().toUTCString();
  const desc = p.subtitle || p.note || `Motion & interaction study No. ${p.no} — ${p.title}`;
  return `    <item>
      <title>${escXml(`No. ${p.no} — ${p.title}`)}</title>
      <link>${SITE}/#${escXml(p.slug)}</link>
      <guid isPermaLink="false">${SITE}/${escXml(p.slug)}/</guid>
      <pubDate>${pub}</pubDate>
      <description>${escXml(desc)}</description>
    </item>`;
}).join('\n');
const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Lumen — Where light learns to move.</title>
    <link>${SITE}/</link>
    <atom:link href="${SITE}/rss.xml" rel="self" type="application/rss+xml"/>
    <description>Motion, interaction and shader studies in Web, SwiftUI, Compose, React and Vue by @aldininin.</description>
    <language>en</language>
${rssItems}
  </channel>
</rss>
`;
writeFileSync(`${out}/rss.xml`, rss);
console.log(`Built ${list.length} piece(s) + rss.xml.`);
