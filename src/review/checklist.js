// Review checklist: what must be true before an application is ready to submit.
import { wordCount } from '../drafting/stylelint.js';
import { checkEligibility } from '../ranking/eligibility.js';
import { aiPolicyFor } from '../ranking/aipolicy.js';

export function reviewChecklist(app, { opp, brief, profile, today = new Date() }) {
  const items = [];
  const add = (id, label, ok, detail = '', blocking = true) => items.push({ id, label, ok: Boolean(ok), detail, blocking });

  const elig = checkEligibility(opp, app.scenario || brief.entityType || brief.entityScenarios?.[0] || 'individual', brief);
  add('eligibility', 'Applicant is eligible', elig.status === 'eligible', elig.reason);

  const daysLeft = opp.deadline ? Math.floor((Date.parse(opp.deadline) - today.getTime()) / 864e5) : null;
  add('deadline', 'Deadline has not passed', daysLeft === null || daysLeft >= 0,
    daysLeft === null ? 'No deadline listed: confirm on the funder page.' : `${daysLeft} days left (${opp.deadline}).`);

  for (const s of app.sections) {
    const w = wordCount(s.text);
    add(`present:${s.heading}`, `"${s.heading}" is written`, w > 0, w ? `${w} words` : 'Empty');
    if (s.limitWords) add(`limit:${s.heading}`, `"${s.heading}" is within ${s.limitWords} words`, w <= s.limitWords, `${w} of ${s.limitWords}`);
  }

  const gaps = app.sections.flatMap((s) => (s.text.match(/\[\[GAP:[^\]]*\]\]/g) || []).map((g) => `${s.heading}: ${g.slice(7, -2).trim()}`));
  add('gaps', 'No missing facts left', gaps.length === 0, gaps.join('; '));

  const unsupported = app.sections.flatMap((s) => (s.issues || []).filter((i) => i.rule === 'unsupported-number').map((i) => `${s.heading}: ${i.detail}`));
  add('facts', 'Every number traces to a confirmed fact', unsupported.length === 0, unsupported.join(' '));

  const styleOpen = app.sections.reduce((n, s) => n + (s.issues || []).filter((i) => !i.fixed && !['gap', 'unsupported-number'].includes(i.rule)).length, 0);
  add('style', 'Style and clarity flags reviewed', styleOpen === 0 || app.styleReviewed, `${styleOpen} open flags`, false);

  const policy = aiPolicyFor(opp);
  if (policy.level === 'disclose') add('ai-disclosure', 'AI-use disclosure written and accurate', Boolean(app.disclosure?.trim()), policy.note);
  if (policy.level === 'restricted') add('ai-restricted', 'Narrative written by the applicant (funder restricts AI drafting)', app.mode === 'assist-only', policy.note);

  const unconfirmed = (profile?.facts || []).filter((f) => !f.confirmed && app.sections.some((s) => (s.citedFactIds || []).includes(f.id)));
  add('confirmed', 'All cited facts are confirmed', unconfirmed.length === 0, unconfirmed.map((f) => f.label).join(', '));

  add('approval', 'Approved by a named person', Boolean(app.approvedBy), app.approvedBy ? `Approved by ${app.approvedBy} on ${app.approvedAt?.slice(0, 10)}` : 'Not yet approved');

  const ready = items.filter((i) => i.blocking).every((i) => i.ok);
  return { ready, items };
}
