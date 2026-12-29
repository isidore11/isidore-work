import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const DB_PATH = process.env.CONTENT_DB || '/home/izzy/isidore-content/content.db';
const MEDIA_DIR = process.env.MEDIA_DIR || '/home/izzy/isidore-content/media';
const args = process.argv.slice(2);
const apply = args.includes('--apply');
const fileArg = args.find((a) => !a.startsWith('--')) || 'review_decisions.json';

if (!fs.existsSync(fileArg)) {
  console.error(`Decisions file not found: ${fileArg}`);
  process.exit(1);
}

const decisions = JSON.parse(fs.readFileSync(fileArg, 'utf8'));
const entries = Object.entries(decisions.projects || {});
console.log(`${apply ? 'APPLY' : 'DRY RUN'}: ${entries.length} project decision(s)`);

const db = new DatabaseSync(DB_PATH, { readOnly: !apply });
const now = new Date().toISOString();

for (const [slug, d] of entries) {
  const proj = db.prepare('SELECT id, cover FROM projects WHERE slug = ?').get(slug);
  if (!proj) {
    console.log(`  [SKIP] Unknown slug: ${slug}`);
    continue;
  }

  let nextCover = d.cover ?? proj.cover;

  if (d.cropped_data_url && d.cropped_filename) {
    const base64 = d.cropped_data_url.split(',')[1];
    const buf = Buffer.from(base64, 'base64');
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    if (apply) {
      const dest = path.join(MEDIA_DIR, path.basename(d.cropped_filename));
      fs.writeFileSync(dest, buf);
      let row = db.prepare('SELECT id FROM media WHERE file = ?').get(path.basename(d.cropped_filename));
      if (!row) {
        const res = db.prepare(
          'INSERT INTO media (file, orig_name, mime, bytes, sha256, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(path.basename(d.cropped_filename), path.basename(d.cropped_filename), 'image/png', buf.length, sha, now);
        row = { id: Number(res.lastInsertRowid) };
      }
      nextCover = `media:${row.id}`;
      console.log(`  [CROP] ${slug}: saved ${path.basename(d.cropped_filename)} -> ${nextCover} (${buf.length}B)`);
    } else {
      console.log(`  [WOULD CROP] ${slug}: ${path.basename(d.cropped_filename)} (${buf.length}B)`);
    }
  }

  if (nextCover !== proj.cover) {
    console.log(`  [COVER] ${slug}: ${proj.cover || '(blank)'} -> ${nextCover || '(blank)'}`);
    if (apply) {
      db.prepare('UPDATE projects SET cover = ?, updated_at = ? WHERE slug = ?').run(nextCover, now, slug);
    }
  }
}

console.log(apply ? 'Done. Run `node admin/publish.mjs` to deploy.' : 'Dry run complete. Pass --apply to write changes.');
