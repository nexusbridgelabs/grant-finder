// Funder rules on AI-written applications. Each opportunity gets one of three levels:
//   allowed     - AI drafting is fine; no disclosure asked for.
//   disclose    - AI help is allowed, but the applicant should say how it was used.
//   restricted  - The funder discourages or penalizes AI-generated applications:
//                 Grant Finder switches to assist-only mode (no narrative drafting).
//
// The agency rules below were noted from memory when this file was written and MUST be
// checked against the funder's current notice before relying on them. Override any
// opportunity's level by hand in the app.
const RULES = [
  { match: (o) => /^HHS-NIH|^NIH/i.test(o.agencyCode || '') || /national institutes of health/i.test(o.funder || ''),
    level: 'restricted',
    note: 'NIH (2025 notice NOT-OD-25-132, to verify): applications substantially developed by AI are not considered original; NIH may use detection tools.' },
  { match: (o) => /^NSF/i.test(o.agencyCode || '') || /national science foundation/i.test(o.funder || ''),
    level: 'disclose',
    note: 'NSF (to verify): proposers are encouraged to disclose how generative AI was used.' },
];

const TEXT_SIGNALS = [
  { re: /(must not|may not|shall not|prohibit\w*)[^.]{0,60}(artificial intelligence|\bAI\b|generative)/i, level: 'restricted' },
  { re: /(disclose|disclosure|indicate)[^.]{0,80}(artificial intelligence|\bAI\b|generative)/i, level: 'disclose' },
];

export function aiPolicyFor(opp) {
  if (opp.aiPolicyOverride) return { level: opp.aiPolicyOverride, note: 'Set by hand.' };
  for (const r of RULES) if (r.match(opp)) return { level: r.level, note: r.note };
  const text = `${opp.description || ''} ${opp.eligibilityText || ''}`;
  for (const s of TEXT_SIGNALS) if (s.re.test(text)) return { level: s.level, note: 'The funder text mentions AI use; read it before drafting.' };
  return { level: 'allowed', note: 'No AI rule found in the listing. Check the full guidelines before submitting.' };
}
