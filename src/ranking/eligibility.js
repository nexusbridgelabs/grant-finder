// Eligibility gate. Every result says which rule decided it, so nothing is silently dropped.
import { ENTITY_TYPES, ENTITY_TEXT_PATTERNS, entityLabel } from '../campaign/entities.js';

export const ELIGIBLE = 'eligible';
export const LIKELY = 'likely';
export const NOT_ELIGIBLE = 'not_eligible';

const NEG = /\b(not eligible|ineligible|excluded|may not apply|cannot apply|are not eligible)\b/i;

export function checkEligibility(opp, entityType, brief = {}) {
  const ent = ENTITY_TYPES[entityType];
  if (!ent) return { status: LIKELY, reason: `Unknown entity type "${entityType}"; check eligibility by hand.` };

  if (opp.inviteOnly) {
    return { status: NOT_ELIGIBLE, reason: 'Funder accepts applications by invitation only (worth cultivating, not applying).' };
  }

  // Structured codes (Grants.gov).
  const codes = (opp.applicantTypes || []).map((a) => a.code);
  if (codes.length) {
    if (codes.includes('99')) return { status: ELIGIBLE, reason: 'Open to any entity type (Grants.gov code 99, see eligibility notes).' };
    const hit = ent.codes.find((c) => codes.includes(c));
    if (hit) return { status: ELIGIBLE, reason: `${entityLabel(entityType)} is listed (${labelFor(opp, hit)}).` };
    const maybe = ent.likely.find((c) => codes.includes(c));
    if (maybe) return { status: LIKELY, reason: `May qualify as "${labelFor(opp, maybe)}"; confirm your status.` };
    if (codes.includes('25')) return { status: LIKELY, reason: '"Others" are eligible; read the eligibility notes to confirm.' };
    return { status: NOT_ELIGIBLE, reason: `${entityLabel(entityType)} is not among the eligible applicant types.` };
  }

  // Free text (state portals, funder pages).
  const text = `${opp.eligibilityText || ''}`;
  const geo = geographyCheck(opp, brief);
  if (geo) return geo;
  if (!text.trim()) return { status: LIKELY, reason: 'Funder lists no eligibility rules; confirm on their page.' };
  const pattern = ENTITY_TEXT_PATTERNS[entityType];
  if (pattern && pattern.test(text)) {
    const sentence = text.split(/(?<=[.;])\s+/).find((s) => pattern.test(s)) || '';
    if (NEG.test(sentence)) return { status: NOT_ELIGIBLE, reason: `Eligibility text excludes this type: "${sentence.trim().slice(0, 160)}"` };
    return { status: ELIGIBLE, reason: `Eligibility text mentions this type: "${sentence.trim().slice(0, 160)}"` };
  }
  return { status: NOT_ELIGIBLE, reason: `Eligibility text does not mention ${entityLabel(entityType).toLowerCase()}s: "${text.slice(0, 160)}"` };
}

function labelFor(opp, code) {
  return opp.applicantTypes.find((a) => a.code === code)?.label || code;
}

// State programs are limited to their state; flag an obvious mismatch.
function geographyCheck(opp, brief) {
  const state = brief.location?.state;
  if (opp.source === 'ca-grants-portal' && state && !/^(CA|California)$/i.test(state)) {
    return { status: NOT_ELIGIBLE, reason: 'California state program; applicant is outside California.' };
  }
  return null;
}

export function eligibilityByScenario(opp, brief) {
  const out = {};
  for (const s of brief.entityScenarios?.length ? brief.entityScenarios : [brief.entityType || 'individual']) {
    out[s] = checkEligibility(opp, s, brief);
  }
  return out;
}
