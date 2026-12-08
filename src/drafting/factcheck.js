// Pass 3 of the voice and clarity layer: every number in a draft must trace back to a
// confirmed fact or the funder's own text, and vague claims get flagged for real figures.
const NUM = /\$?\d[\d,]*(?:\.\d+)?\s?%?(?:\s?(?:k|m|million|thousand))?/gi;

const norm = (s) => String(s).toLowerCase().replace(/[$,\s%]/g, '').replace(/\.0+$/, '');

const VAGUE = [
  /\bmany (students|people|families|residents|participants|animals)\b/i,
  /\bnumerous\b/i,
  /\ba (significant|large|growing) number of\b/i,
  /\bvarious\b/i,
  /\b(significantly|dramatically|greatly) (improve|increase|reduce)\w*\b/i,
  /\bmeaningful impact\b/i,
  /\bwide range of\b/i,
];

export function factCheck(text, { facts = [], allowedText = '' } = {}) {
  const pool = new Set();
  const addAll = (s) => (String(s).match(NUM) || []).forEach((n) => pool.add(norm(n)));
  facts.forEach((f) => { addAll(f.value); addAll(f.label); });
  addAll(allowedText);

  const issues = [];
  const seen = new Set();
  for (const raw of String(text).match(NUM) || []) {
    const n = norm(raw);
    if (!n || seen.has(n)) continue;
    seen.add(n);
    const plain = Number(n.replace(/[a-z]/g, ''));
    if (Number.isFinite(plain) && plain <= 12 && !raw.includes('$') && !raw.includes('%')) continue;
    if (!pool.has(n)) issues.push({ rule: 'unsupported-number', fixed: false, detail: `"${raw.trim()}" is not in your confirmed facts or the funder's text. Confirm it in the vault or remove it.` });
  }
  for (const re of VAGUE) {
    const m = String(text).match(re);
    if (m) issues.push({ rule: 'vague-claim', fixed: false, detail: `"${m[0]}" is vague. Replace it with a real number from your vault.` });
  }
  const gaps = (String(text).match(/\[\[GAP:[^\]]*\]\]/g) || []);
  gaps.forEach((g) => issues.push({ rule: 'gap', fixed: false, detail: `Missing fact: ${g.slice(7, -2).trim()}` }));
  return issues;
}
