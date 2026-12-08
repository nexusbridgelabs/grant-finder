// Campaign builder: one sentence of intent in, a campaign brief out.
// A deterministic first pass always runs; the model refines it when available.
import { askJSON } from '../llm/adapter.js';
import { ENTITY_TYPES } from './entities.js';

const STOP = new Set(('a an the to for of and or in on at by with from about related grants grant fund funding ' +
  'funds called named find explore options opportunities our my we i that this program project course ca').split(' '));

// Topic words that widen a search, and the Grants.gov funding categories they map to.
const DOMAINS = [
  { match: /robot|stem|coding|computer science|engineering/i, terms: ['robotics', 'STEM education', 'engineering', 'computer science', 'career technical education'], categories: ['ED', 'ST'] },
  { match: /school|student|k-12|classroom|teacher|course/i, terms: ['K-12 education', 'after school'], categories: ['ED'] },
  { match: /solar|photovoltaic|\bpv\b/i, terms: ['solar', 'photovoltaic', 'solar energy technologies', 'renewable energy', 'clean energy', 'energy storage'], categories: ['EN', 'ST', 'ENV'] },
  { match: /green energy|renewable|clean energy|climate/i, terms: ['renewable energy', 'clean energy', 'energy efficiency', 'decarbonization'], categories: ['EN', 'ENV', 'ST'] },
  { match: /animal|rescue|shelter|wildlife|pet/i, terms: ['animal welfare', 'animal shelter', 'wildlife rescue', 'humane'], categories: ['NR', 'ENV'] },
  { match: /research|develop|testing|prototype|r&d/i, terms: ['research and development', 'SBIR', 'STTR', 'technology demonstration'], categories: ['ST'] },
];

const STATES = { CA: 'California', AZ: 'Arizona', NV: 'Nevada', OR: 'Oregon', WA: 'Washington', TX: 'Texas', NY: 'New York', FL: 'Florida' };

export function parsePurpose(purpose) {
  const text = purpose.trim();
  const brief = {
    purpose: text,
    applicantName: null,
    entityType: null,
    entityScenarios: [],
    location: { city: null, county: null, state: null },
    project: null,
    beneficiaries: null,
    amountSought: null,
    timeline: null,
    mode: 'explore',
    keywords: [],
    fundingCategories: [],
    followUpQuestions: [],
    neededEvidence: [],
  };

  const loc = text.match(/\bin ([A-Z][a-zA-Z .'-]+?),\s*([A-Z]{2})\b/);
  if (loc) {
    brief.location.city = loc[1].trim();
    brief.location.state = loc[2];
  }

  const named = text.match(/\bcalled (?:the )?([A-Z][\w'&-]*(?: [A-Z][\w'&-]*)*)/) || text.match(/\bnamed (?:the )?([A-Z][\w'&-]*(?: [A-Z][\w'&-]*)*)/);
  if (named) brief.applicantName = (/\bcalled the\b|\bnamed the\b/.test(text) ? 'The ' : '') + named[1];

  if (/charter school/i.test(text)) brief.entityType = 'charter_school';
  else if (/school district/i.test(text)) brief.entityType = 'school_district';
  else if (/non-?profit|501\(c\)/i.test(text)) brief.entityType = 'nonprofit_501c3';
  else if (/\b(llc|company|startup|business)\b/i.test(text)) brief.entityType = 'small_business';

  const amount = text.match(/\$\s?([\d,.]+)\s*(k|m|thousand|million)?/i);
  if (amount) {
    let n = Number(amount[1].replace(/,/g, ''));
    const unit = (amount[2] || '').toLowerCase();
    if (unit === 'k' || unit === 'thousand') n *= 1e3;
    if (unit === 'm' || unit === 'million') n *= 1e6;
    brief.amountSought = n;
  }

  const projectMatch = text.match(/fund (?:a |an |the )?(.+?)(?: at | for | in |$)/i);
  if (projectMatch && brief.applicantName) {
    brief.project = projectMatch[1].trim();
    brief.mode = 'project';
  } else {
    brief.project = text.replace(/^grants? (to fund|for|related to)\s*/i, '');
  }

  const words = text.toLowerCase().replace(/[^a-z0-9\s/-]/g, ' ').split(/[\s/]+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
  const terms = new Set(words);
  const cats = new Set();
  for (const d of DOMAINS) {
    if (d.match.test(text)) {
      d.terms.forEach((t) => terms.add(t));
      d.categories.forEach((c) => cats.add(c));
    }
  }
  // Drop the applicant's own name and city from search terms: funders don't index those.
  const drop = new Set([brief.applicantName, brief.location.city].filter(Boolean).flatMap((s) => s.toLowerCase().split(' ')));
  brief.keywords = [...terms].filter((t) => !drop.has(t));
  brief.fundingCategories = [...cats];

  brief.entityScenarios = scenariosFor(brief.entityType);
  brief.followUpQuestions = followUps(brief);
  brief.neededEvidence = neededEvidence(brief);
  return brief;
}

export function scenariosFor(entityType) {
  if (!entityType || entityType === 'individual') return ['individual', 'small_business', 'fiscal_sponsor'];
  if (entityType === 'charter_school') return ['charter_school', 'nonprofit_501c3'];
  return [entityType];
}

function followUps(b) {
  const q = [];
  if (!b.entityType) q.push('Who is the applicant: an individual, a company, a nonprofit, a school or an agency?');
  if (b.entityType === 'charter_school') q.push('Is the school its own local education agency, or run by a nonprofit operator with a 501(c)(3)?');
  if (!b.amountSought) q.push('Roughly how much do you need, and over what period?');
  if (!b.location.state) q.push('Where is the applicant based, and where will the work happen?');
  if (b.mode === 'project') q.push('Who will benefit and how many (for example, students by grade, share low-income)?');
  return q.slice(0, 5);
}

function neededEvidence(b) {
  const base = ['Legal name and address', 'Mission or one-paragraph description', 'Project budget with line items', 'Timeline and milestones', 'How you will measure outcomes'];
  if (['charter_school', 'school_district'].includes(b.entityType)) base.push('Charter or district approval, enrollment and demographics', 'Principal or board sign-off');
  if (['nonprofit_501c3', 'fiscal_sponsor'].includes(b.entityType)) base.push('IRS determination letter (or fiscal sponsor agreement)', 'Latest Form 990 or financial statements');
  if (b.entityScenarios.includes('small_business')) base.push('SAM.gov UEI registration (needed for federal awards; can take weeks)');
  base.push('3 to 5 writing samples in your own words (used to match your voice)');
  return base;
}

const BRIEF_PROMPT = `You help set up a grant search campaign. Given the user's one-sentence purpose and a first-pass brief,
return an improved brief as JSON with these keys (omit any you cannot improve):
applicantName, entityType (one of: ${Object.keys(ENTITY_TYPES).join(', ')}), location {city, county, state},
project, beneficiaries, amountSought (number, USD), timeline, mode ("project" or "explore"),
keywords (8 to 15 search terms funders would use, no applicant names), fundingCategories (Grants.gov codes such as ED, EN, ST, ENV, NR, CD, HL),
followUpQuestions (at most 5, only what is truly missing), neededEvidence (documents and facts the applicant must supply).
Never invent facts about the applicant. Leave unknown values null.`;

export async function buildBrief(purpose, llm) {
  const draft = parsePurpose(purpose);
  if (!llm) return draft;
  try {
    const refined = await askJSON(llm, {
      task: 'campaign-brief',
      prompt: `${BRIEF_PROMPT}\n\nPurpose: ${purpose}\n\nFirst-pass brief:\n${JSON.stringify(draft, null, 2)}`,
    });
    return mergeBrief(draft, refined);
  } catch (err) {
    return { ...draft, builderWarning: `Model refinement skipped: ${err.message}` };
  }
}

export function mergeBrief(base, patch) {
  const out = { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v === null || v === undefined || (Array.isArray(v) && v.length === 0)) continue;
    if (k === 'location') out.location = { ...base.location, ...Object.fromEntries(Object.entries(v).filter(([, x]) => x)) };
    else if (k === 'entityType' && !ENTITY_TYPES[v]) continue;
    else out[k] = v;
  }
  if (patch?.entityType && ENTITY_TYPES[patch.entityType]) out.entityScenarios = scenariosFor(out.entityType);
  return out;
}
