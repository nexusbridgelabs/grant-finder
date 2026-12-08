// Ready-to-submit package: the application as Markdown and printable HTML, every section as
// copy-ready text for portal fields, the review checklist, a disclosure note where needed,
// and the sources behind each fact. A person submits it; Grant Finder never does in v1.
import fs from 'node:fs';
import path from 'node:path';
import { wordCount } from '../drafting/stylelint.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const slug = (s) => String(s || 'application').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

export function buildPackage({ app, opp, brief, profile, checklist }) {
  const title = `${brief.applicantName || profile?.name || 'Applicant'}: ${opp.title}`;
  const facts = (profile?.facts || []).filter((f) => app.sections.some((s) => (s.citedFactIds || []).includes(f.id)));

  const md = [
    `# ${title}`,
    '',
    `Funder: ${opp.funder}  `,
    `Opportunity: ${opp.number ? opp.number + ' · ' : ''}${opp.url}  `,
    `Deadline: ${opp.deadline || 'see funder page'}  `,
    `Amount requested: ${brief.amountSought ? '$' + Number(brief.amountSought).toLocaleString('en-US') : 'TBD'}`,
    '',
    ...app.sections.flatMap((s) => [`## ${s.heading}`, '', s.text || '_(not written)_', '']),
    ...(app.disclosure ? ['## Use of AI tools', '', app.disclosure, ''] : []),
  ].join('\n');

  const fields = app.sections.map((s) => `=== ${s.heading} (${wordCount(s.text)} words${s.limitWords ? ` of ${s.limitWords}` : ''}, ${s.text.length} characters) ===\n${s.text}\n`).join('\n');

  const checklistMd = [
    `# Review checklist: ${opp.title}`,
    '',
    checklist.ready ? '**Ready to submit.**' : '**Not ready yet.** Open items are unchecked.',
    '',
    ...checklist.items.map((i) => `- [${i.ok ? 'x' : ' '}] ${i.label}${i.detail ? ` (${i.detail})` : ''}`),
    '',
    'Submission: a named person from the applicant submits through the funder\'s own system and certifies the contents are true.',
  ].join('\n');

  const sources = [
    `# Sources for ${opp.title}`,
    '',
    `- Opportunity listing: ${opp.url} (fetched ${opp.fetchedAt?.slice(0, 10)})`,
    '',
    '## Facts cited',
    '',
    ...facts.map((f) => `- ${f.label}: ${f.value} (source: ${f.source}; confirmed by ${f.confirmedBy || 'NOT CONFIRMED'}${f.confirmedAt ? ' on ' + f.confirmedAt.slice(0, 10) : ''})`),
  ].join('\n');

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font:12pt/1.5 Georgia,serif;max-width:7in;margin:1in auto;color:#111}h1{font-size:18pt}h2{font-size:13pt;margin-top:1.6em}
.meta{color:#444;font-size:10.5pt}@media print{body{margin:0.75in}}</style></head><body>
<h1>${esc(title)}</h1><p class="meta">Funder: ${esc(opp.funder)}<br>Deadline: ${esc(opp.deadline || 'see funder page')}<br>${esc(opp.url)}</p>
${app.sections.map((s) => `<h2>${esc(s.heading)}</h2>${String(s.text || '').split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join('')}`).join('\n')}
${app.disclosure ? `<h2>Use of AI tools</h2><p>${esc(app.disclosure)}</p>` : ''}
</body></html>`;

  return {
    folder: `${slug(brief.applicantName || profile?.name)}--${slug(opp.title)}`,
    files: {
      'application.md': md,
      'application.html': html,
      'portal-fields.txt': fields,
      'review-checklist.md': checklistMd,
      'sources.md': sources,
    },
  };
}

export function writePackage(pkg, exportsDir) {
  const dir = path.join(exportsDir, pkg.folder);
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, content] of Object.entries(pkg.files)) fs.writeFileSync(path.join(dir, name), content);
  return dir;
}

export function draftDisclosure(app) {
  const drafted = app.mode !== 'assist-only';
  return drafted
    ? 'We used an AI writing assistant to produce a first draft from facts and documents we supplied. Our staff reviewed, edited and verified every statement, number and claim in this application, and we take full responsibility for its contents.'
    : 'We wrote this application ourselves. We used software to check formatting, word limits and consistency; it did not generate the narrative.';
}
