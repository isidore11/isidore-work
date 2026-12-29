import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DB_PATH = process.env.CONTENT_DB || '/home/izzy/isidore-content/content.db';
const outIdx = process.argv.indexOf('--out');
const OUT_PATH = outIdx !== -1 && process.argv[outIdx + 1]
  ? process.argv[outIdx + 1]
  : path.join(path.dirname(new URL(import.meta.url).pathname), 'manifest.json');

const db = new DatabaseSync(DB_PATH, { readOnly: true });

const projects = db.prepare(`
  SELECT id, slug, name, domain_slug, cover, featured
  FROM projects
  WHERE visible = 1
  ORDER BY featured DESC, domain_slug, slug
`).all();

const assetsStmt = db.prepare(`
  SELECT a.id, a.type, a.media_id, a.caption, m.file, m.orig_name, m.mime, m.bytes
  FROM assets a
  JOIN media m ON m.id = a.media_id
  WHERE a.project_id = ?
  ORDER BY a.sort_order, a.id
`);

const mediaByIdStmt = db.prepare(`SELECT id, file, orig_name, mime, bytes FROM media WHERE id = ?`);

function guessTier(file, coverMid, mid) {
  const low = (file || '').toLowerCase();
  if (coverMid && String(mid) === String(coverMid)) return 'high';
  if (/plot|graph|chart|diagram|flow|waveform|schematic|dashboard|figures|plan/.test(low)) return 'high';
  if (/crop|ica|uts|iv-curve|bode|sim/.test(low)) return 'medium';
  if (/scan_|page|draft|memo|resume|worksheet|lesson|budget/.test(low)) return 'low';
  return 'uncertain';
}

const outProjects = projects.map((p) => {
  const coverMid = p.cover && p.cover.startsWith('media:') ? p.cover.split(':')[1] : null;
  const seen = new Set();
  const candidates = [];

  if (coverMid) {
    const cm = mediaByIdStmt.get(Number(coverMid));
    if (cm && (cm.mime || '').startsWith('image/')) {
      seen.add(cm.id);
      candidates.push({
        id: `media:${cm.id}`,
        media_id: cm.id,
        filename: cm.file,
        orig_name: cm.orig_name,
        src: `/media/${encodeURIComponent(cm.file)}`,
        mime: cm.mime,
        bytes: cm.bytes,
        is_current_cover: true,
        tier: 'high',
        notes: 'Current cover',
      });
    }
  }

  for (const a of assetsStmt.all(p.id)) {
    if (seen.has(a.media_id)) continue;
    if (!(a.mime || '').startsWith('image/')) continue;
    seen.add(a.media_id);
    candidates.push({
      id: `media:${a.media_id}`,
      media_id: a.media_id,
      filename: a.file,
      orig_name: a.orig_name,
      src: `/media/${encodeURIComponent(a.file)}`,
      mime: a.mime,
      bytes: a.bytes,
      is_current_cover: false,
      tier: guessTier(a.file, coverMid, a.media_id),
      notes: a.caption || '',
    });
  }

  return {
    slug: p.slug,
    name: p.name,
    domain: p.domain_slug,
    featured: Boolean(p.featured),
    cover: p.cover || '',
    candidates,
  };
});

const manifest = {
  generated_at: new Date().toISOString(),
  media_base_url: 'https://isidore.work',
  project_count: outProjects.length,
  projects: outProjects,
};

fs.writeFileSync(OUT_PATH, JSON.stringify(manifest, null, 2));
console.log(`Wrote ${OUT_PATH} (${outProjects.length} projects)`);
