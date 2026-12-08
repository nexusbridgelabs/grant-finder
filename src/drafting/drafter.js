// Drafting plus the voice and clarity layer:
//   1. style lint (deterministic)  2. voice match (model)  3. fact and specificity check
// The goal is a clear, specific application in the applicant's own voice, built only on
// facts they have confirmed. It is not a tool for hiding AI use: where a funder restricts
// AI-written applications, drafting switches to assist-only mode.
import { askJSON } from '../llm/adapter.js';
import { lint, wordCount } from './stylelint.js';
import { factCheck } from './factcheck.js';
import { confirmedFacts } from '../vault/vault.js';
import { aiPolicyFor } from '../ranking/aipolicy.js';

export const DEFAULT_SECTIONS = [
  { heading: 'Statement of need', limitWords: 400, prompt: 'The problem, who has it, and evidence of the need in this community.' },
  { heading: 'Project description', limitWords: 600, prompt: 'What you will do, who does it, where and when.' },
  { heading: 'Goals and outcomes', limitWords: 300, prompt: 'Measurable outcomes with numbers and dates.' },
  { heading: 'Evaluation plan', limitWords: 300, prompt: 'How you will measure the outcomes and report them.' },
  { heading: 'Organization and capacity', limitWords: 300, prompt: 'Why this applicant can deliver: history, people, partners.' },
  { heading: 'Budget narrative', limitWords: 300, prompt: 'What the money pays for, line by line, matching the budget.' },
  { heading: 'Sustainability', limitWords: 200, prompt: 'How the work continues after the grant.' },
];

const DRAFT_RULES = `Writing rules:
- Use ONLY the confirmed facts provided. Never invent numbers, names, partners, dates or outcomes.
- Where a section needs a fact that is not provided, write [[GAP: what is needed]] instead of guessing.
- Write in plain, specific language in the applicant's voice (see the samples). First person plural ("we") unless the samples differ.
- No em dashes. No stock phrases such as "delve", "tapestry", "in today's rapidly evolving landscape", "it is important to note".
- Answer the funder's priorities directly, using their terms where they fit.
- Stay under each section's word limit.`;

export async function draftApplication({ opp, brief, profile, sections = DEFAULT_SECTIONS, llm }) {
  const policy = aiPolicyFor(opp);
  const facts = confirmedFacts(profile);

  if (policy.level === 'restricted') {
    return {
      mode: 'assist-only',
      aiPolicy: policy,
      sections: sections.map((s) => ({
        ...s,
        text: '',
        guidance: `${s.prompt} Write this section yourself: this funder restricts AI-written applications. Grant Finder will still check limits, style and facts.`,
        citedFactIds: [],
        issues: [],
      })),
    };
  }

  const samples = (profile?.samples || []).slice(0, 3).map((s) => s.text.slice(0, 2500));
  const library = (profile?.library || []).filter((a) => a.approved).slice(0, 10);
  const res = await askJSON(llm, {
    task: 'draft',
    prompt: `You are drafting a grant application for the applicant below. ${DRAFT_RULES}

FUNDER AND OPPORTUNITY
Funder: ${opp.funder}
Title: ${opp.title}
Description: ${(opp.description || '').slice(0, 6000)}
Eligibility: ${(opp.eligibilityText || '').slice(0, 1500)}
Award range: ${opp.awardFloor || '?'} to ${opp.awardCeiling || '?'} USD. Deadline: ${opp.deadline || 'not stated'}.

CAMPAIGN BRIEF
${JSON.stringify({ purpose: brief.purpose, applicant: brief.applicantName, project: brief.project, beneficiaries: brief.beneficiaries, amountSought: brief.amountSought, location: brief.location, timeline: brief.timeline })}

CONFIRMED FACTS (cite by id)
<<FACTS>>${JSON.stringify(facts.map((f) => ({ id: f.id, label: f.label, value: f.value })))}<<END FACTS>>

APPROVED ANSWERS FROM PAST APPLICATIONS (reuse where they fit)
${library.map((a) => `Q: ${a.question}\nA: ${a.answer}`).join('\n\n') || '(none)'}

THE APPLICANT'S OWN WRITING SAMPLES (match this voice)
${samples.map((t, i) => `--- Sample ${i + 1} ---\n${t}`).join('\n') || '(none provided: write plainly and warmly)'}

SECTIONS TO WRITE
<<SECTIONS>>${JSON.stringify(sections)}<<END SECTIONS>>

Return JSON: {"sections":[{"heading":..., "text":..., "citedFactIds":[...], "gaps":[...]}]}`,
  });

  const byHeading = new Map((res.sections || []).map((s) => [s.heading, s]));
  const out = [];
  for (const s of sections) {
    const d = byHeading.get(s.heading) || { text: `[[GAP: ${s.prompt}]]`, citedFactIds: [] };
    const polished = await polish(d.text, { opp, facts, samples, llm });
    out.push({ ...s, text: polished.text, citedFactIds: (d.citedFactIds || []).filter((id) => facts.some((f) => f.id === id)), issues: polished.issues, words: wordCount(polished.text) });
  }
  return { mode: policy.level === 'disclose' ? 'draft-with-disclosure' : 'draft', aiPolicy: policy, sections: out };
}

// Run the three passes on any text: a model draft, or the applicant's own writing.
export async function polish(text, { opp = {}, facts = [], samples = [], llm, useModel = true }) {
  const first = lint(text);
  let current = first.text;
  const needsVoice = first.issues.some((i) => !i.fixed);

  if (llm && useModel && needsVoice) {
    try {
      const res = await askJSON(llm, {
        task: 'voice',
        prompt: `Revise this grant application passage so it reads clearly and specifically in the applicant's own voice.
Keep every fact, number, name and [[GAP: ...]] marker exactly as written. Do not add new facts.
Fix these flagged issues: ${first.issues.filter((i) => !i.fixed).map((i) => i.detail).join(' | ')}
No em dashes, no stock phrases, vary sentence length, cut filler transitions.

Applicant's writing samples:
${samples.map((t, i) => `--- Sample ${i + 1} ---\n${t.slice(0, 1500)}`).join('\n') || '(none)'}

<<TEXT>>${JSON.stringify({ text: current })}<<END TEXT>>

Return JSON: {"text": "..."}`,
      });
      if (typeof res.text === 'string' && res.text.trim()) current = res.text;
    } catch { /* keep the linted text if the model pass fails */ }
  }

  const second = lint(current);
  const allowedText = `${opp.description || ''} ${opp.eligibilityText || ''} ${opp.awardFloor || ''} ${opp.awardCeiling || ''}`;
  const issues = [...first.issues.filter((i) => i.fixed), ...second.issues, ...factCheck(second.text, { facts, allowedText })];
  return { text: second.text, issues };
}
