import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DB_PATH = process.env.CONTENT_DB || '/home/izzy/isidore-content/content.db';
const SCRIPT_DIR = path.dirname(new URL(import.meta.url).pathname);
const CANDIDATES_DIR = path.join(SCRIPT_DIR, 'candidates');
const outIdx = process.argv.indexOf('--out');
const OUT_PATH = outIdx !== -1 && process.argv[outIdx + 1]
  ? process.argv[outIdx + 1]
  : path.join(SCRIPT_DIR, 'manifest.json');

// Explicit PII / non-user exclusions (never include in manifest)
const EXCLUDED_MEDIA_IDS = new Set([
  142, // Dominion Energy employee roster (PII)
  124, // Scan_2017-03-09_11.21.52.jpg (fraternity budget form with personal names)
  114, // beach-clean-up-lesson.png (third-party classroom worksheet)
]);

// Already-approved/published covers (never downgrade)
const APPROVED_COVERS = new Set([147, 148, 98, 149, 102, 150, 151]);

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

function rateMedia(file, coverMid, mid, caption) {
  const low = (file || '').toLowerCase();
  if (APPROVED_COVERS.has(Number(mid))) {
    return { tier: 'high', notes: 'Approved published cover' };
  }
  if (coverMid && String(mid) === String(coverMid)) {
    return { tier: 'high', notes: 'Current cover' };
  }
  if (/plot|graph|chart|diagram|flow|waveform|schematic|dashboard|figures|plan|bode|hysteresis|current/.test(low)) {
    return { tier: 'high', notes: caption || 'Real technical plot/diagram/waveform' };
  }
  if (/hatch|debond|circuit|simulation|experimental|iv-curve|ica|uts/.test(low)) {
    return { tier: 'high', notes: caption || 'Real lab/project figure or microscopy' };
  }
  if (/power_measurement|20250417_|20260114_|pxl_|dockdogs|dogdiving_draft|primitive_prey|screenshot/.test(low)) {
    return { tier: 'medium', notes: caption || 'Real photo/screenshot — may need crop or PII check' };
  }
  if (/2b|4a|4b|logic_table/.test(low)) {
    return { tier: 'medium', notes: caption || 'Coursework figure/photo — verify clarity & crop' };
  }
  if (/scan_|page|draft|memo|resume|worksheet|lesson|budget/.test(low)) {
    return { tier: 'low', notes: caption || 'Text-heavy scan or marginal candidate' };
  }
  return { tier: 'uncertain', notes: caption || 'Review quality/origin/PII before use' };
}

function rateCandidatePng(slug, file) {
  const lowEmb = file.toLowerCase();
  if (lowEmb.includes('_emb-')) {
    if (/practical_waveforms|la10_waveform|bode_plot|schematic|lab10_report|hw8_solar|larocco_undergrad_research|ece4501_paper_presentation/.test(lowEmb)) {
      return { tier: 'high', notes: `Embedded PDF figure/photo (${file})` };
    }
    if (/tallyhoo_pitch|ai_safety_hackathon|apma_3100|deliverable_2|federal_budget|module4-ica|hw1_|hw9_/.test(lowEmb)) {
      return { tier: 'medium', notes: `Embedded PDF image (${file}) — check crop/context/PII` };
    }
    return { tier: 'uncertain', notes: `Embedded PDF image (${file}) — verify quality & PII` };
  }
  const low = file.toLowerCase();
  if (/schematic|waveform|gantt_chart|bode_plot/.test(low)) {
    return { tier: 'high', notes: `Extracted PDF visual (${file})` };
  }
  if (/lab10_report|hw8_solar|research_report|project_plan|apma3100_p2|deliverable_2|final_pres|incident_deck|paper_pres/.test(low)) {
    const m = low.match(/_p(\d+)\.png$/);
    const pg = m ? Number(m[1]) : 1;
    if (pg === 1) return { tier: 'low', notes: 'PDF page 1 (likely title/text) — review or skip' };
    return { tier: 'medium', notes: `Extracted PDF page ${pg} — check for figures/plots & crop` };
  }
  if (/apma3100_p1|hw1|hw9|module4_code|federal_budget|week_3|project_summary/.test(low)) {
    return { tier: 'low', notes: `Extracted PDF page (${file}) — likely text/code/table` };
  }
  if (/draft_1|ethics_statement|boeing_whistleblower/.test(low)) {
    return { tier: 'low', notes: 'Text-heavy essay page — verify if any figures' };
  }
  return { tier: 'uncertain', notes: `Extracted PDF candidate (${file}) — verify quality & PII` };
}

const outProjects = projects.map((p) => {
  const coverMid = p.cover && p.cover.startsWith('media:') ? Number(p.cover.split(':')[1]) : null;
  const seen = new Set();
  const candidates = [];

  if (coverMid && !EXCLUDED_MEDIA_IDS.has(coverMid)) {
    const cm = mediaByIdStmt.get(coverMid);
    if (cm && (cm.mime || '').startsWith('image/')) {
      seen.add(cm.id);
      const r = rateMedia(cm.file, coverMid, cm.id, '');
      candidates.push({
        id: `media:${cm.id}`,
        media_id: cm.id,
        filename: cm.file,
        orig_name: cm.orig_name,
        src: `/media/${encodeURIComponent(cm.file)}`,
        mime: cm.mime,
        bytes: cm.bytes,
        is_current_cover: true,
        tier: r.tier,
        notes: r.notes,
      });
    }
  }

  for (const a of assetsStmt.all(p.id)) {
    if (seen.has(a.media_id) || EXCLUDED_MEDIA_IDS.has(a.media_id)) continue;
    if (!(a.mime || '').startsWith('image/')) continue;
    seen.add(a.media_id);
    const r = rateMedia(a.file, coverMid, a.media_id, a.caption);
    candidates.push({
      id: `media:${a.media_id}`,
      media_id: a.media_id,
      filename: a.file,
      orig_name: a.orig_name,
      src: `/media/${encodeURIComponent(a.file)}`,
      mime: a.mime,
      bytes: a.bytes,
      is_current_cover: false,
      tier: r.tier,
      notes: r.notes,
    });
  }

  const slugCandDir = path.join(CANDIDATES_DIR, p.slug);
  if (fs.existsSync(slugCandDir)) {
    const files = fs.readdirSync(slugCandDir)
      .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
      .sort();
    for (const f of files) {
      const stat = fs.statSync(path.join(slugCandDir, f));
      const r = rateCandidatePng(p.slug, f);
      candidates.push({
        id: `cand:${p.slug}/${f}`,
        media_id: null,
        filename: f,
        orig_name: f,
        src: `./candidates/${encodeURIComponent(p.slug)}/${encodeURIComponent(f)}`,
        mime: /\.jpe?g$/i.test(f) ? 'image/jpeg' : /\.webp$/i.test(f) ? 'image/webp' : 'image/png',
        bytes: stat.size,
        is_current_cover: false,
        tier: r.tier,
        notes: r.notes,
      });
    }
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

const tierCounts = { high: 0, medium: 0, low: 0, uncertain: 0 };
let totalCands = 0;
for (const p of outProjects) {
  for (const c of p.candidates) {
    tierCounts[c.tier] = (tierCounts[c.tier] || 0) + 1;
    totalCands += 1;
  }
}

const manifest = {
  generated_at: new Date().toISOString(),
  media_base_url: '',
  project_count: outProjects.length,
  candidate_count: totalCands,
  tier_counts: tierCounts,
  projects: outProjects,
};

fs.writeFileSync(OUT_PATH, JSON.stringify(manifest, null, 2));
console.log(`Wrote ${OUT_PATH} (${outProjects.length} projects, ${totalCands} candidates: ${JSON.stringify(tierCounts)})`);
